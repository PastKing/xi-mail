import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import worker from '../../src/index';
import jwt from '../../src/utils/jwt-utils';
import sessionService from '../../src/service/session-service';
import permService from '../../src/service/perm-service';
import { ensureFeaturePermissions, FEATURE_PERMISSIONS } from '../../src/service/feature-permission-service';
import flare from '../../src/service/sendflare-service';
import emailService from '../../src/service/email-service';
import userService from '../../src/service/user-service';
import roleService from '../../src/service/role-service';
import accountService from '../../src/service/account-service';
import settingService from '../../src/service/setting-service';
import {writeRoleDomainPolicy} from '../../src/service/role-domain-policy';
import transfer from '../../src/service/account-transfer-service';
import rate from '../../src/service/security-rate-limit-service';
import s3Service from '../../src/service/s3-service';
import KvConst from '../../src/const/kv-const';

let db, c, store, permissions, remote;
function adapter(db) {
	const prepare = (sql, args = []) => ({
		bind: (...values) => prepare(sql, values),
		run: async () => ({ meta: db.prepare(sql).run(...args) }),
		first: async () => db.prepare(sql).get(...args) || null,
		all: async () => ({ results: db.prepare(sql).all(...args) }),
		raw: async () => {
			const s = db.prepare(sql);
			s.setReturnArrays(true);
			return s.all(...args);
		},
		execute: () =>
			/\bRETURNING\b|^SELECT/i.test(sql) ? { results: db.prepare(sql).all(...args) } : { meta: db.prepare(sql).run(...args) },
	});
	return {
		prepare,
		batch: async (statements) => {
			db.exec('BEGIN');
			try {
				const results = statements.map((s) => s.execute());
				db.exec('COMMIT');
				return results;
			} catch (e) {
				db.exec('ROLLBACK');
				throw e;
			}
		},
	};
}
beforeEach(() => {
	db = new DatabaseSync(':memory:');
	store = new Map();
	permissions = [];
	db.exec(`CREATE TABLE perm(perm_id INTEGER PRIMARY KEY,name TEXT,perm_key TEXT,pid INTEGER,type INTEGER,sort INTEGER);
    CREATE TABLE account(account_id INTEGER PRIMARY KEY,user_id INTEGER,email TEXT,is_del INTEGER DEFAULT 0);
    CREATE TABLE email(email_id INTEGER PRIMARY KEY,account_id INTEGER,user_id INTEGER);
    CREATE TABLE attachments(att_id INTEGER PRIMARY KEY,account_id INTEGER,user_id INTEGER,email_id INTEGER);
    CREATE TABLE account_transfer(transfer_id INTEGER PRIMARY KEY,account_id INTEGER,account_email TEXT,from_user_id INTEGER,to_user_id INTEGER,status INTEGER,create_time TEXT);`);
	c = {
		env: {
			db: adapter(db),
			admin: 'admin@local.example',
			jwt_secret: 'ABcdefghijklmnopqrstuvwxyz0123456789-Session-Key',
			kv: {
				get: async (key, options) => (store.has(key) ? (options?.type === 'json' ? JSON.parse(store.get(key)) : store.get(key)) : null),
				put: async (key, value) => store.set(key, value),
				delete: async (key) => store.delete(key),
			},
		},
		req: { header: () => '', url: 'https://local.example' },
		get: () => undefined,
	};
	vi.spyOn(rate, 'consume').mockResolvedValue(undefined);
	vi.spyOn(permService, 'userPermKeys').mockImplementation(async () => permissions);
	remote = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network request'));
});
afterEach(() => {
	vi.restoreAllMocks();
	db.close();
});

describe('Recent management endpoint authorization', () => {
	it('only allows all-mail readers to create from a stored recipient and always uses their session identity',async()=>{
		const create=vi.spyOn(accountService,'createFromMail').mockResolvedValue({email:'box@local.example'});
		const call=()=>request('/allEmail/createMailbox',{method:'POST',body:{emailId:8,email:'other@local.example',userId:88,token:'proof'}});
		permissions=['account:add','email:query'];
		expect((await call()).body.code).toBe(403);
		expect(create).not.toHaveBeenCalled();
		permissions=['all-email:query'];
		const response=await call();
		expect(response.body.code).toBe(200);
		expect(create).toHaveBeenCalledWith(expect.anything(),8,10,'proof');
	});
	async function request(path='/allEmail/senderStatistics', options={}) {
		const auth={tokens:[],sessions:{},user:{userId:10,email:'user@local.example'},refreshTime:new Date().toISOString()};
		sessionService.add(c,auth,'boundary-fixture','password');
		if(options.session==='revoked'){auth.tokens=[];auth.sessions={};}
		if(options.session==='expired')auth.sessions['boundary-fixture'].expireTime=new Date(Date.now()-1000).toISOString();
		await sessionService.save(c,10,auth);
		let token=await jwt.generateToken(c,{userId:10,token:'boundary-fixture',...(options.claims||{})});
		if(options.auth==='missing')token='';
		if(options.auth==='forged')token=token.slice(0,-6)+'AAAAAA';
		if(options.auth==='share')token='a'.repeat(64);
		const method=options.method||'GET';
		const response=await worker.fetch(new Request('https://local.example/api'+path,{
			method,headers:{Authorization:token,'Content-Type':'application/json',...(options.headers||{})},
			...(method==='GET'?{}:{body:JSON.stringify(options.body||{})}),
		}),c.env,{});
		const text=await response.text();
		let body;
		try{body=JSON.parse(text);}catch{body={code:response.status};}
		return {body,headers:response.headers};
	}
	it('keeps admin address search bounded and totals consistent across short and empty pages',async()=>{
		db.exec(`ALTER TABLE email ADD COLUMN to_email TEXT;
			ALTER TABLE email ADD COLUMN message_id TEXT;
			ALTER TABLE email ADD COLUMN name TEXT;
			ALTER TABLE email ADD COLUMN send_email TEXT;
			ALTER TABLE email ADD COLUMN subject TEXT;
			ALTER TABLE email ADD COLUMN text TEXT;
			ALTER TABLE email ADD COLUMN content TEXT;
			ALTER TABLE email ADD COLUMN create_time TEXT;
			ALTER TABLE email ADD COLUMN unread INTEGER;
			ALTER TABLE email ADD COLUMN type INTEGER;
			ALTER TABLE email ADD COLUMN status INTEGER;
			ALTER TABLE email ADD COLUMN is_del INTEGER;
			INSERT INTO email(email_id,to_email,is_del,status) VALUES
				(1,'qa@local.test',0,0),(2,'qa@local.test',0,6),(3,'qa@local.test',0,0),(4,'qa@local.test',1,0);`);
		store.set(KvConst.GLOBAL_TOKEN_ENABLED,'1');
		store.set(KvConst.GLOBAL_TOKEN,'test-only');
		const page=async params=>(await request('/admin/mails?address=qa%40local.test&'+params,{headers:{'x-admin-auth':'test-only'}})).body;
		expect(await page('limit=-1')).toMatchObject({results:[{emailId:3}],count:2});
		expect(await page('offset=1')).toMatchObject({results:[{emailId:1}],count:2});
		expect(await page('offset=2')).toEqual({results:[],count:2});
	});
	it.each(['missing','forged','share'])('rejects %s credentials before reading mail',async auth=>{
		const prepare=vi.spyOn(c.env.db,'prepare');
		expect((await request(undefined,{auth})).body.code).toBe(401);
		expect(prepare).not.toHaveBeenCalled();
	});
	it.each(['revoked','expired'])('rejects a %s session even with a valid signed JWT',async session=>{
		expect((await request(undefined,{session})).body.code).toBe(401);
	});
	it.each([[],['email:query'],['analysis:query'],['all-email:delete'],['role:query'],['setting:query']])('does not treat unrelated role permissions as statistics access: %j',async (...keys)=>{
		// Vitest expands the row array into arguments.
		permissions=keys;
		const prepare=vi.spyOn(c.env.db,'prepare');
		expect((await request()).body.code).toBe(403);
		expect(prepare).not.toHaveBeenCalled();
	});
	it('ignores client-supplied admin identity, permission claims and target user IDs',async()=>{
		const result=await request('/allEmail/senderStatistics?userId=1&roleId=0&isAdmin=true&permKeys=*',{
			headers:{'x-admin-auth':'admin@local.example','X-User-Id':'1'},
			claims:{email:'admin@local.example',role:'admin',permKeys:['*']},
		});
		expect(result.body.code).toBe(403);
		expect(permService.userPermKeys).toHaveBeenCalledWith(expect.anything(),10);
	});
	it.each(['/allEmail/senderStatistics/','/allEmail//senderStatistics','/allEmail/%73enderStatistics','/all%45mail/senderStatistics','/ALLEMAIL/senderStatistics','/allEmail/senderStatistics;ignored'])('does not bypass authorization through path variation %s',async path=>{
		expect([401,403,404,405]).toContain((await request(path)).body.code);
	});
	it('allows intentional global statistics only with all-mail query permission',async()=>{
		permissions=['all-email:query'];
		db.exec(`ALTER TABLE email ADD COLUMN send_email TEXT;
			ALTER TABLE email ADD COLUMN to_email TEXT;
			ALTER TABLE email ADD COLUMN type INTEGER;
			ALTER TABLE email ADD COLUMN status INTEGER;
			ALTER TABLE email ADD COLUMN is_del INTEGER;
			ALTER TABLE email ADD COLUMN create_time TEXT;
			INSERT INTO email(email_id,account_id,user_id,send_email,type,status,is_del,create_time) VALUES(1,1,99,'sender@example.test',0,0,0,'2026-11-12 00:00:00');`);
		const result=await request('/allEmail/senderStatistics?type=receive');
		expect(result.body).toMatchObject({code:200,data:{totalMessages:1,senderCount:1,list:[{address:'sender@example.test',total:1}]}});
		expect(result.headers.get('Cache-Control')).toBe('no-store');
	});
	it.each([['/role/set','PUT'],['/regKey/add','POST'],['/allEmail/delete?emailIds=1','DELETE'],['/setting/senderDomain/block','POST'],['/setting/s3/test','POST']])('read-only global mail access cannot mutate through %s',async(path,method)=>{
		permissions=['all-email:query'];
		expect((await request(path,{method})).body.code).toBe(403);
	});
	it('only settings-write permission can append a blocked sender domain without echoing the full list',async()=>{
		permissions=['setting:set'];
		db.exec("CREATE TABLE setting(sender_domain_blacklist TEXT,sender_filter_mode INTEGER);INSERT INTO setting VALUES('old.example',0)");
		vi.spyOn(settingService,'refresh').mockResolvedValue(undefined);
		const result=await request('/setting/senderDomain/block',{method:'POST',body:{domains:['new.example']}});
		expect(result.body).toMatchObject({code:200,data:{domainCount:1,addedCount:1,alreadyBlockedCount:0,addedDomains:['new.example']}});
		expect(result.body.data.senderDomainBlacklist).toBeUndefined();
		expect(result.headers.get('Cache-Control')).toBe('no-store');
	});
	it('requires settings-write permission for a draft S3 probe without saving settings',async()=>{
		permissions=['setting:set'];
		vi.spyOn(rate,'consume').mockResolvedValue(undefined);
		vi.spyOn(s3Service,'testConnection').mockResolvedValue({write:true,read:true,delete:true});
		const result=await request('/setting/s3/test',{method:'POST',body:{bucket:'draft-bucket'}});
		expect(result.body).toMatchObject({code:200,data:{write:true,read:true,delete:true}});
		expect(result.headers.get('Cache-Control')).toBe('no-store');
		expect(s3Service.testConnection).toHaveBeenCalledWith(expect.anything(),{bucket:'draft-bucket'});
	});
});

describe('SendFlare provider', () => {
	const form = () => ({ from: 'owned@local.example', to: ['one@outside.example'], subject: 'Test', html: '<p>Body</p>', attachments: [] });
	it('uses the official single-send API, owned sender and normal attachment payload', async () => {
		remote.mockResolvedValue(Response.json({ success: true, data: { emilId: 'one-id' } }));
		expect(
			await flare.send('local-token', { ...form(), attachments: [{ filename: 'file.txt', content: 'dGVzdA==', type: 'text/plain' }] }),
		).toBe('one-id');
		const [url, options] = remote.mock.calls[0],
			body = JSON.parse(options.body);
		expect(url).toBe('https://api.sendflare.com/v1/send');
		expect(options.redirect).toBe('manual');
		expect(body.from).toBe('owned@local.example');
		expect(body.attachments).toEqual([{ filename: 'file.txt', content: 'dGVzdA==', contentType: 'text/plain', disposition: 'attachment' }]);
	});
	it('uses the MIME content type rather than the numeric attachment kind for inline images', async () => {
		remote.mockResolvedValue(Response.json({ success: true, data: { emailId: 'inline-image' } }));
		await flare.send('token', {
			...form(),
			attachments: [{ filename: 'logo.png', content: 'aW1hZ2U=', type: 1, contentType: 'image/png', mimeType: 'image/png', contentId: 'image-cid' }],
		});
		const body = JSON.parse(remote.mock.calls[0][1].body);
		expect(body.attachments).toEqual([{
			filename: 'logo.png', content: 'aW1hZ2U=', contentType: 'image/png', contentId: 'image-cid', disposition: 'inline',
		}]);
	});
	it('sends a reply without undocumented RFC threading headers', async () => {
		remote.mockResolvedValue(Response.json({ success: true, data: { emailId: 'reply-id' } }));
		await expect(flare.send('token', { ...form(), inReplyTo: '<original-message-id>' })).resolves.toBe('reply-id');
		const [url, options] = remote.mock.calls[0];
		const body = JSON.parse(options.body);
		expect(url).toBe('https://api.sendflare.com/v1/send');
		expect(body.header).toBeUndefined();
		expect(body.replyTo).toEqual(['owned@local.example']);
	});
	it('uses batchSend for multiple recipients and omits unsupported reply headers', async () => {
		remote.mockResolvedValue(Response.json({ success: true, data: ['one', 'two'] }));
		expect(
			await flare.send('token', {
				...form(),
				to: ['one@example.com', 'two@example.com'],
				inReplyTo: '<thread>',
				attachments: [{ filename: 'image.png', content: 'base64', contentId: 'inline' }],
			}),
		).toBe('one,two');
		expect(remote.mock.calls[0][0]).toContain('/batchSend');
		const body = JSON.parse(remote.mock.calls[0][1].body);
		expect(body.to).toHaveLength(2);
		expect(body.header).toBeUndefined();
		expect(body.replyTo).toEqual(['owned@local.example']);
		expect(body.attachments[0].disposition).toBe('inline');
	});
	it.each([
		[{ emailId: 'one' }, { emilId: 'two' }],
		{ emailIds: ['one', 'two'] },
	])('accepts batch delivery IDs returned as objects or a named list: %j', async data => {
		remote.mockResolvedValue(Response.json({ success: true, code: 0, data }));
		await expect(flare.send('token', { ...form(), to: ['one@example.test', 'two@example.test'] })).resolves.toBe('one,two');
		expect(remote).toHaveBeenCalledOnce();
	});
	it.each([0, undefined])('keeps the receipt of an explicitly accepted batch with code %j and no delivery IDs', async code => {
		remote.mockResolvedValue(Response.json({ success: true, code, requestId: 'batch-request', data: null }));
		await expect(flare.send('token', { ...form(), to: ['one@example.test', 'two@example.test'] })).resolves.toBe('request:batch-request');
		expect(remote).toHaveBeenCalledOnce();
	});
	it('uses an explicitly local marker if an accepted batch omits all provider identifiers', async () => {
		remote.mockResolvedValue(Response.json({ success: true, code: 0, data: [] }));
		await expect(flare.send('token', { ...form(), to: ['one@example.test', 'two@example.test'] })).resolves.toMatch(/^accepted:[a-f0-9-]{36}$/);
		expect(remote).toHaveBeenCalledOnce();
	});
	it.each([
		{ success: false, code: 100030, requestId: 'rejected-request', data: null },
		{ code: 0, requestId: 'unconfirmed-request', data: null },
	])('does not treat an unconfirmed or rejected batch as accepted: %j', async result => {
		remote.mockResolvedValue(Response.json(result));
		await expect(flare.send('token', { ...form(), to: ['one@example.test', 'two@example.test'] })).rejects.toMatchObject({ code: 502 });
		expect(remote).toHaveBeenCalledOnce();
	});
	it('does not retry uncertain delivery or accept an HTTP failure as success', async () => {
		remote.mockRejectedValue(new Error('timeout'));
		await expect(flare.send('token', form())).rejects.toMatchObject({ code: 502 });
		expect(remote).toHaveBeenCalledOnce();
		remote.mockResolvedValue(Response.json({ success: true, data: { emailId: 'id' } }, { status: 503 }));
		await expect(flare.send('token', form())).rejects.toMatchObject({ code: 502 });
	});
	it('preserves masked API tokens, supports removal, and selects an explicit provider', async () => {
		await flare.saveTokens(c, { 'local.example': 'sensitive-token' });
		await flare.saveTokens(c, { 'local.example': '******' });
		expect(await flare.tokens(c)).toEqual({ 'local.example': 'sensitive-token' });
		const setting = {
			resendTokens: { 'local.example': 're' },
			sendflareTokens: { 'local.example': 'sf' },
			sendProviders: { 'local.example': 'sendflare' },
		};
		expect(emailService.resolveSendProvider(setting, 'local.example', true)).toEqual({ type: 'sendflare', token: 'sf' });
		await flare.saveTokens(c, { 'local.example': '' });
		expect(await flare.tokens(c)).toEqual({});
	});
	it('rejects redirects without following or retrying with the API token', async () => {
		remote.mockResolvedValue(new Response(null, { status: 307, headers: { Location: 'https://other.example/collect' } }));
		await expect(flare.send('token', form())).rejects.toThrow('unexpected redirect (HTTP 307)');
		expect(remote).toHaveBeenCalledOnce();
	});
	it('reports provider rejection details and redacts the API token', async () => {
		remote.mockResolvedValue(Response.json({ success: false, code: 100030, message: 'The sending domain is invalid' }));
		await expect(flare.send('private-token', form())).rejects.toThrow('The sending domain is invalid (HTTP 200, code 100030)');
		remote.mockResolvedValue(Response.json({ success: false, code: 100029, message: 'Invalid signature private-token\r\n' }));
		await expect(flare.send('private-token', form())).rejects.toThrow('Invalid signature [redacted]');
	});
	it.each([200, 502])('reports non-JSON HTTP %i separately from transport failures', async status => {
		remote.mockResolvedValue(new Response('<html>gateway error</html>', { status }));
		await expect(flare.send('token', form())).rejects.toThrow(`invalid response (HTTP ${status})`);
		expect(remote).toHaveBeenCalledOnce();
	});
	it.each([null, {}, { success: true, data: null }])('treats malformed success data as uncertain without retrying: %j', async value => {
		remote.mockResolvedValue(Response.json(value));
		await expect(flare.send('token', form())).rejects.toMatchObject({ code: 502 });
		expect(remote).toHaveBeenCalledOnce();
	});
});

describe('Role boundaries for personal integrations', () => {
	it.each(['/mail-share/read', '/mail-share/content', '/oauth/github/login'])('returns a client error for malformed JSON at %s', async path => {
		const response = await worker.fetch(new Request('https://local.example/api' + path, {
			method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
		}), c.env, {});
		expect(await response.json()).toMatchObject({ code: 400 });
		expect(remote).not.toHaveBeenCalled();
	});
	async function call(path, method = 'GET', body) {
		const auth = { tokens: [], sessions: {}, user: { userId: 10, email: 'user@local.example' }, refreshTime: new Date().toISOString() };
		sessionService.add(c, auth, 'fixture', 'password');
		await sessionService.save(c, 10, auth);
		const token = await jwt.generateToken(c, { userId: 10, token: 'fixture' });
		const response = await worker.fetch(
			new Request('https://local.example/api' + path, {
				method,
				headers: { Authorization: token, 'Content-Type': 'application/json' },
				...(body ? { body: JSON.stringify(body) } : {}),
			}),
			c.env,
			{},
		);
		return response.json();
	}
	it.each([
		['/transfer/pending', 'GET'],
		['/allEmail/senderStatistics', 'GET'],
		['/transfer/create', 'POST'],
		['/transfer/accept', 'PUT'],
		['/regKey/update', 'PUT'],
		['/my/oauth', 'GET'],
		['/translation/config', 'GET'],
		['/translation/generate', 'POST'],
		['/translation/save', 'POST'],
		['/translation/register', 'POST'],
		['/translation/catalog/refresh', 'POST'],
	])('denies direct %s calls without role permission', async (path, method) => {
		expect(await call(path, method, method === 'GET' ? undefined : {})).toMatchObject({ code: 403 });
		expect(remote).not.toHaveBeenCalled();
	});
	it('settings read permission does not grant token generation', async () => {
		permissions = ['setting:query'];
		expect(await call('/setting/globalToken/generate', 'POST', {})).toMatchObject({ code: 403 });
	});
	it('settings read permission can inspect languages but cannot generate or enable them', async () => {
		permissions = ['setting:query'];
		expect(await call('/translation/config')).toMatchObject({code:200,data:{languages:['zh']}});
		expect(await call('/translation/generate','POST',{language:'en'})).toMatchObject({code:403});
		expect(await call('/translation/save','POST',{languages:['zh'],mailTranslation:false})).toMatchObject({code:403});
		expect(await call('/translation/register','POST',{code:'fr-CA'})).toMatchObject({code:403});
		expect(await call('/translation/catalog/refresh','POST',{})).toMatchObject({code:403});
		expect(remote).not.toHaveBeenCalled();
	});
	it('installs role controls idempotently without automatically granting them to users', async () => {
		const batch = vi.spyOn(c.env.db, 'batch');
		await Promise.all([ensureFeaturePermissions(c), ensureFeaturePermissions(c)]);
		const rows = db.prepare('SELECT perm_key FROM perm WHERE type=2').all();
		expect(new Set(rows.map((row) => row.perm_key))).toEqual(new Set(FEATURE_PERMISSIONS.map((row) => row[2])));
		expect(rows).toHaveLength(FEATURE_PERMISSIONS.length);
		expect(batch).toHaveBeenCalledTimes(1);
		expect(store.get(KvConst.FEATURE_PERMISSIONS_READY)).toBe('1');
	});
	it('checks for missing permissions before batching and caches a complete migration', async () => {
		const groups = [...new Set(FEATURE_PERMISSIONS.map(([group]) => group))];
		for (const group of groups) db.prepare('INSERT INTO perm(name,pid,type) VALUES (?,0,1)').run(group);
		for (const [group,name,key] of FEATURE_PERMISSIONS) {
			const parent = db.prepare('SELECT perm_id FROM perm WHERE name=? AND pid=0').get(group).perm_id;
			db.prepare('INSERT INTO perm(name,perm_key,pid,type) VALUES (?,?,?,2)').run(name,key,parent);
		}
		const batch = vi.spyOn(c.env.db,'batch');
		await ensureFeaturePermissions(c);
		expect(batch).not.toHaveBeenCalled();
		expect(store.get(KvConst.FEATURE_PERMISSIONS_READY)).toBe('1');
	});
});

describe('Mailbox transfer ownership and quota', () => {
	beforeEach(() => {
		permissions = ['transfer:send', 'transfer:receive'];
		db.exec(
			"INSERT INTO account VALUES(1,10,'secondary@local.example',0),(2,20,'target@local.example',0);INSERT INTO email VALUES(1,1,10);INSERT INTO attachments VALUES(1,1,10,1);INSERT INTO account_transfer VALUES(1,1,'secondary@local.example',10,20,0,'2026-11-06')",
		);
		vi.spyOn(userService, 'selectByIdIncludeDel').mockImplementation(async (_, id) => ({
			userId: id,
			type: 2,
			email: `user${id}@local.example`,
			status: 0,
			isDel: 0,
		}));
		vi.spyOn(roleService, 'selectById').mockResolvedValue({ accountCount: 5, availDomain: 'local.example' });
	});
	it('moves mailbox, messages and attachments atomically and cannot accept twice', async () => {
		await transfer.accept(c, 1, 20);
		expect(db.prepare('SELECT user_id FROM account WHERE account_id=1').get().user_id).toBe(20);
		expect(db.prepare('SELECT user_id FROM email').get().user_id).toBe(20);
		expect(db.prepare('SELECT user_id FROM attachments').get().user_id).toBe(20);
		await expect(transfer.accept(c, 1, 20)).rejects.toMatchObject({ name: 'BizError' });
	});
	it('accepts a transfer when the recipient blacklist excludes a different suffix', async () => {
		roleService.selectById.mockResolvedValue({ accountCount: 5, availDomain: writeRoleDomainPolicy(['other.example'], 'blacklist') });
		await transfer.accept(c, 1, 20);
		expect(db.prepare('SELECT user_id FROM account WHERE account_id=1').get().user_id).toBe(20);
	});
	it.each(['quota', 'domain', 'blacklisted-domain', 'permission', 'stale-owner', 'already-target'])(
		'preserves all ownership when blocked by %s',
		async (mode) => {
			if (mode === 'quota') roleService.selectById.mockResolvedValue({ accountCount: 1, availDomain: 'local.example' });
			if (mode === 'domain') roleService.selectById.mockResolvedValue({ accountCount: 5, availDomain: 'other.example' });
			if (mode === 'blacklisted-domain') roleService.selectById.mockResolvedValue({ accountCount: 5, availDomain: writeRoleDomainPolicy(['local.example'], 'blacklist') });
			if (mode === 'permission') permissions = [];
			if (mode === 'stale-owner') db.exec('UPDATE account SET user_id=30 WHERE account_id=1');
			if (mode === 'already-target') db.exec('UPDATE account SET user_id=20 WHERE account_id=1');
			await expect(transfer.accept(c, 1, 20)).rejects.toMatchObject({ name: 'BizError' });
			expect(db.prepare('SELECT user_id FROM email').get().user_id).toBe(10);
			expect(db.prepare('SELECT user_id FROM attachments').get().user_id).toBe(10);
			expect(db.prepare('SELECT status FROM account_transfer').get().status).toBe(0);
		},
	);
});
