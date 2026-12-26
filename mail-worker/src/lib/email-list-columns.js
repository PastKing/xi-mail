import { getTableColumns, sql } from 'drizzle-orm';
import email from '../entity/email';
import { attConst } from '../const/entity-const';
import { Parser } from 'htmlparser2';

export const EMAIL_LIST_TEXT_LEN = 300;
export const EMAIL_LIST_HTML_LEN = 32 * 1024;

const hidden = new Set(['style', 'script', 'title', 'template', 'noscript', 'iframe', 'svg']);
const breaks = new Set(['address', 'article', 'br', 'div', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
	'header', 'hr', 'li', 'p', 'pre', 'section', 'table', 'td', 'th', 'tr', 'blockquote']);

function collapse(text) {
	return text.replace(/[\u200B-\u200F\uFEFF\u034F\u00AD]/g, '').replace(/\s+/g, ' ');
}

// Only collect visible text. Don't construct a document for each row on every refresh.
function htmlPreview(html) {
	if (!html) return '';
	let result = '', depth = 0, space = false;
	const parser = new Parser({
		onopentagname(name) {
			if (hidden.has(name)) depth++;
			else if (!depth && breaks.has(name)) space = true;
		},
		onclosetag(name) {
			if (hidden.has(name)) depth--;
			else if (!depth && breaks.has(name)) space = true;
		},
		ontext(value) {
			if (depth) return;
			const text = collapse(value);
			const fragment = text.trim();
			if (fragment) {
				if (result && (space || text.startsWith(' '))) result += ' ';
				result += fragment;
				space = false;
				if (result.length >= EMAIL_LIST_TEXT_LEN) parser.pause();
			}
			if (text.endsWith(' ')) space = true;
		},
	});
	const end = Math.min(html.length, EMAIL_LIST_HTML_LEN);
	for (let start = 0; start < end && result.length < EMAIL_LIST_TEXT_LEN; start += 1024) {
		parser.write(html.slice(start, Math.min(start + 1024, end)));
	}
	if (result.length < EMAIL_LIST_TEXT_LEN) parser.end();
	return result;
}

export function applyMailPreviews(list) {
	for (const item of list) {
		const text = collapse(item.text || '').trim() || htmlPreview(item.content);
		item.text = text.slice(0, EMAIL_LIST_TEXT_LEN).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
		item.content = null;
	}
}

/** 完整查询：全部字段 */
export const emailListColumns = getTableColumns(email);

const textPrefix = sql`substr(coalesce(${email.text}, ''), 1, ${EMAIL_LIST_TEXT_LEN})`;

// Keep the outer reference qualified even when the ORM renders a single-table query.
// A scalar aggregate preserves one row per mail, including when it has no attachments.
const listAttachments = sql`(
	SELECT json_group_array(json_object(
		'attId', a.att_id, 'emailId', a.email_id, 'accountId', a.account_id, 'userId', a.user_id,
		'key', a.key, 'filename', a.filename, 'mimeType', a.mime_type, 'size', a.size,
		'status', a.status, 'type', a.type, 'disposition', a.disposition, 'related', a.related,
		'contentId', a.content_id, 'encoding', a.encoding, 'createTime', a.create_time
	))
	FROM attachments AS a
	WHERE a.email_id = "email"."email_id" AND a.type = ${attConst.type.ATT} AND a.status = '0'
)`.mapWith(JSON.parse).as('attList');

/** 摘要查询只取有限的正文片段，优先使用纯文本。 */
export const emailBriefColumns = {
	emailId: email.emailId,
	attList: listAttachments,
	sendEmail: email.sendEmail,
	name: email.name,
	accountId: email.accountId,
	userId: email.userId,
	subject: email.subject,
	code: email.code,
	recipient: email.recipient,
	toEmail: email.toEmail,
	toName: email.toName,
	type: email.type,
	status: email.status,
	message: email.message,
	unread: email.unread,
	createTime: email.createTime,
	isDel: email.isDel,
	content: sql`CASE WHEN trim(${textPrefix}, char(32,9,10,13,160,8203,65279)) = '' THEN substr(${email.content}, 1, ${EMAIL_LIST_HTML_LEN}) END`.as('content'),
	text: textPrefix.as('text'),
};
