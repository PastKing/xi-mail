import { inList } from '../lib/d1-list';
import BizError from '../error/biz-error';
import accountService from './account-service';
import accountEntity from '../entity/account';
import settingService from './setting-service';
import orm from '../entity/orm';
import user from '../entity/user';
import { and, asc, count, desc, eq, inArray, sql, ne, exists, notExists, getTableColumns, or } from 'drizzle-orm';
import { emailConst, isDel, roleConst, userConst } from '../const/entity-const';
import cryptoUtils from '../utils/crypto-utils';
import emailService from './email-service';
import dayjs from 'dayjs';
import permService from './perm-service';
import roleService from './role-service';
import emailUtils from '../utils/email-utils';
import saltHashUtils from '../utils/crypto-utils';
import constant from '../const/constant';
import { t } from '../i18n/i18n'
import reqUtils from '../utils/req-utils';
import { oauthBinding } from '../entity/oauth-binding';
import oauthBindingService from './oauth-binding-service';
import { OAUTH_PROVIDERS } from '../const/oauth-providers';
import oauthService from "./oauth-service";
import accountTransfer from '../entity/account-transfer';
import userContext from '../security/user-context';
import sessionService from './session-service';
import securityRateLimit from './security-rate-limit-service';
import { assertStrongPassword } from '../utils/password-policy';

function filterValues(value, valid) {
	if (value == null || value === '') return [];
	const values = [...new Set(String(value).split(','))];
	if (!values.every(valid)) throw new BizError(t('paramsError'), 400);
	return values;
}

function userFilterConditions(c, { status, isDel: deleted, roleId, provider }) {
	const conditions = [];
	const statuses = filterValues(String(status) === '-1' ? '' : status, value => ['-2', '0', '1'].includes(value));
	if (Number(deleted) === 1) {
		conditions.push(eq(user.isDel, isDel.DELETE));
	} else if (statuses.length) {
		const activeStatuses = statuses.filter(value => value !== '-2').map(Number);
		conditions.push(or(
			statuses.includes('-2') ? eq(user.isDel, isDel.DELETE) : undefined,
			activeStatuses.length ? and(eq(user.isDel, isDel.NORMAL), inArray(user.status, activeStatuses)) : undefined
		));
	}

	const roles = filterValues(roleId, value => /^\d+$/.test(value) && Number.isSafeInteger(Number(value))).map(Number);
	if (roles.length) {
		const regularRoles = roles.filter(id => id !== 0);
		// The configured administrator can also have an ordinary role in the database.
		conditions.push(or(
			roles.includes(0) ? eq(user.email, c.env.admin) : undefined,
			regularRoles.length ? and(ne(user.email, c.env.admin),
				sql`${user.type} IN (SELECT value FROM json_each(${JSON.stringify(regularRoles)}))`) : undefined
		));
	}

	const providers = filterValues(provider, value =>
		['bound', 'unbound'].includes(value) || OAUTH_PROVIDERS.some(item => item.id === value));
	const bound = providers.includes('bound');
	const unbound = providers.includes('unbound');
	if (providers.length && !(bound && unbound)) {
		const names = providers.filter(value => value !== 'unbound');
		const binding = where => orm(c).select({ one: sql`1` }).from(oauthBinding)
			.where(and(eq(oauthBinding.userId, user.userId), where));
		conditions.push(or(
			unbound ? notExists(binding()) : undefined,
			names.length ? exists(binding(bound ? undefined : inArray(oauthBinding.provider, names))) : undefined
		));
	}
	return conditions;
}

const userService = {

	async loginUserInfo(c, userId) {

		const userRow = await userService.selectById(c, userId);

		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}

		let account = await accountService.selectByEmailIncludeDel(c, userRow.email);
		const roleRow = await roleService.selectById(c, userRow.type);
		const permKeys = userRow.email === c.env.admin ? ['*'] : await permService.userPermKeys(c, userId);

		// A login address is not proof of a hosted mailbox. Never create one during login.
		if (account && (account.userId !== userId || account.isDel !== isDel.NORMAL)) account = null;

		const user = {};
		user.userId = userRow.userId;
		user.displayId = userRow.displayId;
		user.sendCount = userRow.sendCount;
		user.email = userRow.email;
		user.account = account ?? {};
		user.name = account?.name ?? userRow.email;
		user.permKeys = permKeys;
		user.role = roleRow;
		user.type = userRow.type;
		user.lang = userRow.lang || '';
		user.domainList = (await settingService.query(c)).domainList;

		if (c.env.admin === userRow.email) {
			user.role = constant.ADMIN_ROLE
			user.type = 0;
		}

		return user;
	},


	async updateLang(c, userId, lang) {
		await orm(c).update(user).set({ lang }).where(eq(user.userId, userId)).run();
	},

	async resetPassword(c, params, userId) {

		const { password } = params;

		assertStrongPassword(password);
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		await orm(c).update(user).set({ password: hash, salt: salt }).where(eq(user.userId, userId)).run();
	},

	async upgradePasswordHash(c, userRow, password) {
		if (!userRow?.userId || !cryptoUtils.needsRehash(userRow.password)) return;
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		await orm(c).update(user).set({ password: hash, salt }).where(and(eq(user.userId, userRow.userId), eq(user.password, userRow.password))).run();
		return { password: hash, salt };
	},

	// 改密码后只保留当前会话，其他设备上的旧凭证全部失效
	async changeOwnPassword(c, params, userId) {
		const userRow = await this.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}
		await securityRateLimit.consume(c, 'pwd-change', String(userId), 8, 900);
		if (!await cryptoUtils.verifyPassword(params?.oldPassword, userRow.salt, userRow.password)) {
			throw new BizError(t('IncorrectPwd'));
		}
		assertStrongPassword(params?.password);
		await sessionService.revokeOthers(c, userId, userContext.getToken(c));
		await this.resetPassword(c, params, userId);
		await securityRateLimit.clear(c, 'pwd-change', String(userId));
	},

	selectByEmail(c, email) {
		return orm(c).select().from(user).where(
			and(
				eq(user.email, email),
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	generateDisplayId() {
		const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
		const gen = n => Array.from({length: n}, () => chars[Math.floor(Math.random() * chars.length)]).join('');
		return `${gen(4)}-${gen(4)}-${gen(4)}`;
	},

	async insert(c, params) {
		if (!params.displayId) {
			params.displayId = this.generateDisplayId();
		}
		const { userId } = await orm(c).insert(user).values({ ...params }).returning().get();
		return userId;
	},

	selectByEmailIncludeDel(c, email) {
		return orm(c).select().from(user).where(sql`${user.email} COLLATE NOCASE = ${email}`).get();
	},

	selectByIdIncludeDel(c, userId) {
		return orm(c).select().from(user).where(eq(user.userId, userId)).get();
	},

	selectById(c, userId) {
		return orm(c).select().from(user).where(
			and(
				eq(user.userId, userId),
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	selectByDisplayId(c, displayId) {
		return orm(c).select().from(user).where(
			and(
				eq(user.displayId, String(displayId)),
				eq(user.isDel, isDel.NORMAL)
			)
		).get();
	},

	async delete(c, userId) {
		await sessionService.revokeAll(c, userId);
		await orm(c).update(user).set({ isDel: isDel.DELETE }).where(eq(user.userId, userId)).run();
	},

	async physicsDelete(c, params) {
		let { userIds } = params;
		userIds = userIds.split(',').map(Number);
		for (const userId of userIds) await sessionService.revokeAll(c, userId);
		await accountService.physicsDeleteByUserIds(c, userIds);
		await oauthService.deleteByUserIds(c, userIds);
		await orm(c).delete(user).where(inList(user.userId, userIds)).run();
	},

	async list(c, params) {

		let { num, size, email, timeSort, loginSort } = params;
		await oauthBindingService.ensure(c);

		size = Math.min(50, Math.max(1, Math.floor(Number(size) || 15)));
		num = Math.max(1, Math.floor(Number(num) || 1));
		timeSort = Number(timeSort);
		loginSort = Number(loginSort);
		if (size > 50) {
			size = 50;
		}

		num = (num - 1) * size;

		const conditions = userFilterConditions(c, params);

		if (email) {
			const search = String(email).trim();
			if (search.length > 512) throw new BizError(t('paramsError'));
			const exactEmail = search.length <= 320 && /^[^\s@]+@[^\s@]+$/.test(search);
			const accountMatch = orm(c).select({ one: sql`1` }).from(accountEntity).where(and(
				eq(accountEntity.userId, user.userId),
				exactEmail ? sql`${accountEntity.email} COLLATE NOCASE = ${search}` : sql`instr(lower(${accountEntity.email}), lower(${search})) > 0`
			));
			conditions.push(or(
				exactEmail ? sql`${user.email} COLLATE NOCASE = ${search}` : sql`instr(lower(${user.email}), lower(${search})) > 0`,
				exists(accountMatch)
			));
		}


		const { password: _password, salt: _salt, ...listColumns } = getTableColumns(user);
		const query = orm(c).select(listColumns).from(user)
			.where(and(...conditions));


		if (loginSort === 1) {
			query.orderBy(asc(user.activeTime));
		} else if (loginSort === 2) {
			query.orderBy(desc(user.activeTime));
		} else if (timeSort) {
			query.orderBy(asc(user.userId));
		} else {
			query.orderBy(desc(user.userId));
		}

		const list = await query.limit(size).offset(num);

		const { total } = await orm(c)
			.select({ total: count() })
			.from(user)
			.where(and(...conditions)).get();
		const userIds = list.map(user => user.userId);
		const bindings = await oauthBindingService.listByUserIds(c, userIds);

		const types = [...new Set(list.map(user => user.type))];

		const [emailCounts, delEmailCounts, sendCounts, delSendCounts, accountCounts, delAccountCounts, roleList] = await Promise.all([
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.RECEIVE),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.RECEIVE, isDel.DELETE),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.SEND),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.SEND, isDel.DELETE),
			accountService.selectUserAccountCountList(c, userIds),
			accountService.selectUserAccountCountList(c, userIds, isDel.DELETE),
			roleService.selectByIdsHasPermKey(c, types,'email:send')
		]);

		const receiveMap = Object.fromEntries(emailCounts.map(item => [item.userId, item.count]));
		const sendMap = Object.fromEntries(sendCounts.map(item => [item.userId, item.count]));
		const accountMap = Object.fromEntries(accountCounts.map(item => [item.userId, item.count]));

		const delReceiveMap = Object.fromEntries(delEmailCounts.map(item => [item.userId, item.count]));
		const delSendMap = Object.fromEntries(delSendCounts.map(item => [item.userId, item.count]));
		const delAccountMap = Object.fromEntries(delAccountCounts.map(item => [item.userId, item.count]));

		for (const user of list) {

			const userId = user.userId;
			user.oauthBindings = OAUTH_PROVIDERS.flatMap(provider => bindings.filter(binding => binding.userId === userId && binding.provider === provider.id)
				.map(({ provider, displayName, createTime }) => ({ provider, displayName, createTime })));

			user.receiveEmailCount = receiveMap[userId] || 0;
			user.sendEmailCount = sendMap[userId] || 0;
			user.accountCount = accountMap[userId] || 0;

			user.delReceiveEmailCount = delReceiveMap[userId] || 0;
			user.delSendEmailCount = delSendMap[userId] || 0;
			user.delAccountCount = delAccountMap[userId] || 0;

			const roleIndex = roleList.findIndex(roleRow => user.type === roleRow.roleId);
			let sendAction = {};

			if (roleIndex > -1) {
				sendAction.sendType = roleList[roleIndex].sendType;
				sendAction.sendCount = roleList[roleIndex].sendCount;
				sendAction.hasPerm = true;
			} else {
				sendAction.hasPerm = false;
			}

			if (user.email === c.env.admin) {
				sendAction.sendType = constant.ADMIN_ROLE.sendType;
				sendAction.sendCount = constant.ADMIN_ROLE.sendCount;
				sendAction.hasPerm = true;
				user.type = 0
			}

			user.sendAction = sendAction;
		}

		return { list, total };
	},

	async updateUserInfo(c, userId, recordCreateIp = false) {



		const activeIp = reqUtils.getIp(c);

		const {os, browser, device} = reqUtils.getUserAgent(c);

		const params = {
			os,
			browser,
			device,
			activeIp,
			activeTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
		};

		if (recordCreateIp) {
			params.createIp = activeIp;
		}

		await orm(c)
			.update(user)
			.set(params)
			.where(eq(user.userId, userId))
			.run();
	},

	async setPwd(c, params) {

		const { password, userId } = params;
		assertStrongPassword(password);
		await sessionService.revokeAll(c, userId);
		await this.resetPassword(c, { password }, userId);
	},

	async setStatus(c, params) {

		const { status, userId } = params;
		if (status === userConst.status.BAN) {
			await sessionService.revokeAll(c, userId);
		}

		await orm(c)
			.update(user)
			.set({ status })
			.where(eq(user.userId, userId))
			.run();

	},

	async batchSetStatus(c, params) {
		const { userIds, status } = params;
		const ids = (typeof userIds === 'string' ? userIds.split(',') : userIds).map(Number);
		if (status === userConst.status.BAN) {
			for (const uid of ids) await sessionService.revokeAll(c, uid);
		}
		await orm(c).update(user).set({ status }).where(inList(user.userId, ids)).run();
	},

	async batchRestore(c, params) {
		const { userIds } = params;
		const ids = (typeof userIds === 'string' ? userIds.split(',') : userIds).map(Number);
		await orm(c).update(user).set({ isDel: isDel.NORMAL, status: 0 }).where(inList(user.userId, ids)).run();
	},

	async setType(c, params) {

		const { type, userId } = params;

		const roleRow = await roleService.selectById(c, type);

		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.userId, userId))
			.run();

	},

	async incrUserSendCount(c, quantity, userId) {
		await orm(c).update(user).set({
			sendCount: sql`${user.sendCount}
	  +
	  ${quantity}`
		}).where(eq(user.userId, userId)).run();
	},

	async updateAllUserType(c, type, curType) {
		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.type, curType))
			.run();
	},

	async add(c, params) {

		const { email, type, password } = params;

		const setting = await settingService.query(c);
		if (!settingService.isDomainValid(setting, emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		assertStrongPassword(password);

		const accountRow = await accountService.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		const role = roleService.selectById(c, type);

		if (!role) {
			throw new BizError(t('roleNotExist'));
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		const userId = await userService.insert(c, { email, password: hash, salt, type });

		await userService.updateUserInfo(c, userId, true);

		await accountService.insert(c, { userId: userId, email, type, name: emailUtils.getName(email) });
	},

	async resetDaySendCount(c) {
		const roleList = await roleService.selectByIdsAndSendType(c, 'email:send', roleConst.sendType.DAY);
		const roleIds = roleList.map(action => action.roleId);
		await orm(c).update(user).set({ sendCount: 0 }).where(inList(user.type, roleIds)).run();
	},

	async resetSendCount(c, params) {
		await orm(c).update(user).set({ sendCount: 0 }).where(eq(user.userId, params.userId)).run();
	},

	async restore(c, params) {
		const { userId, type } = params
		await orm(c)
			.update(user)
			.set({ isDel: isDel.NORMAL })
			.where(eq(user.userId, userId))
			.run();
		const userRow = await this.selectById(c, userId);
		await accountService.restoreByEmail(c, userRow.email, userId);

		if (type) {
			await emailService.restoreByUserId(c, userId);
			await accountService.restoreByUserId(c, userId);
		}

	},

	listByRegKeyId(c, regKeyId, size, offset = 0) {
		const query = orm(c)
			.select({email: user.email,createTime: user.createTime})
			.from(user)
			.where(eq(user.regKeyId, regKeyId))
			.orderBy(desc(user.userId));
		return size === undefined ? query.all() : query.limit(size).offset(offset).all();
	},

	async countByRegKeyId(c, regKeyId) {
		const { total } = await orm(c).select({ total: count() }).from(user).where(eq(user.regKeyId, regKeyId)).get();
		return total;
	},

	async autoBanInactiveUsers(c) {
		const settings = await settingService.query(c);
		if (!settings.autoBanMonths || settings.autoBanMonths <= 0) return;

		const cutoffDate = dayjs().subtract(settings.autoBanMonths, 'month').format('YYYY-MM-DD HH:mm:ss');
		await orm(c).update(user).set({ status: userConst.status.BAN })
			.where(and(
				eq(user.status, userConst.status.NORMAL),
				eq(user.isDel, isDel.NORMAL),
				sql`${user.activeTime} IS NOT NULL AND ${user.activeTime} < ${cutoffDate}`
			)).run();
	}
};

export default userService;
