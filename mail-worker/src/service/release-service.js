const CACHE_KEY = 'github:xi-mail:latest-release';
const FRESH_MS = 30 * 60 * 1000;
const RETAIN_SECONDS = 7 * 24 * 60 * 60;
const TAG = /^v\d{1,6}\.\d{1,6}\.\d{1,6}$/;

async function fetchTag(api) {
	const url = api
		? 'https://api.github.com/repos/PastKing/xi-mail/releases/latest'
		: 'https://github.com/PastKing/xi-mail/releases/latest';
	const response = await fetch(url, {
		redirect: 'manual',
		headers: {
			'User-Agent': 'Xi-Mail-Release-Check',
			Accept: api ? 'application/vnd.github+json' : 'text/html',
		},
		signal: AbortSignal.timeout(3000),
	});
	if (api) {
		if (!response.ok) return null;
		const release = await response.json();
		if (release.draft !== false || release.prerelease !== false) return null;
		return typeof release.tag_name === 'string' && TAG.test(release.tag_name) ? release.tag_name : null;
	}
	const location = response.headers.get('Location');
	if (!location || response.status < 300 || response.status >= 400) return null;
	const target = new URL(location, url);
	if (target.origin !== 'https://github.com') return null;
	const tag = /^\/PastKing\/xi-mail\/releases\/tag\/([^/]+)$/.exec(target.pathname)?.[1];
	return TAG.test(tag) ? tag : null;
}

export async function latestRelease(kv) {
	let previous;
	try {
		const cached = await kv.get(CACHE_KEY, { type: 'json' });
		if (typeof cached?.tag_name === 'string' && TAG.test(cached.tag_name)) {
			// Older entries had a 30-minute TTL and no timestamp.
			if (cached.checkedAt == null) return { tag_name: cached.tag_name };
			const age = Date.now() - cached.checkedAt;
			if (Number.isSafeInteger(cached.checkedAt) && age >= 0 && age < RETAIN_SECONDS * 1000) {
				previous = { tag_name: cached.tag_name, checkedAt: cached.checkedAt };
				if (age < FRESH_MS) return previous;
			}
		}
	} catch { /* A failed cache read must not prevent checking GitHub. */ }

	const tag = await fetchTag(false).catch(() => null) || await fetchTag(true).catch(() => null);
	if (!tag) return previous ? { ...previous, stale: true } : null;

	const latest = { tag_name: tag, checkedAt: Date.now() };
	try {
		await kv.put(CACHE_KEY, JSON.stringify(latest), { expirationTtl: RETAIN_SECONDS });
	} catch { /* Concurrent refreshes may exceed the KV per-key write limit. */ }
	return latest;
}
