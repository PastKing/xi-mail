import { inList } from '../lib/d1-list';
import orm from '../entity/orm';
import { star } from '../entity/star';
import emailService from './email-service';
import BizError from '../error/biz-error';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import email from '../entity/email';
import { emailBriefColumns, applyMailPreviews } from '../lib/email-list-columns';
import { readMailList } from '../lib/mail-list-read';
import { ensureMailIndexes } from './mail-index-service';
import { isDel } from '../const/entity-const';
import { t } from '../i18n/i18n'
import starSchemaService from './star-schema-service';
const starService = {

	async add(c, params, userId) {
		const emailId = Number(params.emailId);
		if (!emailId) {
			throw new BizError(t('starNotExistEmail'));
		}
		const email = await emailService.selectById(c, emailId);
		if (!email || email.userId !== userId) {
			throw new BizError(t('starNotExistEmail'));
		}
		await starSchemaService.ensure(c);
		await orm(c).insert(star).values({ userId, emailId })
			.onConflictDoNothing({ target: [star.userId, star.emailId] }).run();
	},

	async cancel(c, params, userId) {
		const { emailId } = params;
		await orm(c).delete(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.run();
	},

	async list(c, params, userId) {
		await ensureMailIndexes(c);
		await starSchemaService.ensure(c);
		let { emailId, size } = params;
		emailId = Number(emailId);
		size = Math.min(50, Math.max(1, Math.floor(Number(size) || 20)));

		if (!emailId) {
			emailId = 9999999999;
		}

		const list = await readMailList(orm(c).select({
			isStar: sql`1`.as('isStar'),
			starId: star.starId,
			...emailBriefColumns
		}).from(star)
			.innerJoin(email, eq(email.emailId, star.emailId))
			.where(
				and(
					eq(star.userId, userId),
					eq(email.userId, userId),
					eq(email.isDel, isDel.NORMAL),
					lt(star.emailId, emailId)))
			.orderBy(desc(star.emailId))
			.limit(size));

		applyMailPreviews(list);

		return { list };
	},
	async removeByEmailIds(c, emailIds) {
		await orm(c).delete(star).where(inList(star.emailId, emailIds)).run();
	}
};

export default starService;
