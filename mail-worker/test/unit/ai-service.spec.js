import { describe, expect, it, vi } from 'vitest';
import aiService from '../../src/service/ai-service';
import { settingConst } from '../../src/const/entity-const';
import { AI_CODE_MODELS, DEFAULT_AI_MODEL, resolveAiModel } from '../../src/const/ai-models';

describe('Workers AI 验证码模型', () => {
	it('兼容已下线的旧配置', () => {
		const old = '@cf/meta/llama-3.1-8b-instruct-fast';
		expect(new Set(AI_CODE_MODELS.map(m => m.id)).size).toBe(AI_CODE_MODELS.length);
		expect(resolveAiModel(old)).toBe(DEFAULT_AI_MODEL);
		expect(resolveAiModel('@cf/qwen/qwen3-30b-a3b-fp8')).toBe(DEFAULT_AI_MODEL);
		expect(resolveAiModel('unknown', '@cf/openai/gpt-oss-20b')).toBe('@cf/openai/gpt-oss-20b');
	});

	it.each(['@cf/zai-org/glm-5.3', '@cf/deepseek-ai/deepseek-v4.1-flash-1214'])('旧配置和环境变量都不能调用付费专属模型 %s', async id => {
		expect(AI_CODE_MODELS.some(m => m.id === id)).toBe(false);
		expect(resolveAiModel('', id)).toBe(DEFAULT_AI_MODEL);
		const run = vi.fn().mockResolvedValue({ response: '{"code":"004321"}' });
		const code = await aiService.extractCodeByAi({ env: { ai: { run }, ai_model: id } }, 'Code: 004321', id);
		expect(code).toBe('004321');
		expect(run).toHaveBeenCalledOnce();
		expect(run.mock.calls[0][0]).toBe(DEFAULT_AI_MODEL);
	});

	it.each(AI_CODE_MODELS)('按模型声明限制生成长度并只调用一次 $name', async ({ id, mode }) => {
		const run = vi.fn().mockResolvedValue({ choices: [{ message: { content: '{"code":"004321"}' } }] });
		const code = await aiService.extractCode({ env: { ai: { run } } }, { text: '認証番号は 004321 です。' }, { aiModel: id });
		expect(code).toBe('004321');
		expect(run).toHaveBeenCalledOnce();
		const [model, input] = run.mock.calls[0];
		expect(model).toBe(id);
		expect(input.messages.map(m => m.role)).toEqual(['system', 'user']);
		expect(input.max_tokens ?? input.max_completion_tokens).toBe(mode === 'reasoning' ? 512 : 64);
		if (mode === 'direct') expect(input.chat_template_kwargs.enable_thinking).toBe(false);
	});

	it('只取最终输出，忽略推理过程和未完成的响应', () => {
		const text = '{"code":"004321"}';
		const reasoning = '{"code":"999999"}';
		const message = { role: 'assistant', type: 'message', content: [{type:'output_text', text}] };
		expect(aiService.parseAiCode({result:{choices:[{message:{content:text,reasoning_content:reasoning}}]}})).toBe('004321');
		expect(aiService.parseAiCode({output:[{type:'reasoning',text:reasoning},message]})).toBe('004321');
		expect(aiService.parseAiCode({result:{code:'004321'}})).toBe('004321');
		expect(aiService.parseAiCode({response:'<think>'+reasoning+'</think>'+text})).toBe('004321');
		expect(aiService.parseAiCode({response:'<think>'+reasoning})).toBe('');
		expect(aiService.parseAiCode({output:[{type:'reasoning',text:reasoning}]})).toBe('');
		expect(aiService.parseAiCode({status:'incomplete',output:[message]})).toBe('');
		expect(aiService.parseAiCode({choices:[{finish_reason:'length',message:{content:text}}]})).toBe('');
	});
});

const idMeText = `Welcome!

Thanks for creating an ID.me Wallet!
ID.me simplifies how you verify and share your identity online, while helping keep your information safe.

You can confirm your email address by clicking the link below.
https://track.pstmrk.it/3ts/api.id.me%2Fen%2Fconfirmations%2Fd49aab9a02e508226d1454c3a0052260%2Fcomplete%3Fcode%3D446329/weg/UNnHAQ/AQ/7bfa3555-4411-4ba4-b39c-3ede86d15b7c/2/3s5FV8LnSg

Can't see the link in this email?
Copy the code below and enter it in your browser to complete the confirmation.
446329

You're receiving this email because you signed up for an ID.me Wallet on 09/05/2026 at ChatGPT.
`;

const zedText = `To complete your sign-up, we need to verify your student status. Click the button below to get verified:

Get Verified [https://dashboard.zed.dev/education/verify?token=bbeb5e77-2dee-4ac2-9655-481c475208fe]

If the link isn't working, you can also verify manually by entering this code on the verification page:

bbeb5e77-2dee-4ac2-9655-481c475208fe

Questions? Reach us at education@zed.dev [education@zed.dev].
—The Zed Team
`;

const chatgptHtml = `<html><head><title>Your temporary ChatGPT verification code</title>
<style type="text/css">#bodyTable { width: 560px; }</style></head>
<body><center><table><tr><td>
<p style="font-size: 16px;">Enter this temporary verification code to continue:</p>
<p style="font-size: 24px;">
<!--[if mso]><span><![endif]-->
870633
<!--[if mso]></span><![endif]-->
</p>
<p>Or continue with the secure button below:</p>
<p><a href="https://auth.openai.com/magic-link#token=i07y8O9ptCt_jvXFSZrty5uX_zbZPufz4Tf0HAGGoAs">Continue with secure link</a></p>
<p>Please ignore this email if this wasn't you trying to create a ChatGPT account.</p>
</td></tr></table></center></body></html>`;

const gandiText = `Hello,

Your provider, Amazon Registrar, Inc., has sent us a request to delete the domain name: XIXIXI.AI.
As an accredited registrar we need the explicit approval of the owner of the domain name to verify a deletion request.

To proceed with the deletion of the domain name XIXIXI.AI without delay, please verify your approval by clicking on the following link:
https://domainnameverification.net/domain_delete/?fqdn=XIXIXI.AI&authcode=5135414666b96cef09ed125618b42e0b

If, however, you do not want to delete the domain name XIXIXI.AI, please contact Amazon Registrar, Inc. support immediately or, if necessary, write to us at the following address: abuse@support.gandi.net.

Gandi.net
Domain name registration partner for Amazon Route 53
`;

function regexCode(email) {
	const source = aiService.buildSource(email);
	return aiService.extractCodeByRegex(source);
}

describe('正则兜底', () => {
	it('识别 Gravatar 标题中的纯字母验证码', async () => {
		const email = { subject: 'XLYVNV is your Gravatar code', from: { address: 'donotreply@gravatar.com' } };
		expect(regexCode(email)).toBe('XLYVNV');
		expect(await aiService.extractCode({ env: {} }, email)).toBe('XLYVNV');
		const run = vi.fn().mockResolvedValue({ response: '{"code":"XLYVNV"}' });
		expect(await aiService.extractCode({ env: { ai: { run } } }, email)).toBe('XLYVNV');
		expect(run).toHaveBeenCalledOnce();
	});

	it('明确的验证码标签支持纯字母短码', () => {
		for (const text of ['Verification code: XLYVNV', '验证码：XLYVNV', 'Your login code:\nXLYVNV']) {
			expect(regexCode({ text })).toBe('XLYVNV');
		}
	});

	it('德语邮件无中英文关键词也交由 AI 识别', async () => {
		const email = {
			subject: 'Ihr Verifizierungstoken',
			text: 'Ihr Verifizierungstoken lautet: 739184',
			from: { address: 'support@checkdomain.de' }
		};
		const run = vi.fn().mockResolvedValue({ response: '{"code":"739184"}' });
		expect(await aiService.extractCode({ env: { ai: { run } } }, email)).toBe('739184');
		expect(run).toHaveBeenCalledOnce();
		expect(regexCode(email)).toBe('');
		expect(await aiService.extractCode({ env: {} }, email)).toBe('');
	});

	it('AI 识别其他语言的纯字母验证码，不再用中英文标签否决', async () => {
		for (const text of ['認証番号は XLYVNV です。', 'Votre identifiant temporaire : XLYVNV', 'رمز التحقق الخاص بك: XLYVNV']) {
			const run = vi.fn().mockResolvedValue({ response: '{"code":"XLYVNV"}' });
			expect(await aiService.extractCode({ env: { ai: { run } } }, { text })).toBe('XLYVNV');
			expect(run).toHaveBeenCalledOnce();
		}
	});

	it('无验证码的普通邮件也可由 AI 判定为空', async () => {
		const run = vi.fn().mockResolvedValue({ response: '{"code":""}' });
		expect(await aiService.extractCode({ env: { ai: { run } } }, { subject: '每周新闻', text: '本周活动安排' })).toBe('');
		expect(run).toHaveBeenCalledOnce();
	});

	it('关闭识别、名单不匹配和空邮件不调用 AI', async () => {
		const run = vi.fn();
		const c = { env: { ai: { run } } };
		const email = { text: '認証番号は 739184 です。', from: { address: 'support@example.com' } };
		expect(await aiService.extractCode(c, email, { aiCode: settingConst.aiCode.CLOSE })).toBe('');
		expect(await aiService.extractCode(c, email, { aiCodeFilter: 'other.example' })).toBe('');
		expect(await aiService.extractCode(c, {})).toBe('');
		expect(run).not.toHaveBeenCalled();
	});

	it('AI 异常时回退中英文规则', async () => {
		const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const run = vi.fn().mockRejectedValue(new Error('unavailable'));
			expect(await aiService.extractCode({ env: { ai: { run } } }, { text: 'Your verification code is: 739184' })).toBe('739184');
			expect(await aiService.extractCode({ env: { ai: { run } } }, { text: '验证码为：739184' })).toBe('739184');
		} finally { errorLog.mockRestore(); }
	});

	it('AI 不得返回原文没有的码、被截断的长码或链接令牌', async () => {
		for (const text of ['認証番号は ABCDEF です。', '認証番号は XLYVNVABCDEFGHIJKLMNOP です。', 'https://example.com/?token=XLYVNV', '認証番号は XLYVNV-abcd です。']) {
			const run = vi.fn().mockResolvedValue({ response: '{"code":"XLYVNV"}' });
			expect(await aiService.extractCode({ env: { ai: { run } } }, { text })).toBe('');
		}
	});

	it('不把普通单词、链接令牌或长码的片段识别为字母验证码', () => {
		for (const text of ['THIS is your verification code', 'Verification code: PLEASE continue', 'Your verification code\nGRAVATAR', 'Your code: https://example.com/?code=XLYVNV', 'XLYVNV-abcdef is your Gravatar code', 'XLYVNVABCDEFGHIJKLMNOP is your Gravatar code']) {
			expect(regexCode({ text })).toBe('');
		}
		expect(aiService.parseAiCode({ response: '{"code":"VERIFIED"}' })).toBe('');
	});

	it('取出 ID.me 正文里独立成行的验证码', () => {
		expect(regexCode({ subject: 'Welcome to ID.me', text: idMeText })).toBe('446329');
	});

	it('取出 ChatGPT HTML 正文里的验证码', () => {
		expect(regexCode({ subject: 'Your temporary ChatGPT verification code', html: chatgptHtml })).toBe('870633');
	});

	it('不把 Zed 的 UUID 截成短码', () => {
		expect(regexCode({ subject: 'Verify your student status', text: zedText })).toBe('');
	});

	it('不把链接里的 authcode 当验证码', () => {
		expect(regexCode({ subject: 'Deletion of the domain name XIXIXI.AI', text: gandiText })).toBe('');
	});
});

describe('模型结果校验', () => {

	const source = aiService.buildSource({ subject: 'Your temporary ChatGPT verification code', html: chatgptHtml });

	it('接受原文中独立出现的完整验证码', () => {
		expect(aiService.appearsAsToken('870633', source)).toBe(true);
	});

	it('拒绝被截断的验证码', () => {
		expect(aiService.appearsAsToken('8706', source)).toBe(false);
	});

	it('拒绝 UUID 的前 8 位', () => {
		const zedSource = aiService.buildSource({ subject: 'Verify your student status', text: zedText });
		expect(aiService.appearsAsToken('bbeb5e77', zedSource)).toBe(false);
	});

	it('拒绝链接里 authcode 的前 8 位', () => {
		const gandiSource = aiService.buildSource({ subject: 'Deletion of the domain name XIXIXI.AI', text: gandiText });
		expect(aiService.appearsAsToken('51354146', gandiSource)).toBe(false);
	});

	it('拒绝超长或不含数字的模型输出', () => {
		expect(aiService.normalizeCode('bbeb5e77-2dee-4ac2-9655-481c475208fe')).toBe('');
		expect(aiService.normalizeCode('verified')).toBe('');
		expect(aiService.normalizeCode('870633')).toBe('870633');
	});

	it('解析模型返回的 JSON', () => {
		expect(aiService.parseAiCode({ response: '{"code":"870633"}' })).toBe('870633');
		expect(aiService.parseAiCode({ response: '{"code":""}' })).toBe('');
		expect(aiService.parseAiCode({ response: 'sure, here you go' })).toBe('');
	});
});
