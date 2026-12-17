import { inList } from '../lib/d1-list';
import orm from '../entity/orm';
import regKey from '../entity/reg-key';
import { and, eq, desc, sql, or } from 'drizzle-orm';
import roleService from './role-service';
import BizError from '../error/biz-error';
import { formatDetailDate, toUtc } from '../utils/date-uitil';
import userService from './user-service';
import { t } from '../i18n/i18n.js';
import verifyUtils from '../utils/verify-utils';

export function normalizeInviteInput(params, editing = false) {
	const code = typeof params.code === 'string' ? params.code.trim() : '';
	if (!code) throw new BizError(t('emptyRegKey'), 400);
	if (code.length > 128 || /[\s\x00-\x1f\x7f]/.test(code)) throw new BizError(t('invalidInviteCode'), 400);
	if (!Number.isInteger(params.count) || params.count < (editing ? 0 : 1) || params.count > 99999)
		throw new BizError(t(editing ? 'invalidInviteRemaining' : 'invalidInviteCount'), 400);
	const value = params.expireTime;
	if (editing && value === undefined) return { code, count: params.count };
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$)/.test(value))
		throw new BizError(t('invalidInviteExpiry'), 400);
	const dateOnly = value.length === 10;
	const calendarDay = toUtc(value.slice(0,10) + 'T00:00:00Z');
	if (!calendarDay.isValid() || calendarDay.format('YYYY-MM-DD') !== value.slice(0,10))
		throw new BizError(t('invalidInviteExpiry'), 400);
	const expiry = toUtc(dateOnly ? value + 'T00:00:00+08:00' : value).tz('Asia/Shanghai').startOf('day');
	if (!expiry.isValid() || (dateOnly && expiry.format('YYYY-MM-DD') !== value)
		|| expiry.isBefore(toUtc().tz('Asia/Shanghai').startOf('day')))
		throw new BizError(t('invalidInviteExpiry'), 400);
	return { code, count: params.count, expireTime: expiry.utc().format('YYYY-MM-DD HH:mm:ss') };
}

async function checkInviteRole(c, actor, roleId) {
	const targetRole = roleId && await roleService.selectById(c, roleId);
	if (!targetRole) throw new BizError(t('roleNotExist'), 400);
	if (actor.email === c.env.admin) return;
	const actorRole = await roleService.selectById(c, actor.type);
	const actorLevel = Number(actorRole?.level), targetLevel = Number(targetRole.level);
	if (!Number.isFinite(actorLevel) || !Number.isFinite(targetLevel) || targetLevel <= 0 || targetLevel >= actorLevel)
		throw new BizError(t('cannotCreateHigherRole'), 403);
}

const regKeyService = {

	async add(c, params, userId) {

		const { code, count, expireTime } = normalizeInviteInput(params);
		const roleId = verifyUtils.positiveId(params.roleId);

		const regKeyRow = await orm(c).select().from(regKey).where(eq(regKey.code, code)).get();

		if (regKeyRow) {
			throw new BizError(t('isExistRegKye'));
		}

		const userRow = await userService.selectById(c, userId);
		if (!userRow) throw new BizError(t('unauthorized'), 403);
		await checkInviteRole(c, userRow, roleId);

		const inserted = await c.env.db.prepare(`INSERT INTO reg_key(code,role_id,count,user_id,expire_time)
			SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM reg_key WHERE code=?) RETURNING rege_key_id`)
			.bind(code,roleId,count,userId,expireTime,code).first();
		if (!inserted) throw new BizError(t('isExistRegKye'));
	},

	async update(c, params, userId) {
		const id = verifyUtils.positiveId(params.regKeyId);
		if (!id) throw new BizError(t('inviteRecordNotFound'), 400);
		const actor = await userService.selectById(c, userId);
		if (!actor) throw new BizError(t('unauthorized'), 403);
		const db = orm(c);
		const conditions = [eq(regKey.regKeyId, id)];
		if (actor.email !== c.env.admin) conditions.push(eq(regKey.userId, userId));
		const current = await db.select().from(regKey).where(and(...conditions)).get();
		if (!current) throw new BizError(t('inviteRecordNotFound'), 404);

		const { code, count, expireTime } = normalizeInviteInput(params, true);
		const roleId = verifyUtils.positiveId(params.roleId);
		await checkInviteRole(c, actor, roleId);
		const expected = params.previousCount;
		if (!Number.isSafeInteger(expected) || expected < 0) throw new BizError(t('invalidInviteRemaining'), 400);
		const patch = { code, roleId, expireTime };
		if (count !== expected) {
			conditions.push(eq(regKey.count, expected));
			patch.count = count;
		}
		conditions.push(sql`NOT EXISTS (SELECT 1 FROM reg_key WHERE code = ${code} COLLATE NOCASE AND rege_key_id <> ${id})`);
		const result = await db.update(regKey).set(patch).where(and(...conditions))
			.returning({ id: regKey.regKeyId }).get();
		if (result) return;
		const duplicate = await this.selectByCode(c, code);
		if (duplicate && duplicate.regKeyId !== id) throw new BizError(t('isExistRegKye'), 409);
		throw new BizError(t('inviteCountChanged'), 409);
	},

	async delete(c, params) {
		let {regKeyIds} = params;
		regKeyIds = regKeyIds.split(',').map(id => Number(id));
		await orm(c).delete(regKey).where(inList(regKey.regKeyId,regKeyIds)).run();
	},

	async clearNotUse(c) {
		let now = formatDetailDate(toUtc().tz('Asia/Shanghai').startOf('day'))
		await orm(c).delete(regKey).where(or(eq(regKey.count, 0),sql`datetime(${regKey.expireTime}, '+8 hours') < datetime(${now})`)).run();
	},

	selectByCode(c, code) {
		if (typeof code !== 'string') return null;
		// Public demo invitations are intentional; configured role, quota and expiry still apply.
		return orm(c).select().from(regKey).where(eq(regKey.code, code.trim())).get();
	},

	async list(c, params) {

		const {code} = params
		let query = orm(c).select().from(regKey)

		if (code) {
			const prefix = String(code).trim();
			if (prefix.length > 512) throw new BizError(t('paramsError'));
			query = query.where(sql`substr(${regKey.code}, 1, length(${prefix})) = ${prefix}`)
		}

		const regKeyList = await query.orderBy(desc(regKey.regKeyId)).all();
		const roleList = await roleService.roleSelectUse(c);

		const today = toUtc().tz('Asia/Shanghai').startOf('day')

		regKeyList.forEach(regKeyRow => {

			const index = roleList.findIndex(roleRow => roleRow.roleId === regKeyRow.roleId)
			regKeyRow.roleName = index > -1 ? roleList[index].name : ''

			const expireTime = toUtc(regKeyRow.expireTime).tz('Asia/Shanghai').startOf('day');
			regKeyRow.expireDate = regKeyRow.expireTime ? expireTime.format('YYYY-MM-DD') : null;

			if (expireTime.isBefore(today)) {
				regKeyRow.expireTime = null
			}
		})

		return regKeyList;
	},

	async reduceCount(c, code, count) {
		await orm(c).update(regKey).set({
			count: sql`${regKey.count}
	  -
	  ${count}`
		}).where(eq(regKey.code, code)).run();
	},

	async history(c, params) {
		const regKeyId = verifyUtils.positiveId(params.regKeyId);
		if (!regKeyId) throw new BizError(t('inviteRecordNotFound'), 400);
		if (params.page === undefined) return userService.listByRegKeyId(c, regKeyId);
		const page = verifyUtils.positiveId(params.page);
		if (!page) throw new BizError(t('invalidInviteHistoryPage'), 400);
		const size = 10;
		const total = await userService.countByRegKeyId(c, regKeyId);
		const currentPage = Math.min(page, Math.max(1, Math.ceil(total / size)));
		return { list: total ? await userService.listByRegKeyId(c, regKeyId, size, (currentPage - 1) * size) : [], total, page: currentPage, size };
	}
}

export default regKeyService;
