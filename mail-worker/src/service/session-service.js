import dayjs from 'dayjs';
import KvConst from '../const/kv-const';
import constant from '../const/constant';
import reqUtils from '../utils/req-utils';
import { isSecureSecret } from '../utils/secret-policy';

const MAX_SESSIONS = 10;
// 活跃时间按小时粒度刷新，避免每个请求都写一次 KV
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
const revocationTables = new WeakMap();

function randomSid() {
	const arr = new Uint8Array(8);
	crypto.getRandomValues(arr);
	return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function expireFrom(time) {
	return dayjs(time).add(constant.TOKEN_EXPIRE, 'second').toISOString();
}

function isExpired(session, now = Date.now()) {
	return !!session?.expireTime && new Date(session.expireTime).getTime() <= now;
}

async function tokenDigest(token) {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
	return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function ensureRevocationTable(c) {
	const db = c.env.db;
	if (!revocationTables.has(db)) {
		const pending = (async () => {
			if (await c.env.kv.get(KvConst.SESSION_REVOCATION_READY) === '1') return true;
			const statements = [
				db.prepare(`CREATE TABLE IF NOT EXISTS revoked_session (
					token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL)`),
				db.prepare(`CREATE TABLE IF NOT EXISTS revoked_user_session (
					user_id INTEGER PRIMARY KEY, revoked_before INTEGER NOT NULL, expires_at INTEGER NOT NULL)`),
				db.prepare(`CREATE TABLE IF NOT EXISTS revoked_session_epoch (
					user_id INTEGER PRIMARY KEY, revoked_before INTEGER NOT NULL, keep_token_hash TEXT, expires_at INTEGER NOT NULL)`),
				db.prepare('CREATE INDEX IF NOT EXISTS idx_revoked_session_expiry ON revoked_session(expires_at)'),
				db.prepare('CREATE INDEX IF NOT EXISTS idx_revoked_user_session_expiry ON revoked_user_session(expires_at)'),
				db.prepare('CREATE INDEX IF NOT EXISTS idx_revoked_session_epoch_expiry ON revoked_session_epoch(expires_at)'),
			];
			if (typeof db.batch === 'function') await db.batch(statements);
			else for (const statement of statements) await statement.run();
			await c.env.kv.put(KvConst.SESSION_REVOCATION_READY, '1');
			return true;
		})().catch(error => { revocationTables.delete(db); throw error; });
		revocationTables.set(db, pending);
	}
	return revocationTables.get(db);
}

async function signingKeyId(c) {
	if (!isSecureSecret(c.env.jwt_secret)) throw new Error('A strong signing secret is required');
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey('raw', encoder.encode(c.env.jwt_secret),
		{ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const signature = await crypto.subtle.sign('HMAC', key, encoder.encode('xi-mail:session-key:v1'));
	return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

const sessionService = {
	ensureRevocationSchema: ensureRevocationTable,

	async isRevoked(c, userId, token, issuedAt) {
		if (!await ensureRevocationTable(c)) return false;
		const db = c.env.db.withSession ? c.env.db.withSession('first-primary') : c.env.db;
		const row = await db.prepare(`SELECT 1 AS revoked FROM revoked_session
			WHERE token_hash=? AND user_id=? AND expires_at>?
			UNION ALL
			SELECT 1 AS revoked FROM revoked_user_session
			WHERE user_id=? AND expires_at>? AND revoked_before>=?
			UNION ALL
			SELECT 1 AS revoked FROM revoked_session_epoch
			WHERE user_id=? AND expires_at>? AND revoked_before>=? AND keep_token_hash<>?
			LIMIT 1`)
			.bind(await tokenDigest(token), userId, Math.floor(Date.now() / 1000), userId, Math.floor(Date.now() / 1000), issuedAt,
				userId, Math.floor(Date.now() / 1000), issuedAt, await tokenDigest(token))
			.first();
		return !!row;
	},

	async recordRevoked(c, userId, tokens) {
		const unique = [...new Set(tokens.filter(token => typeof token === 'string' && token))];
		if (!unique.length) return;
		if (!await ensureRevocationTable(c)) return;
		const expiresAt = Math.floor(Date.now() / 1000) + constant.TOKEN_EXPIRE;
		await c.env.db.batch(await Promise.all(unique.map(async token =>
			c.env.db.prepare(`INSERT INTO revoked_session(token_hash,user_id,expires_at) VALUES(?,?,?)
				ON CONFLICT(token_hash) DO UPDATE SET user_id=excluded.user_id,expires_at=excluded.expires_at`)
				.bind(await tokenDigest(token), userId, expiresAt))));
	},

	async revokeAll(c, userId) {
		if (!await ensureRevocationTable(c)) {
			await c.env.kv.delete(KvConst.AUTH_INFO + userId);
			return;
		}
		const now = Date.now();
		await c.env.db.prepare(`INSERT INTO revoked_user_session(user_id,revoked_before,expires_at) VALUES(?,?,?)
			ON CONFLICT(user_id) DO UPDATE SET revoked_before=excluded.revoked_before,expires_at=excluded.expires_at`)
			.bind(userId, now, Math.floor(now / 1000) + constant.TOKEN_EXPIRE).run();
		const authInfo = await this.get(c, userId);
		if (authInfo?.tokens?.length) await this.recordRevoked(c, userId, authInfo.tokens);
		await c.env.kv.delete(KvConst.AUTH_INFO + userId);
	},

	async cleanupRevocations(c) {
		if (!await ensureRevocationTable(c)) return;
		await c.env.db.prepare('DELETE FROM revoked_session WHERE expires_at<=?')
			.bind(Math.floor(Date.now() / 1000)).run();
		await c.env.db.prepare('DELETE FROM revoked_user_session WHERE expires_at<=?')
			.bind(Math.floor(Date.now() / 1000)).run();
		await c.env.db.prepare('DELETE FROM revoked_session_epoch WHERE expires_at<=?')
			.bind(Math.floor(Date.now() / 1000)).run();
	},

	async get(c, userId, verifiedToken) {
		const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo) return null;
		const keyId = await signingKeyId(c);
		if (authInfo.signingKeyId !== keyId) {
			// Only a JWT already verified with the current key can migrate an unversioned session.
			// A known different key generation always revokes every stored session.
			authInfo.tokens = !authInfo.signingKeyId && verifiedToken
				? (authInfo.tokens || []).filter(token => token === verifiedToken) : [];
			authInfo.sessions = Object.fromEntries(authInfo.tokens
				.filter(token => authInfo.sessions?.[token]).map(token => [token, authInfo.sessions[token]]));
			authInfo.signingKeyId = keyId;
			this.normalize(authInfo);
			await this.save(c, userId, authInfo);
		}
		return authInfo;
	},

	async save(c, userId, authInfo) {
		const keyId = await signingKeyId(c);
		if (authInfo.signingKeyId && authInfo.signingKeyId !== keyId) {
			authInfo.tokens = [];
			authInfo.sessions = {};
		}
		authInfo.signingKeyId = keyId;
		if (authInfo.user) {
			const { password, salt, ...safeUser } = authInfo.user;
			authInfo.user = safeUser;
		}
		return c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
	},

	describe(c, method) {
		const now = new Date().toISOString();
		const { os, browser, device } = reqUtils.getUserAgent(c);
		return {
			sid: randomSid(),
			ip: reqUtils.getIp(c),
			os,
			browser,
			device,
			method,
			createTime: now,
			activeTime: now,
			expireTime: expireFrom(now)
		};
	},

	// 让 sessions 与 tokens 一一对应：清理过期会话，旧版本留下的 token 补一条占位记录
	normalize(authInfo) {
		const before = JSON.stringify(authInfo.sessions);
		const sessions = authInfo.sessions || {};
		const now = Date.now();

		authInfo.tokens = (authInfo.tokens || []).filter(token => !isExpired(sessions[token], now));

		const next = {};
		for (const token of authInfo.tokens) {
			next[token] = sessions[token] || { sid: randomSid(), ip: '', os: '', browser: '', device: '', method: '', createTime: null, activeTime: null, expireTime: null };
		}
		authInfo.sessions = next;
		return JSON.stringify(next) !== before;
	},

	add(c, authInfo, token, method) {
		this.normalize(authInfo);
		while (authInfo.tokens.length >= MAX_SESSIONS) {
			delete authInfo.sessions[authInfo.tokens.shift()];
		}
		authInfo.tokens.push(token);
		authInfo.sessions[token] = this.describe(c, method);
	},

	isExpired(authInfo, token) {
		return isExpired(authInfo.sessions?.[token]);
	},

	// 刷新当前会话的活跃时间、IP 和到期时间，返回是否需要写回 KV
	touch(c, authInfo, token) {
		authInfo.sessions = authInfo.sessions || {};
		const session = authInfo.sessions[token];
		const now = Date.now();

		if (!session || !session.activeTime) {
			authInfo.sessions[token] = { ...this.describe(c, session?.method || ''), sid: session?.sid || randomSid(), createTime: session?.createTime || null };
			return true;
		}

		if (now - new Date(session.activeTime).getTime() < TOUCH_INTERVAL_MS) {
			return false;
		}

		session.activeTime = new Date(now).toISOString();
		session.expireTime = expireFrom(session.activeTime);
		session.ip = reqUtils.getIp(c);
		return true;
	},

	async list(c, userId, currentToken) {
		const authInfo = await this.get(c, userId, currentToken);
		if (!authInfo) return [];

		if (this.normalize(authInfo)) {
			await this.save(c, userId, authInfo);
		}

		return authInfo.tokens
			.map(token => {
				const { sid, ip, os, browser, device, method, createTime, activeTime, expireTime } = authInfo.sessions[token];
				return { sid, ip, os, browser, device, method, createTime, activeTime, expireTime, current: token === currentToken };
			})
			.sort((a, b) => {
				if (a.current !== b.current) return a.current ? -1 : 1;
				return new Date(b.activeTime || 0) - new Date(a.activeTime || 0);
			});
	},

	async revokeBySid(c, userId, sid) {
		const authInfo = await this.get(c, userId);
		if (!authInfo) return;
		this.normalize(authInfo);
		const token = authInfo.tokens.find(item => authInfo.sessions[item].sid === sid);
		if (!token) return;
		await this.revokeToken(c, userId, token, authInfo);
	},

	async revokeToken(c, userId, token, authInfo) {
		authInfo = authInfo || await this.get(c, userId);
		if (!authInfo) return;
		this.normalize(authInfo);
		if (!authInfo.tokens.includes(token)) return;
		await this.recordRevoked(c, userId, [token]);
		authInfo.tokens = authInfo.tokens.filter(item => item !== token);
		delete authInfo.sessions[token];
		await this.save(c, userId, authInfo);
	},

	async revokeOthers(c, userId, currentToken) {
		const authInfo = await this.get(c, userId);
		if (!await ensureRevocationTable(c)) return;
		const now = Date.now();
		const keepTokenHash = await tokenDigest(currentToken);
		await c.env.db.prepare(`INSERT INTO revoked_session_epoch(user_id,revoked_before,keep_token_hash,expires_at) VALUES(?,?,?,?)
			ON CONFLICT(user_id) DO UPDATE SET revoked_before=excluded.revoked_before,keep_token_hash=excluded.keep_token_hash,expires_at=excluded.expires_at`)
			.bind(userId, now, keepTokenHash, Math.floor(now / 1000) + constant.TOKEN_EXPIRE).run();
		if (!authInfo) return;
		this.normalize(authInfo);
		await this.recordRevoked(c, userId, authInfo.tokens.filter(item => item !== currentToken));
		authInfo.tokens = authInfo.tokens.filter(item => item === currentToken);
		authInfo.sessions = Object.fromEntries(authInfo.tokens.map(item => [item, authInfo.sessions[item]]));
		await this.save(c, userId, authInfo);
	}
};

export default sessionService;
