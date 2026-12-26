import BizError from '../error/biz-error';

const TOKEN_KEY = 'integration:smtpdog:tokens';
const ENDPOINT = 'https://api.smtpdog.com/v1/mail/send';
const errors = new Map([
	['invalid_request', 'smtpDogInvalidRequest'],
	['api_key_invalid', 'smtpDogInvalidKey'],
	['domain_unverified', 'smtpDogUnverified'],
	['api_key_domain_forbidden', 'smtpDogForbidden'],
	['content_blocked', 'smtpDogBlocked'],
	['quota_exceeded', 'smtpDogQuota'],
]);

export default {
	async tokens(c) {
		return (await c.env.kv.get(TOKEN_KEY, { type: 'json' })) || {};
	},

	async prepareTokens(c, patch, domains) {
		if (!patch || Array.isArray(patch) || typeof patch !== 'object') {
			throw BizError.translated('smtpDogInvalidConfig', 400);
		}
		const keys = await this.tokens(c);
		for (const [domain, raw] of Object.entries(patch)) {
			if (typeof raw !== 'string' || !/^[a-z0-9.-]+$/.test(domain) || !domain.includes('.')) {
				throw BizError.translated('smtpDogInvalidConfig', 400);
			}
			const key = raw.trim();
			if (key === '******') continue;
			if (raw === '') {
				delete keys[domain];
			} else {
				if (!domains.includes('@' + domain) || !/^[!-~]{1,2048}$/.test(key) || /[\r\n]/.test(raw)) {
					throw BizError.translated('smtpDogInvalidConfig', 400);
				}
				keys[domain] = key;
			}
		}
		return () => c.env.kv.put(TOKEN_KEY, JSON.stringify(keys));
	},

	validate({ to, cc, bcc, attachments, subject, text, html, name }) {
		if (to.length !== 1 || cc.length || bcc.length) throw BizError.translated('smtpDogRecipientLimit', 400);
		if (attachments?.length) throw BizError.translated('smtpDogNoAttachment', 400);
		if (typeof subject !== 'string' || !subject.trim() || /[\r\n]/.test(subject) ||
			![text, html].some(value => typeof value === 'string' && value.trim())) {
			throw BizError.translated('smtpDogMessageRequired', 400);
		}
		if (Array.from(name).length > 100) throw BizError.translated('smtpDogNameLimit', 400);
	},

	async send(token, { from, name, to, subject, text, html }) {
		const body = {
			from: '"' + name.replace(/["\\]/g, '\\$&') + '" <' + from + '>',
			to: to[0],
			subject,
			...(html ? { html } : {}),
			...(text ? { text } : {}),
		};
		// SMTPDog has no send idempotency key. A lost response must never trigger a retry.
		let response, result;
		try {
			response = await fetch(ENDPOINT, {
				method: 'POST',
				redirect: 'manual',
				signal: AbortSignal.timeout(15000),
				headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
				body: JSON.stringify(body),
			});
			result = await response.json();
		} catch {
			throw BizError.translated('smtpDogUnknown', 502);
		}
		if (response.status === 202 && result?.status === 'queued' &&
			typeof result.message_id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(result.message_id)) {
			return result.message_id;
		}
		if (response.status >= 400 && response.status < 500) {
			throw BizError.translated(errors.get(result?.code) || 'smtpDogInvalidRequest', 400);
		}
		throw BizError.translated('smtpDogUnknown', 502);
	},
};
