import { afterEach, describe, expect, it, vi } from 'vitest';
import emailService from '../../src/service/email-service';
import queenSmtpService from '../../src/service/queen-smtp-service';
import smtpDogService from '../../src/service/smtpdog-service';

const setting = (resendTokens = {}, queenTokens = {}, sendProviders = {}) => ({ resendTokens, queenTokens, sendProviders });

describe('resolveSendProvider', () => {
	it('保留原有自动优先级，指定 SMTPDog 时只使用该域名的密钥', () => {
		const config = { ...setting({ 'a.com': 're' }), smtpDogTokens: { 'a.com': 'dog', 'b.com': 'other' } };
		expect(emailService.resolveSendProvider(config, 'a.com', false).type).toBe('resend');
		expect(emailService.resolveSendProvider(config, 'b.com', false)).toEqual({ type: 'smtpdog', token: 'other' });
		config.sendProviders['a.com'] = 'smtpdog';
		expect(emailService.resolveSendProvider(config, 'a.com', false)).toEqual({ type: 'smtpdog', token: 'dog' });
		delete config.smtpDogTokens['a.com'];
		expect(() => emailService.resolveSendProvider(config, 'a.com', false)).toThrow(/SMTPDog/);
	});
	it('只配置 Resend 时保持原行为', () => {
		expect(emailService.resolveSendProvider(setting({ 'a.com': 're_1' }), 'a.com', false)).toEqual({ type: 'resend', token: 're_1' });
	});

	it('只配置 QueenSMTP 时使用 QueenSMTP', () => {
		expect(emailService.resolveSendProvider(setting({}, { 'a.com': 'qs_1' }), 'a.com', false)).toEqual({ type: 'queensmtp', token: 'qs_1' });
	});

	it('两个都配置时默认 Resend，指定后用 QueenSMTP', () => {
		const both = { 'a.com': 're_1' };
		const queen = { 'a.com': 'qs_1' };
		expect(emailService.resolveSendProvider(setting(both, queen), 'a.com', false).type).toBe('resend');
		expect(emailService.resolveSendProvider(setting(both, queen, { 'a.com': 'queensmtp' }), 'a.com', false).type).toBe('queensmtp');
	});

	it('指定的服务没有 Token 时回退到另一个', () => {
		expect(emailService.resolveSendProvider(setting({ 'a.com': 're_1' }, {}, { 'a.com': 'queensmtp' }), 'a.com', false).type).toBe('resend');
	});

	it('有附件时 QueenSMTP 改用 Resend，没有 Resend 则报错', () => {
		const prefer = { 'a.com': 'queensmtp' };
		expect(emailService.resolveSendProvider(setting({ 'a.com': 're_1' }, { 'a.com': 'qs_1' }, prefer), 'a.com', true).type).toBe('resend');
		expect(() => emailService.resolveSendProvider(setting({}, { 'a.com': 'qs_1' }), 'a.com', true)).toThrow();
	});

	it('其他域名的 Token 不会被使用', () => {
		expect(emailService.resolveSendProvider(setting({ 'b.com': 're_1' }, { 'b.com': 'qs_1' }), 'a.com', false)).toBeNull();
	});

	it('Cloudflare Email 只在指定域名且 Worker 有绑定时启用', () => {
		const config = setting({}, {}, { 'a.com': 'cloudflare' });
		expect(emailService.resolveSendProvider(config, 'a.com', false, { send: vi.fn() })).toEqual({ type: 'cloudflare' });
		expect(() => emailService.resolveSendProvider(config, 'a.com', false)).toThrow(/Cloudflare Email/);
		expect(emailService.resolveSendProvider(config, 'b.com', false, { send: vi.fn() })).toBeNull();
	});
});

describe('SMTPDog', () => {
	afterEach(() => vi.unstubAllGlobals());
	const send = () => smtpDogService.send('fixture-dog-key', {
		from: 'me@a.com', name: 'A "quoted" name', to: ['recipient@example.com'], subject: 'Subject', text: 'Body',
	});

	it('仅发送一个地址和非空正文，转义显示名称', async () => {
		const request = vi.fn(async () => Response.json({ status: 'queued', message_id: 'id-1' }, { status: 202 }));
		vi.stubGlobal('fetch', request);
		expect(await send()).toBe('id-1');
		expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
			from: '"A \\"quoted\\" name" <me@a.com>', to: 'recipient@example.com', subject: 'Subject', text: 'Body',
		});
	});

	it.each([
		[401, 'api_key_invalid', 'smtpDogInvalidKey'],
		[403, 'api_key_domain_forbidden', 'smtpDogForbidden'],
		[403, 'domain_unverified', 'smtpDogUnverified'],
		[403, 'content_blocked', 'smtpDogBlocked'],
		[429, 'quota_exceeded', 'smtpDogQuota'],
		[500, 'internal_error', 'smtpDogUnknown'],
	])('不回显原始服务商错误或密钥 %s %s', async (status, code, translationKey) => {
		const request = vi.fn(async () => Response.json({ code, error: 'fixture-dog-key' }, { status }));
		vi.stubGlobal('fetch', request);
		await expect(send()).rejects.toMatchObject({ translationKey, message: expect.not.stringContaining('fixture-dog-key') });
		expect(request).toHaveBeenCalledTimes(1);
	});

	it.each([
		() => Response.redirect('https://other.example', 307),
		() => Response.json({status: 'queued'}, {status: 202}),
		() => Response.json({message_id: 'bad', status: 'failed'}, {status: 202}),
		() => new Response('unavailable', {status: 503}),
		() => { throw new Error('timeout'); },
	])('重定向、超时或回执不明时不自动重发 %#', async reply => {
		const request = vi.fn(reply);
		vi.stubGlobal('fetch', request);
		await expect(send()).rejects.toMatchObject({translationKey: 'smtpDogUnknown', code: 502});
		expect(request).toHaveBeenCalledTimes(1);
		expect(request.mock.calls[0][1].redirect).toBe('manual');
	});
});

describe('queenSmtpService.send', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('多个收件人逐个发送，并带上回复头', async () => {
		const bodies = [];
		vi.stubGlobal('fetch', vi.fn(async (url, init) => {
			bodies.push(JSON.parse(init.body));
			return { json: async () => ({ success: true, data: { id: 'id' + bodies.length } }) };
		}));

		const result = await queenSmtpService.send('qs_1', {
			from: 'me@a.com', fromName: 'Me', to: ['x@b.com', 'y@b.com'],
			subject: 'Hi', html: '<p>hi</p>', text: 'hi', inReplyTo: '<m1@b.com>',
		});

		expect(result).toEqual({ ids: ['id1', 'id2'], failed: [] });
		expect(bodies.map(b => b.to)).toEqual(['x@b.com', 'y@b.com']);
		expect(bodies[0]).toMatchObject({ from: 'me@a.com', fromName: 'Me', isBulk: false, headers: { 'In-Reply-To': '<m1@b.com>' } });
	});

	it('全部失败时抛出 QueenSMTP 的错误信息', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => ({
			json: async () => ({ success: false, error: 'The From domain is not verified', code: 'domain_not_verified' }),
		})));

		await expect(queenSmtpService.send('qs_1', { from: 'me@a.com', to: ['x@b.com'], subject: 'Hi', text: 'hi' }))
			.rejects.toThrow(/domain_not_verified/);
	});

	it('部分失败时返回失败列表', async () => {
		let n = 0;
		vi.stubGlobal('fetch', vi.fn(async () => ({
			json: async () => (++n === 1
				? { success: true, data: { id: 'ok' } }
				: { success: false, error: 'blocked', code: 'recipient_blocked' }),
		})));

		const result = await queenSmtpService.send('qs_1', { from: 'me@a.com', to: ['x@b.com', 'y@b.com'], subject: 'Hi', text: 'hi' });
		expect(result.ids).toEqual(['ok']);
		expect(result.failed[0]).toMatchObject({ to: 'y@b.com', code: 'recipient_blocked' });
	});
});
