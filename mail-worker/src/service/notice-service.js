import BizError from '../error/biz-error';
import KvConst from '../const/kv-const';

const types = ['default', 'ongoing', 'success', 'warning', 'error'];
const invalid = () => { throw BizError.translated('noticeInvalid', 400); };
const clean = (value, limit) => {
	if (typeof value !== 'string' || value.length > limit) invalid();
	return value.trim();
};

// Legacy announcements remain available without writing anything during the upgrade.
export function legacyBoard(row) {
	const content = row.noticeContent || '';
	const title = row.noticeTitle || '';
	return {
		revision: 0, mode: 'updates', width: Math.min(1200, Math.max(300, Number(row.noticeWidth) || 500)),
		notice: {enabled: row.notice === 0 && !!(content || title), title, content, updatedAt: 0},
		items: [],
	};
}

// Old timeline entries displayed both fields as literal text. Keep them literal
// when folding them into a single Markdown source, including on old-client saves.
function timelineContent(item) {
	if (!Object.hasOwn(item,'title')) return clean(item.content, 16384);
	const text = [clean(item.title,160),clean(item.content,8000)].filter(Boolean).join('\n');
	return text.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g, '\\$&');
}

export async function readBoard(c) {
	const board = await c.env.kv.get(KvConst.NOTICE_BOARD, {type:'json'});
	if (!board) return null;
	delete board.notice.type;
	for (const item of board.items) {
		if (!Object.hasOwn(item,'title')) continue;
		item.content = timelineContent(item);
		delete item.title;
	}
	return board;
}

export function publishedBoard(board) {
	return {...board, notice:board.notice.enabled ? board.notice : null};
}

export async function saveBoard(c, input, settings) {
	const previous = await readBoard(c) || legacyBoard(settings);
	if (!input || !['updates', 'always', 'never'].includes(input.mode) ||
		!Number.isInteger(input.width) || input.width < 300 || input.width > 1200 ||
		typeof input.notice?.enabled !== 'boolean' || !Array.isArray(input.items)) invalid();
	if (input.revision !== previous.revision) throw BizError.translated('noticeChanged',409);
	if (input.items.length > 100) throw BizError.translated('noticeTooLarge',400);
	const now = Math.max(Date.now(), previous.revision + 1);
	const enabled = input.notice.enabled;
	const title = clean(input.notice.title,160);
	const content = clean(input.notice.content,65536);
	if (enabled && !title && !content) invalid();
	const prior = previous.notice;
	const changed = prior.title !== title || prior.content !== content || (enabled && !prior.enabled);
	const notice = {enabled,title,content,updatedAt:changed ? now : prior.updatedAt};
	const known = new Map(previous.items.map(item => [item.id,item]));
	const items = input.items.map(value => {
		if (!types.includes(value?.type)) invalid();
		const old = known.get(value.id);
		if (value.id != null && !old) invalid();
		if (old) known.delete(old.id);
		const content = timelineContent(value);
		if (!content) invalid();
		const updatedAt = old && old.content === content && old.type === value.type ? old.updatedAt : now;
		return {content,type:value.type,updatedAt,id:old?.id || crypto.randomUUID(),createdAt:old?.createdAt || now};
	}).sort((a,b)=>b.updatedAt-a.updatedAt);
	const board = {revision:now, mode:input.mode, width:input.width, notice, items};
	const json = JSON.stringify(board);
	if (new TextEncoder().encode(json).length > 256*1024) throw BizError.translated('noticeTooLarge',400);
	await c.env.kv.put(KvConst.NOTICE_BOARD,json);
}
