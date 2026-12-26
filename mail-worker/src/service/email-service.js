import { inList } from '../lib/d1-list';
import orm from '../entity/orm';
import email from '../entity/email';
import { emailBriefColumns, applyMailPreviews } from '../lib/email-list-columns';
import { readMailList } from '../lib/mail-list-read';
import { attConst, emailConst, isDel, settingConst } from '../const/entity-const';
import { and, desc, eq, gt, lt, count, asc, sql, ne, or, lte, gte } from 'drizzle-orm';
import { star } from '../entity/star';
import settingService from './setting-service';
import accountService from './account-service';
import BizError from '../error/biz-error';
import emailUtils from '../utils/email-utils';
import verifyUtils from '../utils/verify-utils';
import { Resend } from 'resend';
import attService from './att-service';
import attachmentAccess from './attachment-access-service';
import {rewriteAttachmentImages} from './attachment-access-service';
import outboundImage from './outbound-image-service';
import attachmentPolicyService from './attachment-policy-service';
import {readCleanupPolicy} from './cleanup-policy';
import { parseHTML } from 'linkedom';
import userService from './user-service';
import roleService from './role-service';
import user from '../entity/user';
import starService from './star-service';
import dayjs from 'dayjs';
import kvConst from '../const/kv-const';
import { t } from '../i18n/i18n'
import account from "../entity/account";
import { att } from '../entity/att';
import telegramService from './telegram-service';
import permService from './perm-service';
import subWorkerService from './sub-worker-service';
import queenSmtpService from './queen-smtp-service';
import sendflareService from './sendflare-service';
import smtpDogService from './smtpdog-service';
import domainUtils from '../utils/domain-uitls';
import { hasAdminMailSearch, mailFilterConditions, personalMailConditions } from './mail-filter-service';
import { ensureMailIndexes } from './mail-index-service';
import starSchemaService from './star-schema-service';

// QueenSMTP 的消息 id 存在 resend_email_id 字段，加前缀区分来源，避免和 Resend 的状态回调混淆
const QUEEN_ID_PREFIX = 'queensmtp:';

// Check mailbox availability only for unassigned deliveries. Old mail keeps its original delivery status.
const adminMailColumns = {
	...emailBriefColumns, userEmail: user.email,
	canCreateMailbox: sql`CASE WHEN ${email.status} = ${emailConst.status.NOONE}
		AND ${email.type} = 0 AND ${email.userId} = 0 AND ${email.accountId} = 0 AND ${email.isDel} = 0
		THEN NOT EXISTS (SELECT 1 FROM account a WHERE a.email = ${email.toEmail} COLLATE NOCASE AND a.is_del=0)
		ELSE 0 END`.mapWith(Boolean),
};

// Older clients expect the newest 20 rows as an array. New clients drain
// the oldest unseen rows first so a burst of arrivals cannot skip a page.
function pollPage(list, cursor, through) {
	const last = list.at(-1)?.emailId ?? cursor;
	return { list, cursor: list.length === 20 ? last : Math.max(last, through) };
}

function latestAdminReceipt(c, after = 0) {
	return readMailList(orm(c).select({
		emailId: email.emailId, accountId: email.accountId, userId: email.userId
	}).from(email)
		.where(and(eq(email.type, emailConst.type.RECEIVE), ne(email.status, emailConst.status.SAVING), gt(email.emailId, after)))
		.orderBy(desc(email.emailId)).limit(1), 'get');
}

const emailService = {

	async list(c, params, userId) {
		await ensureMailIndexes(c);

		let { emailId, type, accountId, size, timeSort, allReceive } = params;

		size = Math.min(50, Math.max(1, Math.floor(Number(size) || 20)));
		emailId = Number(emailId);
		timeSort = Number(timeSort);
		accountId = Number(accountId);
		allReceive = Number(allReceive);

		const firstPage = !emailId;

		if (accountId > 0) {
			const accountRow = await accountService.selectOwnedById(c, accountId, userId);
			if (!accountRow) return { list: [], total: 0, latestEmail: { emailId: 0, accountId, userId } };
			if (isNaN(allReceive)) allReceive = accountRow.allReceive;
		} else if (isNaN(allReceive)) allReceive = 1;

		const filters = personalMailConditions(c, { ...params, type, accountId, allReceive }, userId);
		const scope = personalMailConditions(c, { type, accountId, allReceive }, userId);
		const searching = filters.length > scope.length;
		if (firstPage && !searching && Number(type) === emailConst.type.RECEIVE) {
			await subWorkerService.syncAll(c);
		}

		await starSchemaService.ensure(c);
		const skipStats = !firstPage && (params.skipStats === '1' || params.skipStats === true);
		// Snapshot the mailbox before a filtered scan. Polls need not rescan old
		// non-matches, even if this search returns no rows.
		const reuseFirst = firstPage && !timeSort && !searching;
		let latestEmail = skipStats || reuseFirst ? null : await readMailList(orm(c).select({
			emailId: email.emailId, accountId: email.accountId, userId: email.userId
		}).from(email).innerJoin(account, eq(account.accountId,email.accountId))
			.where(and(...scope, eq(account.isDel,isDel.NORMAL)))
			.orderBy(desc(email.emailId)).limit(1), 'get');
		const query = orm(c)
			.select({
				...emailBriefColumns,
				starId: star.starId
			})
			.from(email)
			.leftJoin(
				star,
				and(
					eq(star.emailId, email.emailId),
					eq(star.userId, userId)
				)
			).innerJoin(
				account,
				eq(account.accountId, email.accountId)
			)
			.where(
				and(
					...filters,
					firstPage ? undefined : timeSort ? gt(email.emailId, emailId) : lt(email.emailId, emailId),
					eq(account.isDel, isDel.NORMAL)
				)
			);

		if (timeSort) {
			query.orderBy(asc(email.emailId));
		} else {
			query.orderBy(desc(email.emailId));
		}

		const list = await readMailList(query.limit(firstPage ? size + 1 : size));
		const complete = firstPage && list.length <= size;
		if (list.length > size) list.pop();
		const total = skipStats ? null : complete ? list.length : (await readMailList(orm(c)
			.select({ total: count() }).from(email).innerJoin(account, eq(account.accountId, email.accountId))
			.where(and(...filters, eq(account.isDel, isDel.NORMAL))), 'get')).total;
		if (reuseFirst && list.length) latestEmail = { emailId: list[0].emailId, accountId: list[0].accountId, userId };

		for (const item of list) item.isStar = item.starId != null ? 1 : 0;

		applyMailPreviews(list);

		if (!latestEmail && !skipStats) {
			latestEmail = {
				emailId: 0,
				accountId: accountId,
				userId: userId,
			}
		}

		return { list, total, latestEmail };
	},

	async delete(c, params, userId) {
		const { emailIds } = params;
		const emailIdList = emailIds.split(',').map(Number);
		const { syncDelete } = await settingService.query(c);

		if (syncDelete === settingConst.syncDelete.OPEN) {
			const ownedRows = await orm(c).select({ emailId: email.emailId }).from(email)
				.where(and(eq(email.userId, userId), inList(email.emailId, emailIdList)))
				.all();
			const ownedIds = ownedRows.map(row => row.emailId);
			if (ownedIds.length) {
				await this.physicsDelete(c, { emailIds: ownedIds.join(',') });
			}
			return;
		}

		await orm(c).update(email).set({ isDel: isDel.DELETE }).where(
			and(
				eq(email.userId, userId),
				inList(email.emailId, emailIdList)))
			.run();
	},

	receive(c, params, cidAttList, r2domain) {
		params.content = this.imgReplace(params.content, cidAttList, r2domain)
		return orm(c).insert(email).values({ ...params }).returning().get();
	},

	// 选择域名的发件服务：按「发件服务」设置优先，未设置时 Resend 优先，保持旧行为
	resolveSendProvider(setting, domain, hasAttachments, emailBinding) {
		const resendToken = setting.resendTokens?.[domain];
		const queenToken = setting.queenTokens?.[domain];
		const flareToken = setting.sendflareTokens?.[domain];
		const dogToken = setting.smtpDogTokens?.[domain];
		const preferred = setting.sendProviders?.[domain];

		const resend = resendToken ? { type: 'resend', token: resendToken } : null;
		const queen = queenToken ? { type: 'queensmtp', token: queenToken } : null;
		const flare = flareToken ? { type: 'sendflare', token: flareToken } : null;
		const smtpdog = dogToken ? { type: 'smtpdog', token: dogToken } : null;
		const cloudflare = preferred === 'cloudflare'
			? (typeof emailBinding?.send === 'function' ? { type: 'cloudflare' } : null)
			: null;

		if (preferred === 'cloudflare' && !cloudflare) throw new BizError(t('cloudflareEmailNotConfigured'), 503);

		if (preferred === 'smtpdog' && !smtpdog) throw BizError.translated('smtpDogInvalidKey', 400);
		let provider = ({ resend, queensmtp: queen, sendflare: flare, smtpdog, cloudflare })[preferred] || resend || queen || flare || smtpdog;

		//QueenSMTP 不支持附件，有附件时换用 Resend
		if (provider?.type === 'queensmtp' && hasAttachments) {
			if (!resend) throw new BizError(t('queenNoAttachment'));
			provider = resend;
		}

		return provider;
	},

	//邮件发送
	async send(c, params, userId) {

		let {
			accountId, //发送账号id
			name, //发件人名字
			sendType, //发件类型
			emailId, //邮件id，如果是回复邮件会带
			receiveEmail, //收件人邮箱
			cc,
			bcc,
			text, //邮件纯文本
			content, //邮件内容
			subject, //邮件标题
			attachments //附件
		} = params;

		const recipientGroups = [];
		const seenRecipients = new Set();
		for (const [field, value] of [['receiveEmail', receiveEmail], ['cc', cc], ['bcc', bcc]]) {
			if (value == null && field !== 'receiveEmail') {
				recipientGroups.push([]);
				continue;
			}
			if (!Array.isArray(value) || value.length > 100) throw new BizError(t('invalidRecipient'), 400);
			const normalized = [];
			for (const address of value) {
				if (typeof address !== 'string' || address.length > 320) throw new BizError(t('invalidRecipient'), 400);
				const trimmed = address.trim();
				if (!verifyUtils.isEmail(trimmed)) throw new BizError(t('invalidRecipient'), 400);
				const key = trimmed.toLowerCase();
				if (!seenRecipients.has(key)) {
					seenRecipients.add(key);
					normalized.push(trimmed);
				}
			}
			recipientGroups.push(normalized);
		}
		[receiveEmail, cc, bcc] = recipientGroups;
		if (!receiveEmail.length) throw new BizError(t('emptyRecipientMsg'), 400);
		if (receiveEmail.length + cc.length + bcc.length > 100) throw new BizError(t('invalidRecipient'), 400);
		const allRecipients = [...receiveEmail, ...cc, ...bcc];

		const setting = await settingService.sending(c);
		const { r2Domain, send, domainList } = setting;

		//判断是否关闭发件功能
		if (send === settingConst.send.CLOSE) {
			throw new BizError(t('disabledSend'), 403);
		}
		const accountRow = await accountService.selectOwnedById(c, accountId, userId);
		if (!accountRow) throw new BizError(t('senderAccountNotExist'));
		const domain = emailUtils.getDomain(accountRow.email);
		if (!domainList.includes('@' + domain)) throw new BizError(t('noDomainPermSend'), 403);

		let { imageDataList, html } = await attService.toImageUrlHtml(c, content);

		//数量校验必须在发件之前，否则邮件已经发出去了才报错
		if (imageDataList.length > 10) {
			throw new BizError(t('imageAttLimit'));
		}

		if (attachments?.length > 10) {
			throw new BizError(t('attLimit'));
		}
		await attachmentPolicyService.assertAllowed(c, [...imageDataList, ...(Array.isArray(attachments) ? attachments : [])]);

		const userRow = await userService.selectById(c, userId);
		const roleRow = await roleService.selectById(c, userRow.type);

		//判断接收方是不是全部为站内邮箱
		const allInternal = allRecipients.every(email => {
			const domain = '@' + emailUtils.getDomain(email);
			return domainList.includes(domain);
		});

		if (c.env.admin !== userRow.email) {

			//发件被禁用
			if (roleRow.sendType === 'ban') {
				throw new BizError(t('bannedSend'), 403);
			}

			//发件被禁用
			if (roleRow.sendType === 'internal' && !allInternal) {
				throw new BizError(t('onlyInternalSend'), 403);
			}

		}

		//如果不是管理员，权限设置了发送次数
		if (c.env.admin !== userRow.email && roleRow.sendCount) {

			if (userRow.sendCount >= roleRow.sendCount) {
				if (roleRow.sendType === 'day') throw new BizError(t('daySendLimit'), 403);
				if (roleRow.sendType === 'count') throw new BizError(t('totalSendLimit'), 403);
			}

			if (userRow.sendCount + allRecipients.length > roleRow.sendCount) {
				if (roleRow.sendType === 'day') throw new BizError(t('daySendLack'), 403);
				if (roleRow.sendType === 'count') throw new BizError(t('totalSendLack'), 403);
			}

		}

		if (c.env.admin !== userRow.email) {
			//用户没有这个域名的使用权限
			if(!roleService.hasAvailDomainPerm(roleRow.availDomain, accountRow.email)) {
				throw new BizError(t('noDomainPermSend'),403)
			}

		}

		const provider = allInternal ? null : this.resolveSendProvider(setting, domain, attachments?.length > 0, c.env.EMAIL);
		if (provider?.type === 'cloudflare' && allRecipients.length > 50) {
			throw new BizError(t('cloudflareEmailRecipientLimit'), 400);
		}
		if (provider?.type === 'queensmtp' && (cc.length || bcc.length)) {
			throw new BizError(t('queenNoCcBcc'), 400);
		}

		//如果接收方存在站外邮箱，又没有可用的发件服务
		if (!provider && !allInternal) {
			throw new BizError(t('noResendToken'));
		}

		//没有发件人名字自动截取
		name = typeof name === 'string' ? name.replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '';
		if (!name) {
			name = emailUtils.getName(accountRow.email);
		}

		let emailRow = {
			messageId: null
		};

		//如果是回复邮件
		if (sendType === 'reply') {

			emailRow = await this.selectById(c, emailId);

			if (!emailRow) {
				throw new BizError(t('notExistEmailReply'));
			}

		}

		let resendResult = {};
		let providerMessage = null;

		if (provider?.type === 'smtpdog') {
			smtpDogService.validate({ to: receiveEmail, cc, bcc, attachments, subject, text, html, name });
		}
		// 不支持 CID 的服务使用单张图片的独立链接，不向收件人传递登录会话。
		let linkedHtml = html;
		if (provider?.type === 'queensmtp' || provider?.type === 'smtpdog') {
			const baseUrl = domainUtils.toOssDomain(r2Domain) || new URL(c.req.url).origin;
			const outgoingUrls={};
			for (const image of imageDataList) outgoingUrls[image.key]=await outboundImage.issue(c,image.key,userId);
			linkedHtml = rewriteAttachmentImages(this.imgReplace(html, imageDataList, r2Domain),outgoingUrls).replace(/{{domain}}/g, baseUrl + '/');
		}

		if (provider?.type === 'smtpdog') {
			const id = await smtpDogService.send(provider.token, {
				from: accountRow.email, name, to: receiveEmail, subject, html: linkedHtml, text,
			});
			resendResult = { data: { id: 'smtpdog:' + id } };
		} else if (provider?.type === 'queensmtp') {
			const { ids, failed } = await queenSmtpService.send(provider.token, {
				from: accountRow.email,
				fromName: name,
				to: receiveEmail,
				cc,
				bcc,
				subject,
				html: linkedHtml,
				text,
				inReplyTo: sendType === 'reply' ? emailRow.messageId : null,
			});

			resendResult = { data: { id: QUEEN_ID_PREFIX + ids[0] } };

			if (failed.length > 0) {
				providerMessage = 'QueenSMTP: ' + failed.map(item => `${item.to} ${item.error}`).join('; ');
			}

		} else if (!allInternal && provider.type === 'sendflare') {
			const id = await sendflareService.send(provider.token, {
				from: accountRow.email, to: receiveEmail, subject, html, text,
				cc, bcc,
				attachments: [...imageDataList, ...attachments],
				inReplyTo: sendType === 'reply' ? emailRow.messageId : null,
			});
			resendResult = { data: { id: 'sendflare:' + id } };
		} else if (!allInternal && provider.type === 'cloudflare') {
			try {
				const result = await c.env.EMAIL.send({
					from: { email: accountRow.email, name },
					to: receiveEmail,
					...(cc.length ? { cc } : {}),
					...(bcc.length ? { bcc } : {}),
					subject,
					text,
					html,
					attachments: [...imageDataList, ...attachments].map(item => ({
						content: item.content,
						filename: item.filename,
						type: item.mimeType || item.contentType || item.type || 'application/octet-stream',
						disposition: item.contentId ? 'inline' : 'attachment',
						...(item.contentId ? { contentId: item.contentId } : {}),
					})),
				});
				if (!result?.messageId) throw new Error('Email Service did not return a message ID');
				resendResult = { data: { id: 'cloudflare:' + result.messageId } };
			} catch (error) {
				console.error('Cloudflare Email send failed', error?.code || 'unknown');
				throw new BizError(t('cloudflareEmailSendFailed', { message: error?.message || '' }), 502);
			}
		} else if (!allInternal) {

			const resend = new Resend(provider.token);

			const sendForm = {
				from: `"${name.replace(/["\\]/g, '\\$&')}" <${accountRow.email}>`,
				to: [...receiveEmail],
				...(cc.length ? { cc: [...cc] } : {}),
				...(bcc.length ? { bcc: [...bcc] } : {}),
				subject: subject,
				text: text,
				html: html,
				attachments: [...imageDataList, ...attachments]
			};

			if (sendType === 'reply') {
				sendForm.headers = {
					'in-reply-to': emailRow.messageId,
					'references': emailRow.messageId
				};
			}

			resendResult = await resend.emails.send(sendForm);

		}

		const { data, error } = resendResult;


		if (error) {
			throw new BizError(error.message);
		}

		imageDataList = imageDataList.map(item => ({...item, contentId: `<${item.contentId}>`}))

		//把图片标签cid标签切换会通用url
		html = this.imgReplace(html, imageDataList, r2Domain);

		//封装数据保存到数据库
		const emailData = {};
		emailData.sendEmail = accountRow.email;
		emailData.name = name;
		emailData.subject = subject;
		emailData.content = html;
		emailData.text = text;
		emailData.accountId = accountId;
		emailData.status = emailConst.status.SENT;
		emailData.type = emailConst.type.SEND;
		emailData.userId = userId;
		emailData.resendEmailId = data?.id;
		if (providerMessage) {
			emailData.message = providerMessage;
		}

		const recipient = [];

		receiveEmail.forEach(item => {
			recipient.push({ address: item, name: '' });
		});

		emailData.recipient = JSON.stringify(recipient);
		emailData.cc = JSON.stringify(cc);
		emailData.bcc = JSON.stringify(bcc);

		if (sendType === 'reply') {
			emailData.inReplyTo = emailRow.messageId;
			emailData.relation = emailRow.messageId;
		}

		//如果权限有发送次数增加用户发送次数
		if (roleRow.sendCount && roleRow.sendType !== 'internal') {
			await userService.incrUserSendCount(c, allRecipients.length, userId);
		}

		//保存到数据库并返回结果
		const emailResult = await orm(c).insert(email).values(emailData).returning().get();

		//保存内嵌附件
		if (imageDataList.length > 0) {
			await attService.saveArticleAtt(c, imageDataList, userId, accountId, emailResult.emailId);
		}

		//保存普通附件
		if (attachments?.length > 0) {
			await attService.saveSendAtt(c, attachments, userId, accountId, emailResult.emailId);
		}

		const attList = await attService.selectByEmailIds(c, [emailResult.emailId]);
		emailResult.attList = attList;

		//如果全是站内接收方，直接写入数据库
		if (allInternal) {
			await this.HandleOnSiteEmail(c, allRecipients, emailResult, attList);
		}

		const dateStr = dayjs().format('YYYY-MM-DD');
		let daySendTotal = await c.env.kv.get(kvConst.SEND_DAY_COUNT + dateStr);

		//记录每天发件次数统计
		if (!daySendTotal) {
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(allRecipients.length), { expirationTtl: 60 * 60 * 24 });
		} else  {
			daySendTotal = Number(daySendTotal) + allRecipients.length
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(daySendTotal), { expirationTtl: 60 * 60 * 24 });
		}

		return [ emailResult ];
	},

	//处理站内邮件发送
	async HandleOnSiteEmail(c, receiveEmail, sendEmailData, attList) {

		const { noRecipient  } = await settingService.query(c);

		//查询所有收件人账号信息
		let accountList = await orm(c).select().from(account).where(inList(account.email, receiveEmail)).all();

		//查询所有收件人权限身份
		const userIds = accountList.map(accountRow => accountRow.userId);
		let roleList = await roleService.selectByUserIds(c, userIds);

		//封装数据库准备保存到数据库
		const emailDataList = [];

		for (const email of receiveEmail) {

			//把发件人邮件改成收件
			const emailValues = {...sendEmailData}
			emailValues.status = emailConst.status.RECEIVE;
			emailValues.type = emailConst.type.RECEIVE;
			emailValues.toEmail = email;
			emailValues.toName = emailUtils.getName(email);
			// Blind-copy addresses belong only to the sender's Sent item.
			emailValues.bcc = '[]';
			emailValues.emailId = null;

			const accountRow = accountList.find(accountRow => accountRow.email === email);

			//如果收件人存在就把邮件信息改成收件人的
			if (accountRow) {

				//设置给收件人保存
				emailValues.userId = accountRow.userId;
				emailValues.accountId = accountRow.accountId;
				emailValues.type = emailConst.type.RECEIVE;
				emailValues.status = emailConst.status.RECEIVE;

				const roleRow = roleList.find(roleRow => roleRow.userId === accountRow.userId);

				let { banEmail, availDomain, userEmail } = roleRow;

				//如果收件人没有这个域名的使用权限和有邮件拦截，就把邮件改为拒收状态
				if (email !== c.env.admin) {

					if (!roleService.isPrimaryEmail(userEmail, accountRow.email) && !roleService.hasAvailDomainPerm(availDomain, email)) {
						emailValues.status = emailConst.status.BOUNCED;
						emailValues.message = `The recipient <${email}> is not authorized to use this domain.`;
					} else if(roleService.isBanEmail(banEmail, sendEmailData.sendEmail)) {
						emailValues.status = emailConst.status.BOUNCED;
						emailValues.message = `The recipient <${email}> is disabled from receiving emails.`;
					}

				}

				emailDataList.push(emailValues);

			} else {

				//设置无收件人邮件信息
				emailValues.userId = 0;
				emailValues.accountId = 0;
				emailValues.type = emailConst.type.RECEIVE;
				emailValues.status = emailConst.status.NOONE;

				//如果无人收件关闭改为拒收
				if (noRecipient === settingConst.noRecipient.CLOSE) {
					emailValues.status = emailConst.status.BOUNCED;
					emailValues.message = `Recipient not found: <${email}>`;
				}

				emailDataList.push(emailValues);

			}

		}

		//保存邮件
		const receiveEmailList = emailDataList.filter(emailRow => emailRow.status === emailConst.status.RECEIVE || emailRow.status === emailConst.status.NOONE);

		for (const emailData of receiveEmailList) {

			const emailRow = await orm(c).insert(email).values(emailData).returning().get();

			//设置附件保存
			for (const attRow of attList) {
				const attValues = {...attRow};
				attValues.emailId = emailRow.emailId;
				attValues.accountId = emailRow.accountId;
				attValues.userId = emailRow.userId;
				attValues.attId = null;
				await orm(c).insert(att).values(attValues).run();
			}

		}

		const bouncedEmail = emailDataList.find(emailRow => emailRow.status === emailConst.status.BOUNCED);


		let status = emailConst.status.DELIVERED;
		let message = ''
		//如果有拒收邮件，就把发件人的邮件改成拒收
		if (bouncedEmail) {
			const messageJson = { message: bouncedEmail.message };
			message = JSON.stringify(messageJson);
			status = emailConst.status.BOUNCED;
		}

		await orm(c).update(email).set({ status, message: message }).where(eq(email.emailId, sendEmailData.emailId)).run();

	},

	imgReplace(content, cidAttList, r2domain) {

		if (!content) {
			return ''
		}

		const { document } = parseHTML(content);

		const images = Array.from(document.querySelectorAll('img'));

		const useAtts = []

		for (const img of images) {

			const src = img.getAttribute('src');
			if (src && src.startsWith('cid:') && cidAttList) {

				const cid = src.replace(/^cid:/, '');
				const attCidIndex = cidAttList.findIndex(cidAtt => cidAtt.contentId.replace(/^<|>$/g, '') === cid);

				if (attCidIndex > -1) {
					const cidAtt = cidAttList[attCidIndex];
					img.setAttribute('src', '{{domain}}' + cidAtt.key);
					useAtts.push(cidAtt)
				}

			}

			const attKey = attService.toAttKey(src, r2domain);

			if (attKey) {
				img.setAttribute('src', '{{domain}}' + attKey);
			}

		}

		useAtts.forEach(att => {
			att.type = attConst.type.EMBED
		})

		return document.toString();
	},

	selectById(c, emailId) {
		return orm(c).select().from(email).where(
			and(eq(email.emailId, emailId),
				eq(email.isDel, isDel.NORMAL)))
			.get();
	},

	// 懒加载正文：列表只返回摘要，打开邮件时再取全文
	async content(c, params, userId) {
		const emailId = Number(params.emailId);
		const currentUser = c.get('user');
		let canViewAll = currentUser?.email === c.env.admin;
		if (!canViewAll) {
			const keys = await permService.userPermKeys(c, userId);
			canViewAll = keys.includes('all-email:query') || keys.includes('*');
		}

		const emailRow = await orm(c).select({
			emailId: email.emailId,
			userId: email.userId,
			content: email.content,
			text: email.text
		}).from(email).where(and(eq(email.emailId, emailId), canViewAll ? sql`1 = 1` : eq(email.userId, userId))).get();

		if (!emailRow) {
			throw new BizError(t('unauthorized'), 404);
		}

		return {
			emailId: emailRow.emailId,
			content: emailRow.content,
			text: emailRow.text,
			...await attachmentAccess.prepare(c,emailRow,userId),
		};
	},

	async latest(c, params, userId) {
		await ensureMailIndexes(c);
		let { emailId, accountId, allReceive } = params;
		allReceive = Number(allReceive);
		const accountRow = await accountService.selectOwnedById(c, accountId, userId);
		if (!accountRow) return [];

		if (isNaN(allReceive)) {
			allReceive = accountRow.allReceive;
		}

		const filters = personalMailConditions(c, { ...params, accountId, allReceive, type: 0 }, userId);
		const scope = personalMailConditions(c, { accountId, allReceive, type: 0 }, userId);
		if (filters.length === scope.length) await subWorkerService.syncAll(c);
		const polling = params.poll === '1';
		const cursor = Number(emailId) || 0;
		let through = cursor;
		if (polling && filters.length > scope.length) {
			const newest = await readMailList(orm(c).select({ id: email.emailId }).from(email)
				.innerJoin(account, eq(account.accountId, email.accountId))
				.where(and(...scope, gt(email.emailId, cursor), eq(account.isDel, isDel.NORMAL)))
				.orderBy(desc(email.emailId)).limit(1), 'get');
			if (!newest) return { list: [], cursor };
			through = newest.id;
		}

		const list = await readMailList(orm(c).select({...emailBriefColumns}).from(email)
			.innerJoin(
				account,
				eq(account.accountId, email.accountId)
			)
			.where(
				and(
					gt(email.emailId, cursor),
					...filters,
					eq(account.isDel, isDel.NORMAL),
				))
			.orderBy(polling ? asc(email.emailId) : desc(email.emailId))
			.limit(20));

		applyMailPreviews(list);
		return polling ? pollPage(list, cursor, through) : list;
	},

	async physicsDelete(c, params) {
		let { emailIds } = params;
		emailIds = emailIds.split(',').map(Number);
		await attService.removeByEmailIds(c, emailIds);
		await starService.removeByEmailIds(c, emailIds);
		await orm(c).delete(email).where(inList(email.emailId, emailIds)).run();
	},

	async physicsDeleteUserIds(c, userIds) {
		await attService.removeByUserIds(c, userIds);
		await orm(c).delete(email).where(inList(email.userId, userIds)).run();
	},

	updateEmailStatus(c, params) {
		const { status, resendEmailId, message } = params;
		return orm(c).update(email).set({
			status: status,
			message: message
		}).where(eq(email.resendEmailId, resendEmailId)).returning().get();
	},

	async selectUserEmailCountList(c, userIds) {
		const result = await orm(c)
			.select({
				userId: email.userId,
				type: email.type,
				deleted: email.isDel,
				count: count(email.emailId)
			})
			.from(email)
			.where(and(
				inList(email.userId, userIds),
				ne(email.status, emailConst.status.SAVING),
			))
			.groupBy(email.userId, email.type, email.isDel);
		return result;
	},

	async allList(c, params) {
		await ensureMailIndexes(c);

		const size = Math.min(50, Math.max(1, Math.floor(Number(params.size) || 20)));
		const cursor = Number(params.emailId);
		const ascending = Boolean(Number(params.timeSort));
		const searching = hasAdminMailSearch(params);
		const skipStats = Boolean(cursor) && (params.skipStats === '1' || params.skipStats === true);
		const countFromPage = !cursor;
		const filters = mailFilterConditions(c, params);
		if (!cursor && !searching) await subWorkerService.syncInBackground(c);

		const db = orm(c);
		const cursorFilter = cursor ? (ascending ? gt(email.emailId, cursor) : lt(email.emailId, cursor)) : undefined;
		const countQuery = db.select({ total: count() }).from(email);
		if (params.userEmail) countQuery.leftJoin(user, eq(email.userId, user.userId));
		const listQuery = db.select(adminMailColumns)
			.from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(and(cursorFilter, ...filters))
			.orderBy(ascending ? asc(email.emailId) : desc(email.emailId))
			.limit(countFromPage ? size + 1 : size);
		const latest = skipStats ? null : await latestAdminReceipt(c);
		const list = await readMailList(listQuery);
		const complete = countFromPage && list.length <= size;
		if (list.length > size) list.pop();
		const total = skipStats ? null : complete ? list.length
			: (await readMailList(countQuery.where(and(...filters)), 'get')).total;
		applyMailPreviews(list);
		const latestEmail = latest ?? (skipStats ? null : { emailId: 0, accountId: 0, userId: 0 });

		return { list, total, latestEmail };
	},

	async allEmailLatest(c, params) {
		await ensureMailIndexes(c);

		const { emailId } = params;
		const conditions = mailFilterConditions(c, { ...params, type: 'receive' });

		const polling = params.poll === '1';
		const cursor = Number(emailId) || 0;
		const searching = hasAdminMailSearch(params);
		if (!searching) await subWorkerService.syncAll(c);
		let through = cursor;
		if (polling && (searching || conditions.length > 2)) {
			const newest = await latestAdminReceipt(c, cursor);
			if (!newest) return { list: [], cursor };
			through = newest.emailId;
		}

		const list = await readMailList(orm(c).select(adminMailColumns).from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(
				and(
					gt(email.emailId, cursor),
					...conditions
				))
			.orderBy(polling ? asc(email.emailId) : desc(email.emailId))
			.limit(20));

		applyMailPreviews(list);
		return polling ? pollPage(list, cursor, through) : list;
	},

	async restoreByUserId(c, userId) {
		await orm(c).update(email).set({ isDel: isDel.NORMAL }).where(eq(email.userId, userId)).run();
	},

	async completeReceive(c, status, emailId) {
		return await orm(c).update(email).set({
			isDel: isDel.NORMAL,
			status: status
		}).where(eq(email.emailId, emailId)).returning().get();
	},

	async completeReceiveAll(c) {
		await ensureMailIndexes(c);
		await c.env.db.prepare(`UPDATE email as e SET status = ${emailConst.status.RECEIVE} WHERE status = ${emailConst.status.SAVING} AND EXISTS (SELECT 1 FROM account WHERE account_id = e.account_id)`).run();
		await c.env.db.prepare(`UPDATE email as e SET status = ${emailConst.status.NOONE} WHERE status = ${emailConst.status.SAVING} AND NOT EXISTS (SELECT 1 FROM account WHERE account_id = e.account_id)`).run();
	},

	// 定时清理超过保留天数的邮件，autoCleanDays 为 0 表示不清理
	async autoClean(c) {
		const { autoCleanDays, autoCleanExclude } = await settingService.query(c);
		const { attachmentCleanDays } = await attachmentPolicyService.get(c);
		const policy = await readCleanupPolicy(c, autoCleanDays, attachmentCleanDays);
		if (policy.mode === 'off') return;

		const excludeEmails = String(autoCleanExclude || '')
			.split(/[,，\s]+/)
			.map(item => item.trim().toLowerCase())
			.filter(Boolean);

		let excludeUserIds = [];

		if (excludeEmails.length) {
			const rows = await orm(c).select({ userId: user.userId, email: user.email }).from(user).all();
			excludeUserIds = rows
				.filter(row => excludeEmails.includes((row.email || '').toLowerCase()))
				.map(row => row.userId);
		}

		const cutoffFor = days => dayjs().subtract(days, 'day').format('YYYY-MM-DD HH:mm:ss');
		if (policy.mode === 'rules') {
			if (policy.fileDays && policy.fileDays === policy.imageDays) {
				await attService.purgeOlderThan(c, cutoffFor(policy.fileDays), excludeUserIds);
			} else {
				if (policy.fileDays) await attService.purgeOlderThan(c, cutoffFor(policy.fileDays), excludeUserIds, 'files');
				if (policy.imageDays) await attService.purgeOlderThan(c, cutoffFor(policy.imageDays), excludeUserIds, 'images');
			}
		}

		const days = policy.mode === 'all' ? policy.days : policy.mailDays;
		if (!days || days <= 0) return;
		const cutoff = cutoffFor(days);

		// D1 单次语句有绑定参数上限，分批删除
		const batchSize = 90;
		let cleaned = 0;

		while (true) {
			const conditions = [lt(email.createTime, cutoff)];

			if (excludeUserIds.length) {
				conditions.push(sql`${email.userId} NOT IN (SELECT value FROM json_each(${JSON.stringify(excludeUserIds)}))`);
			}

			const rows = await orm(c).select({ emailId: email.emailId }).from(email)
				.where(and(...conditions))
				.limit(batchSize)
				.all();

			if (!rows.length) {
				break;
			}

			await this.physicsDelete(c, { emailIds: rows.map(row => row.emailId).join(',') });
			cleaned += rows.length;

			if (rows.length < batchSize) {
				break;
			}
		}

		if (cleaned) {
			console.log(`自动清理邮件完成，共 ${cleaned} 封，保留 ${days} 天`);
		}
	},

	async batchDelete(c, params) {
		const { sendName, sendEmail, toEmail, subject, startTime, endTime, type } = params;
		const conditions = [];
		// D1 limits LIKE patterns; even a valid address can exceed the limit.
		// Treat '%' and '_' literally in every deletion mode.
		for (const [column, value] of [[email.name, sendName], [email.subject, subject], [email.sendEmail, sendEmail], [email.toEmail, toEmail]]) {
			if (!value) continue;
			if (String(value).length > 512) throw new BizError(t('paramsError'));
			if (type === 'left' || type === 'include') {
				const position = sql`instr(lower(${column}), lower(${value}))`;
				conditions.push(type === 'left' ? sql`${position} = 1` : sql`${position} > 0`);
			} else {
				conditions.push(sql`${column} COLLATE NOCASE = ${value}`);
			}
		}

		if (startTime && endTime) {
			conditions.push(gte(email.createTime,`${startTime}`))
			conditions.push(lte(email.createTime,`${endTime}`))
		}

		if (conditions.length === 0) {
			return;
		}

		// Walk down from the first match so newly arrived mail is never included.
		const batchSize = 1000;
		let before;
		while (true) {
			const rows = await orm(c).select({emailId: email.emailId}).from(email)
				.where(and(...conditions, before === undefined ? undefined : lt(email.emailId, before)))
				.orderBy(desc(email.emailId)).limit(batchSize).all();
			if (!rows.length) break;
			const ids = rows.map(row => row.emailId);
			await attService.removeByEmailIds(c, ids);
			const targets = sql`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;
			await orm(c).delete(star).where(sql`${star.emailId} IN ${targets}`).run();
			await orm(c).delete(email).where(sql`${email.emailId} IN ${targets}`).run();
			if (rows.length < batchSize) break;
			before = ids[ids.length - 1];
		}
	},

	async physicsDeleteByAccountId(c, accountId) {
		await attService.removeByAccountId(c, accountId);
		await orm(c).delete(email).where(eq(email.accountId, accountId)).run();
	},

	async read(c, params, userId) {
		const emailIds = params?.emailIds;
		if (!Array.isArray(emailIds) || emailIds.length === 0) {
			return;
		}
		const ids = [...new Set(emailIds.map(verifyUtils.positiveId).filter(Boolean))];
		if (ids.length === 0) {
			return;
		}
		await orm(c).update(email).set({ unread: emailConst.unread.READ }).where(and(
			eq(email.userId, userId),
			eq(email.unread, emailConst.unread.UNREAD),
			inList(email.emailId, ids)
		)).run();
	}
};

export default emailService;
