import { getTableColumns, inArray, sql } from 'drizzle-orm';

const MAX_BINDINGS = 100;

// Leave room for ownership checks, filters and update values in the same statement.
export function inList(column, values) {
	if (values.length <= MAX_BINDINGS / 2) return inArray(column, values);
	return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`;
}

// A row binds at most one value per column. Keep all chunks in one D1 transaction.
export async function insertRows(db, table, rows) {
	if (!rows.length) return;
	const size = Math.max(1, Math.floor(MAX_BINDINGS / Object.keys(getTableColumns(table)).length));
	if (rows.length <= size) return db.insert(table).values(rows).run();
	const statements = [];
	for (let start = 0; start < rows.length; start += size) {
		statements.push(db.insert(table).values(rows.slice(start, start + size)));
	}
	await db.batch(statements);
}
