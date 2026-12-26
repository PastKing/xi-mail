import app from '../hono/hono';
import result from '../model/result';
import KvConst from '../const/kv-const';
import orm from '../entity/orm';
import email from '../entity/email';
import BizError from '../error/biz-error';
import { and, eq, desc, count, sql } from 'drizzle-orm';
import { emailConst, isDel } from '../const/entity-const';
import { readMailList } from '../lib/mail-list-read';

/** Verify x-admin-auth header against stored global token */
async function verifyAdminToken(c) {
	const enabled = await c.env.kv.get(KvConst.GLOBAL_TOKEN_ENABLED);
	if (enabled !== '1') {
		throw new BizError('Global Token 未启用', 403);
	}
	const storedToken = await c.env.kv.get(KvConst.GLOBAL_TOKEN);
	if (!storedToken) {
		throw new BizError('Global Token 未配置', 403);
	}
	const headerToken = c.req.header('x-admin-auth');
	if (!headerToken || headerToken !== storedToken) {
		throw new BizError('Token 验证失败', 401);
	}
}

/**
 * GET /admin/mails
 * Query params: limit (default 20), offset (default 0), address (required)
 * Header: x-admin-auth: <token>
 */
app.get('/admin/mails', async (c) => {
	c.header('Cache-Control', 'no-store');
	await verifyAdminToken(c);

	let { limit = '20', offset = '0', address } = c.req.query();
	limit = Math.max(1, Math.min(Math.floor(Number(limit) || 20), 100));
	offset = Number.isSafeInteger(Number(offset)) ? Math.max(Number(offset), 0) : 0;
	address = address?.trim();

	if (!address) {
		throw new BizError('address 参数必填', 400);
	}

	const db = orm(c);

	const filter = and(eq(email.toEmail, address), eq(email.isDel, isDel.NORMAL),
		sql`(${email.status} IS NULL OR ${email.status} <> ${emailConst.status.SAVING})`);
	const rows = await readMailList(db.select({
			emailId:   email.emailId,
			messageId: email.messageId,
			sendEmail: email.sendEmail,
			name:      email.name,
			toEmail:   email.toEmail,
			subject:   email.subject,
			text:      email.text,
			content:   email.content,
			createTime:email.createTime,
			unread:    email.unread,
			type:      email.type,
		})
		.from(email)
		.where(filter)
		.orderBy(desc(email.emailId))
		.limit(limit)
		.offset(offset));

	const total = rows.length < limit && (!offset || rows.length)
		? offset + rows.length
		: (await readMailList(db.select({ total: count() }).from(email).where(filter), 'get')).total;

	return c.json({
		results: rows,
		count: total,
	});
});
