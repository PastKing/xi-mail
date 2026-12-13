import app from '../hono/hono';
import result from '../model/result';
import publicService from '../service/public-service';
import { readJsonBody } from '../lib/json-body';

const LATEST_RELEASE_KEY = 'github:xi-mail:latest-release';
const RELEASE_CACHE_SECONDS = 30 * 60;

app.get('/public/latestRelease', async c => {
	c.header('Cache-Control', 'public, max-age=300');
	try {
		const cached = await c.env.kv.get(LATEST_RELEASE_KEY, { type: 'json' });
		if (cached?.tag_name && /^v\d+\.\d+\.\d+$/.test(cached.tag_name)) return c.json(result.ok(cached));
		const response = await fetch('https://github.com/PastKing/xi-mail/releases/latest', {
			redirect: 'manual',
			headers: { Accept: 'text/html' },
			signal: AbortSignal.timeout(8000),
		});
		const location = response.headers.get('Location');
		const target = location ? new URL(location, 'https://github.com') : null;
		const match = target && target.origin === 'https://github.com'
			? /^\/PastKing\/xi-mail\/releases\/tag\/(v\d+\.\d+\.\d+)$/.exec(target.pathname)
			: null;
		if (!match) throw new Error('Latest release redirect unavailable');
		const latest = { tag_name: match[1] };
		await c.env.kv.put(LATEST_RELEASE_KEY, JSON.stringify(latest), { expirationTtl: RELEASE_CACHE_SECONDS });
		return c.json(result.ok(latest));
	} catch {
		c.header('Cache-Control', 'no-store');
		return c.json(result.fail('Release check unavailable', 503), 503);
	}
});

app.post('/public/genToken', async (c) => {
	c.header('Cache-Control', 'no-store');
	const data = await publicService.genToken(c, await readJsonBody(c));
	return c.json(result.ok(data));
});

app.post('/public/emailList', async (c) => {
	const list = await publicService.emailList(c, await c.req.json());
	return c.json(result.ok(list));
});

app.post('/public/addUser', async (c) => {
	await publicService.addUser(c, await c.req.json());
	return c.json(result.ok());
});
