import BizError from '../error/biz-error';
import orm from '../entity/orm';
import { v4 as uuidv4 } from 'uuid';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import saltHashUtils from '../utils/crypto-utils';
import cryptoUtils from '../utils/crypto-utils';
import emailUtils from '../utils/email-utils';
import roleService from './role-service';
import verifyUtils from '../utils/verify-utils';
import { t } from '../i18n/i18n';
import settingService from './setting-service';
import reqUtils from '../utils/req-utils';
import dayjs from 'dayjs';
import { emailConst, isDel, roleConst, userConst } from '../const/entity-const';
import email from '../entity/email';
import { isEmailSearch, recipientMatch } from './mail-filter-service';
import userService from './user-service';
import KvConst from '../const/kv-const';
import subWorkerService from './sub-worker-service';
import securityRateLimit from './security-rate-limit-service';
import { assertStrongPassword } from '../utils/password-policy';
import { checkPasswordLogin, recordPasswordLoginFailure } from './password-login-policy';

const publicService = {
	mailSearchCondition(column, value) {
		if (typeof value !== 'string') throw new BizError(t('paramsError'));
		const pattern = value.trim();
		if (!pattern) return sql`1=1`;
		if (pattern.length > 512) throw new BizError(t('paramsError'));
		const emailField = column === email.toEmail || column === email.sendEmail;
		const isAddress = text => !text.includes('%') && isEmailSearch(text);
		if (emailField && isAddress(pattern)) return column === email.sendEmail
			? sql`${column} COLLATE NOCASE = ${pattern}`
			: recipientMatch(pattern);
		if (emailField && pattern.length > 2 && pattern.startsWith('%') && pattern.endsWith('%') && isAddress(pattern.slice(1, -1))) {
			const address = pattern.slice(1, -1);
			return column === email.sendEmail
				? sql`${column} COLLATE NOCASE = ${address}`
				: recipientMatch(address);
		}
		// Keep short legacy LIKE patterns compatible. D1 rejects longer patterns;
		// translate common long address searches to native string operations.
		if (new TextEncoder().encode(pattern).length <= 48) return sql`${column} COLLATE NOCASE LIKE ${pattern}`;
		if (!pattern.includes('%')) return sql`${column} COLLATE NOCASE = ${pattern}`;
		if (pattern.startsWith('%') && pattern.endsWith('%') && pattern.length > 2) {
			return sql`instr(lower(${column}), lower(${pattern.slice(1, -1)})) > 0`;
		}
		if (pattern.endsWith('%') && !pattern.startsWith('%')) {
			const prefix = pattern.slice(0, -1);
			return sql`substr(lower(${column}), 1, length(${prefix})) = lower(${prefix})`;
		}
		if (pattern.startsWith('%') && !pattern.endsWith('%')) {
			const suffix = pattern.slice(1);
			return sql`substr(lower(${column}), -length(${suffix})) = lower(${suffix})`;
		}
		throw new BizError(t('paramsError'));
	},

	async emailList(c, params) {

		let { toEmail, content, subject, sendName, sendEmail, timeSort, num, size, type , isDel } = params

		const query = orm(c).select({
				emailId: email.emailId,
				sendEmail: email.sendEmail,
				sendName: email.name,
				subject: email.subject,
				toEmail: email.toEmail,
				toName: email.toName,
				type: email.type,
				createTime: email.createTime,
				content: email.content,
				text: email.text,
				isDel: email.isDel,
		}).from(email)

		if (!size) {
			size = 20
		}

		if (!num) {
			num = 1
		}

		size = Number(size);
		num = Number(num);
		if (!Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(num) || num < 1 ||
			!Number.isSafeInteger((num - 1) * size)) throw new BizError(t('paramsError'), 400);

		num = (num - 1) * size;

		const conditions = [sql`(${email.status} IS NULL OR ${email.status} <> ${emailConst.status.SAVING})`];

		if (toEmail) {
			conditions.push(this.mailSearchCondition(email.toEmail, toEmail))
		}

		if (sendEmail) {
			conditions.push(this.mailSearchCondition(email.sendEmail, sendEmail))
		}

		if (sendName) {
			conditions.push(this.mailSearchCondition(email.name, sendName))
		}

		if (subject) {
			conditions.push(this.mailSearchCondition(email.subject, subject))
		}

		if (content) {
			conditions.push(this.mailSearchCondition(email.content, content))
		}

		if (type || type === 0) {
			conditions.push(eq(email.type, type))
		}

		if (isDel || isDel === 0) {
			conditions.push(eq(email.isDel, isDel))
		}

		query.where(and(...conditions));

		if (timeSort === 'asc') {
			query.orderBy(asc(email.emailId));
		} else {
			query.orderBy(desc(email.emailId));
		}

		await subWorkerService.syncAll(c);
		return query.limit(size).offset(num);

	},

	async addUser(c, params) {
		const list = params?.list;

		if (!Array.isArray(list) || list.length > 100) throw new BizError(t('paramsError'));
		if (list.length === 0) return;

		for (const emailRow of list) {
			if (!emailRow || typeof emailRow.email !== 'string' || emailRow.email.length > 320 || !verifyUtils.isEmail(emailRow.email)) {
				throw new BizError(t('notEmail'));
			}
			emailRow.email = emailRow.email.trim().toLowerCase();
			if (emailRow.password !== undefined && emailRow.password !== null && emailRow.password !== '') assertStrongPassword(emailRow.password);
			if (emailRow.roleName !== undefined && typeof emailRow.roleName !== 'string') throw new BizError(t('paramsError'));

			const setting = await settingService.query(c);
			if (!settingService.isDomainValid(setting, emailUtils.getDomain(emailRow.email))) {
				throw new BizError(t('notEmailDomain'));
			}

			const { salt, hash } = await saltHashUtils.hashPassword(
				emailRow.password || cryptoUtils.genRandomPwd()
			);

			emailRow.salt = salt;
			emailRow.hash = hash;
		}


		const activeIp = reqUtils.getIp(c);
		const { os, browser, device } = reqUtils.getUserAgent(c);
		const activeTime = dayjs().format('YYYY-MM-DD HH:mm:ss');

		const roleList = await roleService.roleSelectUse(c);
		const defRole = roleList.find(roleRow => roleRow.isDefault === roleConst.isDefault.OPEN);

		const userList = [];

		for (const emailRow of list) {
			let { email, hash, salt, roleName } = emailRow;
			let type = defRole.roleId;

			if (roleName) {
				const roleRow = roleList.find(role => role.name === roleName);
				type = roleRow ? roleRow.roleId : type;
			}

			const userSql = `INSERT INTO user (email, password, salt, type, os, browser, active_ip, create_ip, device, active_time, create_time)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

			const accountSql = `INSERT INTO account (email, name, user_id)
			VALUES (?, ?, (SELECT user_id FROM user WHERE email = ?));`;

			userList.push(c.env.db.prepare(userSql).bind(email,hash,salt,type,os,browser,activeIp,activeIp,device,activeTime,activeTime));
			userList.push(c.env.db.prepare(accountSql).bind(email,emailUtils.getName(email),email));

		}


		try {
			await c.env.db.batch(userList);
		} catch (e) {
			if(e.message.includes('SQLITE_CONSTRAINT')) {
				throw new BizError(t('emailExistDatabase'))
			} else {
				throw e
			}
		}

	},

	async genToken(c, params) {

		await this.verifyUser(c, params)

		const uuid = uuidv4();

		await c.env.kv.put(KvConst.PUBLIC_KEY, uuid);

		return {token: uuid}
	},

	async verifyUser(c, params) {

		const email = typeof params?.email === 'string' ? params.email.trim().toLowerCase() : '';
		const password = params?.password;
		if (!email || email.length > 320 || typeof password !== 'string' || !password || password.length > 256)
			throw new BizError(t('invalidCredentials'));
		await checkPasswordLogin(c, email, params.token);

		const userRow = await userService.selectByEmailIncludeDel(c, email);

		// 三种失败统一文案，避免用于枚举管理员邮箱
		const valid = await cryptoUtils.verifyPassword(password, userRow?.salt || 'xi-mail-login-dummy-salt', userRow?.password || cryptoUtils.DUMMY_HASH);
		if (email !== c.env.admin.toLowerCase() || !userRow || userRow.isDel === isDel.DELETE || userRow.status === userConst.status.BAN || !valid) {
			await recordPasswordLoginFailure(c);
			throw new BizError(t('invalidCredentials'));
		}
		const { default: twoFactor } = await import('./two-factor-service');
		const factor = await twoFactor.row(c, userRow.userId);
		if (factor) await twoFactor.consume(c, factor, params.code);
		await securityRateLimit.loginSuccess(c, email);
		await userService.upgradePasswordHash(c, userRow, password);
	}

}

export default publicService
