import BizError from '../error/biz-error';

const fail = (key = 'mailFolderInvalid', status = 400) => {
	throw BizError.translated(key, status);
};
const id = value => {
	if (!Number.isSafeInteger(value) || value <= 0) fail();
	return value;
};
const schema = [
	`CREATE TABLE IF NOT EXISTS account_folder (
		folder_id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
		name TEXT NOT NULL COLLATE NOCASE, position INTEGER NOT NULL,
		UNIQUE(user_id,name))`,
	`CREATE TABLE IF NOT EXISTS account_folder_member (
		user_id INTEGER NOT NULL, account_id INTEGER NOT NULL, folder_id INTEGER NOT NULL,
		position INTEGER NOT NULL, PRIMARY KEY(user_id,account_id))`,
	'CREATE INDEX IF NOT EXISTS idx_folder_members ON account_folder_member(user_id,folder_id,position,account_id)',
	`CREATE TRIGGER IF NOT EXISTS account_folder_detach AFTER UPDATE OF user_id,is_del ON account
		WHEN OLD.user_id <> NEW.user_id OR NEW.is_del <> 0 BEGIN
		DELETE FROM account_folder_member WHERE account_id=OLD.account_id AND user_id=OLD.user_id;
		END`,
	`CREATE TRIGGER IF NOT EXISTS account_folder_delete AFTER DELETE ON account BEGIN
		DELETE FROM account_folder_member WHERE account_id=OLD.account_id AND user_id=OLD.user_id;
		END`,
];

// Existing installations initialize on the first folder request. Normal reads do no schema writes.
async function withSchema(db, work) {
	try { return await work(); }
	catch (error) {
		if (!/no such table: (?:main\.)?account_folder\b|no such table: (?:main\.)?account_folder_member\b/i.test(error.message)) throw error;
		await db.batch(schema.map(sql => db.prepare(sql)));
		return work();
	}
}

export async function listFolders(db, userId) {
	return withSchema(db, async () => (await db.prepare(
		'SELECT folder_id AS folderId,name FROM account_folder WHERE user_id=? ORDER BY position,folder_id'
	).bind(userId).all()).results);
}

// The batch picker needs neither sending permissions nor full mailbox records.
export async function folderCandidates(db, userId, params) {
	const folderId = Number(params.folderId), cursor = Number(params.after ?? 0);
	if (!Number.isSafeInteger(folderId) || folderId < -1 || !Number.isSafeInteger(cursor) || cursor < 0) fail();
	const filter = folderId < 0 ? '' : folderId === 0 ? 'AND m.account_id IS NULL' : 'AND m.folder_id=?';
	const join = folderId < 0 ? '' : 'LEFT JOIN account_folder_member m ON m.user_id=a.user_id AND m.account_id=a.account_id';
	const args = folderId > 0 ? [userId,cursor,folderId] : [userId,cursor];
	return withSchema(db, async () => {
		const rows = (await db.prepare(`SELECT a.account_id AS accountId,a.email,a.name FROM account a ${join}
			WHERE a.user_id=? AND a.is_del=0 AND a.account_id>? ${filter}
			ORDER BY a.account_id LIMIT 501`).bind(...args).all()).results;
		const more = rows.length > 500;
		if (more) rows.pop();
		return {rows, next:more ? rows.at(-1).accountId : null};
	});
}

export async function updateFolders(db, userId, data) {
	if (!data || typeof data !== 'object') fail();
	return withSchema(db, async () => {
		const {action, folderId} = data;
		const statement = (sql, ...args) => db.prepare(sql).bind(...args);
		let result;
		if (action === 'create' || action === 'rename') {
			const name = typeof data.name === 'string' ? data.name.trim() : '';
			if (!name || name.length > 48 || /[\u0000-\u001f]/u.test(name)) fail();
			if (action === 'create') {
				const created = await statement(`INSERT OR IGNORE INTO account_folder(user_id,name,position)
					SELECT ?,?,coalesce(max(position),0)+1 FROM account_folder WHERE user_id=? HAVING count(*)<100
					RETURNING folder_id AS folderId`, userId,name,userId).first();
				if (!created) fail('mailFolderNameConflict',409);
				return created;
			} else {
				result = await statement('UPDATE OR IGNORE account_folder SET name=? WHERE user_id=? AND folder_id=?', name,userId,id(folderId)).run();
			}
			if (!result.meta.changes) fail('mailFolderNameConflict',409);
		} else if (action === 'delete') {
			const args = [userId,id(folderId)];
			await db.batch([
				statement('DELETE FROM account_folder_member WHERE user_id=? AND folder_id=?',...args),
				statement('DELETE FROM account_folder WHERE user_id=? AND folder_id=?',...args),
			]);
		} else if (action === 'order') {
			const ids = data.folderIds;
			if (!Array.isArray(ids) || !ids.length || ids.length>100 || new Set(ids.map(id)).size!==ids.length) fail();
			const json = JSON.stringify(ids);
			result = await statement(`UPDATE account_folder SET position=(SELECT key FROM json_each(?) WHERE value=folder_id)
				WHERE user_id=? AND (SELECT count(*) FROM account_folder WHERE user_id=?)=?
				AND (SELECT count(*) FROM account_folder WHERE user_id=? AND folder_id IN (SELECT value FROM json_each(?)))=?`,
				json,userId,userId,ids.length,userId,json,ids.length).run();
			if (!result.meta.changes) fail('mailFolderChanged',409);
		} else if (action === 'move' || action === 'moveMany') {
			const ids = action === 'move' ? [data.accountId] : data.accountIds;
			if (!Array.isArray(ids) || !ids.length || ids.length > 5000 || new Set(ids.map(id)).size !== ids.length) fail();
			// One bounded JSON parameter, including when more than 100 mailboxes are selected.
			const owned = `WITH selected AS MATERIALIZED (
				SELECT a.user_id,a.account_id,j.key AS ordinal FROM json_each(?) j
				JOIN account a ON a.account_id=j.value WHERE a.user_id=? AND a.is_del=0)`;
			const args = [JSON.stringify(ids), userId, ids.length];
			if (folderId === 0) {
				const [check] = await db.batch([
					statement(`${owned} SELECT count(*) AS n FROM selected`,args[0],userId),
					statement(`${owned} DELETE FROM account_folder_member WHERE (SELECT count(*) FROM selected)=?
						AND user_id=? AND account_id IN (SELECT account_id FROM selected)`, ...args,userId),
				]);
				if (check.results[0].n !== ids.length) fail('mailFolderChanged',404);
			} else {
				result = await statement(`${owned}, destination AS MATERIALIZED (
					SELECT f.folder_id, (SELECT coalesce(max(position),0) FROM account_folder_member
						WHERE user_id=f.user_id AND folder_id=f.folder_id) AS base
					FROM account_folder f WHERE (SELECT count(*) FROM selected)=? AND f.user_id=? AND f.folder_id=?)
					INSERT INTO account_folder_member(user_id,account_id,folder_id,position)
					SELECT s.user_id,s.account_id,d.folder_id,d.base+s.ordinal+1 FROM selected s CROSS JOIN destination d WHERE true
					ON CONFLICT(user_id,account_id) DO UPDATE SET folder_id=excluded.folder_id,
					position=CASE WHEN excluded.folder_id=account_folder_member.folder_id THEN account_folder_member.position ELSE excluded.position END`,
					...args,userId,id(folderId)).run();
				if (!result.meta.changes) fail('mailFolderChanged',404);
			}
		} else if (action === 'shift') {
			const up = data.direction === 'up';
			if (!up && data.direction !== 'down') fail();
			await statement(`WITH current AS MATERIALIZED (
				SELECT account_id,position FROM account_folder_member WHERE user_id=? AND folder_id=? AND account_id=?),
				neighbor AS MATERIALIZED (SELECT m.account_id,m.position FROM account_folder_member m,current c
				JOIN account a ON a.account_id=m.account_id AND a.user_id=m.user_id AND a.is_del=0
				WHERE m.user_id=? AND m.folder_id=? AND m.position ${up ? '<' : '>'} c.position
				ORDER BY m.position ${up ? 'DESC' : 'ASC'} LIMIT 1)
				UPDATE account_folder_member SET position=CASE WHEN account_id=(SELECT account_id FROM current)
				THEN (SELECT position FROM neighbor) ELSE (SELECT position FROM current) END
				WHERE user_id=? AND folder_id=? AND EXISTS(SELECT 1 FROM neighbor)
				AND account_id IN (SELECT account_id FROM current UNION ALL SELECT account_id FROM neighbor)`,
				userId,id(folderId),id(data.accountId),userId,folderId,userId,folderId).run();
		} else fail();
	});
}

export async function folderAccounts(db,userId,params) {
	const folderId = Number(params.folderId);
	if (!Number.isSafeInteger(folderId) || folderId<0) fail();
	const size = Math.min(100,Math.max(1,Math.floor(Number(params.size)||100)));
	const keyword = String(params.keyword || '').trim();
	const search = keyword ? 'AND (instr(lower(a.email),lower(?))>0 OR instr(lower(a.name),lower(?))>0)' : '';
	const cursor = Number(params.accountId)||0;
	const position = Number(params.folderPosition)||0;
	const sort = params.lastSort == null ? 9999999999 : Number(params.lastSort);
	const columns = `a.account_id AS accountId,a.user_id AS userId,a.email,a.name,a.sort,a.status,
		a.all_receive AS allReceive,a.is_del AS isDel,a.create_time AS createTime,a.latest_email_time AS latestEmailTime`;
	const sql = folderId ? `SELECT ${columns},m.position AS folderPosition FROM account_folder_member m
		JOIN account a ON a.account_id=m.account_id AND a.user_id=m.user_id
		WHERE m.user_id=? AND a.is_del=0 AND m.folder_id=? AND (m.position,a.account_id)>(?,?)
		${search} ORDER BY m.position,a.account_id LIMIT ?` :
		`SELECT ${columns} FROM account a WHERE a.user_id=? AND a.is_del=0 AND NOT EXISTS
		(SELECT 1 FROM account_folder_member m WHERE m.user_id=a.user_id AND m.account_id=a.account_id)
		AND (a.sort<? OR (a.sort=? AND a.account_id>?)) ${search} ORDER BY a.sort DESC,a.account_id LIMIT ?`;
	const args = folderId ? [userId,folderId,position,cursor] : [userId,sort,sort,cursor];
	if (keyword) args.push(keyword, keyword);
	args.push(size);
	return withSchema(db, async () => (await db.prepare(sql).bind(...args).all()).results);
}
