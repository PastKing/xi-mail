// D1 or ORM errors may contain SQL, bound values and message contents.
// Log only a known category and compiled source coordinates.
export function d1Diagnostic(error) {
	const messages = [];
	const frames = [];
	for (let current = error; current && messages.length < 4; current = current.cause) {
		messages.push(String(current.message || ''));
		frames.push(...(current.stack?.match(/(?:cloudflare-internal:d1-api|index\.js):\d+:\d+/g) || []));
	}
	const text = messages.join(' ');
	if (!/D1_ERROR|D1_EXEC_ERROR|SQLITE_/.test(text) && !frames.some(frame => frame.startsWith('cloudflare-internal:d1-api'))) return null;
	const category = [
		[/exceeded D1's free tier daily row write limit/i, 'daily-write-limit'],
		[/exceeded D1's free tier daily row read limit/i, 'daily-read-limit'],
		[/too many SQL variables|too many bound parameters/i, 'parameter-limit'],
		[/overloaded|SQLITE_BUSY|database is locked/i, 'busy'],
		[/timeout|timed out/i, 'timeout'],
		[/network connection lost|reset because/i, 'connection'],
		[/no such (table|column)/i, 'schema'],
		[/constraint failed|SQLITE_CONSTRAINT/i, 'constraint'],
		[/SQLITE_FULL|database or disk is full/i, 'full'],
	].find(([pattern]) => pattern.test(text))?.[1] || 'other';
	return { message: 'D1 ' + category, frames: frames.slice(0, 10) };
}
