import KvConst from '../const/kv-const';
import {readBoard, legacyBoard, publishedBoard, saveBoard} from './notice-service';
import setting from '../entity/setting';
import orm from '../entity/orm';
import {verifyRecordType} from '../const/entity-const';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import {t} from '../i18n/i18n'
import verifyRecordService from './verify-record-service';
import { AI_CODE_MODELS, DEFAULT_AI_MODEL, resolveAiModel } from '../const/ai-models';
import subWorkerService from './sub-worker-service';
import { normalizeLoginTemplate } from '../const/login-templates';
import {isObjectKey} from '../utils/object-key-policy';
import {safeObjectMetadata} from '../utils/object-policy';
import { normalizeColorTheme } from '../const/color-themes';
import oauthConfigService from './oauth-config-service';
import { OAUTH_PROVIDERS } from '../const/oauth-providers';
import webhookConfig from './resend-webhook-config-service';
import sendflareService from './sendflare-service';
import smtpDogService from './smtpdog-service';
import translationService from './translation-service';
import { feishuSettings, saveFeishuSettings } from './feishu-service';
import {readLoadingStyle, saveLoadingStyle} from './loading-style';
import attachmentPolicyService from './attachment-policy-service';
import {readCleanupPolicy,saveCleanupPolicy} from './cleanup-policy';
import {ensureStorageColumns,normalizeStoragePrefix,normalizeR2Domain,validateS3Config,objectProxyBase} from './storage-config-service';

export function isLoginBackgroundKey(key) {
	return typeof key === 'string' && key.startsWith(constant.BACKGROUND_PREFIX) && isObjectKey(key);
}

function isBackgroundUrl(value) {
	if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false;
	try {
		const url = new URL(value);
		return !!url.hostname && !url.username && !url.password;
	} catch {
		return false;
	}
}

const SEND_PROVIDERS = ['resend', 'queensmtp', 'sendflare', 'smtpdog', 'cloudflare'];

function generateToken(len = 32) {
	const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	const arr = new Uint8Array(len);
	crypto.getRandomValues(arr);
	return Array.from(arr, b => chars[b % chars.length]).join('');
}

const settingService = {

	async ensureSendColumns(c) {
		for (const column of ['queen_tokens', 'send_providers']) {
			try {
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN ${column} TEXT NOT NULL DEFAULT '{}';`).run();
			} catch (e) {}
		}
	},

	async refresh(c) {
		let settingRow;
		try {
			settingRow = await orm(c).select().from(setting).get();
		} catch (e) {
			// 新增的发件服务字段还没迁移时先补列再读
			await this.ensureSendColumns(c);
			await ensureStorageColumns(c);
			settingRow = await orm(c).select().from(setting).get();
		}
		settingRow.resendTokens = JSON.parse(settingRow.resendTokens);
		settingRow.queenTokens = JSON.parse(settingRow.queenTokens || '{}');
		settingRow.sendProviders = JSON.parse(settingRow.sendProviders || '{}');
		settingRow.subWorkerDomains = await subWorkerService.domains(c, true);
		settingRow.loginTemplate = normalizeLoginTemplate(settingRow.loginTemplate);
		c.set('setting', settingRow);
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(settingRow));
	},

	async query(c) {

		if (c.get?.('setting')) {
			return c.get('setting')
		}

		const settingRow = await c.env.kv.get(KvConst.SETTING, { type: 'json' });

		if (!settingRow) {
			throw new BizError('数据库未初始化 Database not initialized.');
		}

		// 一次性将验证码识别改为默认开启（v4.2 曾默认关闭）
		if (settingRow.aiCode === 1 && !await c.env.kv.get('v4_3_ai_code_default')) {
			try {
				settingRow.aiCode = 0;
				await orm(c).update(setting).set({ aiCode: 0 }).run();
				await c.env.kv.put('v4_3_ai_code_default', '1');
				await this.refresh(c);
			} catch (e) {}
		}

		if (settingRow.aiModel === undefined || settingRow.aiModel === null) {
			try {
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN ai_model TEXT NOT NULL DEFAULT '${DEFAULT_AI_MODEL}';`).run();
				await this.refresh(c);
			} catch (e) {}
			settingRow.aiModel = resolveAiModel('', c.env.ai_model);
		}

		if (!settingRow.queenTokens || !settingRow.sendProviders) {
			try {
				await this.ensureSendColumns(c);
				const raw = await c.env.kv.get(KvConst.SETTING, { type: 'json' });
				raw.queenTokens = raw.queenTokens || {};
				raw.sendProviders = raw.sendProviders || {};
				await c.env.kv.put(KvConst.SETTING, JSON.stringify(raw));
			} catch (e) {}
			settingRow.queenTokens = settingRow.queenTokens || {};
			settingRow.sendProviders = settingRow.sendProviders || {};
		}

		// Parse managed domains (web-configured), fall back to env domain
		let managedDomains = [];
		if (settingRow.managedDomains) {
			try { managedDomains = JSON.parse(settingRow.managedDomains); } catch (e) { managedDomains = []; }
		}
		settingRow.managedDomains = managedDomains;

		let domainList;
		if (managedDomains.length > 0) {
			domainList = managedDomains.filter(d => d.enabled !== false).map(d => '@' + d.domain);
		} else {
			let envDomain = c.env.domain;
			if (typeof envDomain === 'string') {
				try { envDomain = JSON.parse(envDomain); } catch (error) { envDomain = []; }
			}
			domainList = envDomain ? envDomain.map(item => '@' + item) : [];
		}

		// 子 Worker 的域名追加在后面，由子 Worker 收信、主站同步展示
		if (!Array.isArray(settingRow.subWorkerDomains)) {
			try {
				settingRow.subWorkerDomains = await subWorkerService.domains(c);
				const raw = await c.env.kv.get(KvConst.SETTING, { type: 'json' });
				raw.subWorkerDomains = settingRow.subWorkerDomains;
				await c.env.kv.put(KvConst.SETTING, JSON.stringify(raw));
			} catch (e) {
				settingRow.subWorkerDomains = [];
			}
		}
		for (const domain of settingRow.subWorkerDomains) {
			if (!domainList.includes('@' + domain)) {
				domainList.push('@' + domain);
			}
		}
		settingRow.domainList = domainList;

		settingRow.sendflareTokens = await sendflareService.tokens(c);
		settingRow.translation = await translationService.publicConfig(c);
		const subtitle = await c.env.kv.get(KvConst.WEBSITE_SUBTITLE);
		settingRow.subtitle = typeof subtitle === 'string' ? subtitle : '';
		const oauthConfigs = await Promise.all(OAUTH_PROVIDERS.map(provider => oauthConfigService.get(c, provider.id)));
		settingRow.hasResendWebhookSecret = (await webhookConfig.get(c)).length > 0;
		OAUTH_PROVIDERS.forEach((provider, index) => {
			const config = oauthConfigs[index], id = provider.id;
			settingRow[id + 'ClientId'] = config.clientId;
			settingRow[id + 'CallbackUrl'] = config.callbackUrl;
			settingRow[id + 'Switch'] = config.enabled && config.ready;
			settingRow[id + 'HasSecret'] = !!config.clientSecret;
			settingRow[id + 'MinTrustLevel'] = config.minTrustLevel ?? 0;
		});

		delete settingRow.emailPrefixFilter;
		settingRow.emailKeywordBlacklist = (settingRow.emailKeywordBlacklist || '').split(",").filter(Boolean);
		settingRow.senderDomainBlacklist = (settingRow.senderDomainBlacklist || '').split(",").filter(Boolean);
		settingRow.senderDomainWhitelist = (settingRow.senderDomainWhitelist || '').split(",").filter(Boolean);
		settingRow.senderFilterMode = settingRow.senderFilterMode || 0;
		if (typeof settingRow.domainMapping === 'string') {
			settingRow.domainMapping = JSON.parse(settingRow.domainMapping || '{}');
		}

		settingRow.loginTemplate = normalizeLoginTemplate(settingRow.loginTemplate);
		c.set?.('setting', settingRow);
		return settingRow;
	},

	async telegramCodeEnabled(c) {
		return await c.env.kv.get(KvConst.TELEGRAM_VERIFICATION_CODE) !== '0';
	},

	async loginVerificationPolicy(c) {
		const saved = await c.env.kv.get(KvConst.LOGIN_VERIFICATION);
		const defaults = {loginVerify: saved === '1' ? 0 : 1, loginVerifyCount: 3};
		if (!saved || saved === '1' || saved === '0') return defaults;
		const {loginVerify, loginVerifyCount} = JSON.parse(saved);
		return {loginVerify, loginVerifyCount};
	},

	async sending(c) {
		const [settings, smtpDogTokens] = await Promise.all([this.query(c), smtpDogService.tokens(c)]);
		return { ...settings, smtpDogTokens };
	},

	async get(c, showSiteKey = false) {

		const [settings, recordList, tgMsgCode, loginPolicy, feishuConfig, loadingStyle, attachmentPolicy, attachmentUsage, board] = await Promise.all([
			this.sending(c),
			verifyRecordService.selectListByIP(c),
			this.telegramCodeEnabled(c),
			this.loginVerificationPolicy(c),
			feishuSettings(c),
			readLoadingStyle(c.env),
			attachmentPolicyService.get(c),
			attachmentPolicyService.usage(c),
			readBoard(c)
		]);
		const { tgBotToken, ...settingRow } = settings;
		settingRow.noticeBoard = board || legacyBoard(settings);
		settingRow.hasTgBotToken = Boolean(tgBotToken);
		delete settingRow.regKeyHintEn;


		if (!showSiteKey) {
			settingRow.siteKey = settingRow.siteKey ? `${settingRow.siteKey.slice(0, 6)}******` : null;
		}

		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		Object.keys(settingRow.queenTokens).forEach(key => {
			settingRow.queenTokens[key] = `${settingRow.queenTokens[key].slice(0, 12)}******`;
		});
		settingRow.sendflareTokens = Object.fromEntries(Object.keys(settingRow.sendflareTokens || {}).map(domain => [domain, '******']));
		settingRow.smtpDogTokens = Object.fromEntries(Object.keys(settingRow.smtpDogTokens).map(domain => [domain, '******']));
		settingRow.cloudflareEmailAvailable = typeof c.env.EMAIL?.send === 'function';

		settingRow.s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		settingRow.s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		settingRow.hasR2 = !!c.env.r2
		settingRow.hasAi = !!c.env.ai
		settingRow.aiModel = resolveAiModel(settingRow.aiModel, c.env.ai_model)
		settingRow.aiModels = AI_CODE_MODELS.map(({ id, name, tag }) => ({ id, name, tag }))

		let regVerifyOpen = false
		let addVerifyOpen = false

		recordList.forEach(row => {
			if (row.type === verifyRecordType.REG) {
				regVerifyOpen = row.count >= settingRow.regVerifyCount
			}
			if (row.type === verifyRecordType.ADD) {
				addVerifyOpen = row.count >= settingRow.addVerifyCount
			}
		})

		settingRow.regVerifyOpen = regVerifyOpen
		settingRow.addVerifyOpen = addVerifyOpen

		settingRow.storageType = await r2Service.storageType(c);
		settingRow.objectProxyBase=objectProxyBase(c,settingRow);
		if(!settingRow.attachmentStorage||settingRow.attachmentStorage==='auto')settingRow.attachmentStorage=settingRow.storageType;

		const cleanupPolicy = await readCleanupPolicy(c, settingRow.autoCleanDays, attachmentPolicy.attachmentCleanDays);
		return {...settingRow, tgMsgCode, feishuConfig, loadingStyle, cleanupPolicy, attachmentPolicy: {...attachmentPolicy, ...attachmentUsage}, ...loginPolicy, loginVerification: loginPolicy.loginVerify === 0};
	},

	async set(c, params) {
		if (Object.hasOwn(params,'noticeBoard')) {
			if (Object.keys(params).length !== 1) throw BizError.translated('noticeInvalid',400);
			return saveBoard(c,params.noticeBoard,await this.query(c));
		}
		if (Object.hasOwn(params, 'cleanupPolicy')) {
			if (Object.keys(params).length !== 1) throw BizError.translated('cleanupPolicyInvalid', 400);
			return saveCleanupPolicy(c, params.cleanupPolicy);
		}
		if (Object.hasOwn(params, 'attachmentPolicy')) {
			if (Object.keys(params).length !== 1) throw BizError.translated('attachmentPolicySaveSeparate', 400);
			await attachmentPolicyService.save(c, params.attachmentPolicy);
			return;
		}
		if (Object.hasOwn(params, 'loadingStyle')) {
			if (Object.keys(params).length !== 1) throw BizError.translated('loadingStyleSaveSeparate', 400);
			return saveLoadingStyle(c.env, params.loadingStyle);
		}
		if (Object.hasOwn(params, 'feishuConfig')) {
			// Save the credentials independently from ordinary site settings.
			if (Object.keys(params).length !== 1) throw new BizError('请单独保存飞书机器人配置', 400);
			return saveFeishuSettings(c, params.feishuConfig);
		}
		if (Object.hasOwn(params, 'loginVerification')) {
			if (typeof params.loginVerification !== 'boolean') throw new BizError(t('loginVerificationInvalid'), 400);
			params.loginVerify ??= params.loginVerification ? 0 : 1;
			delete params.loginVerification;
		}
		const loginPatch = {};
		for (const field of ['loginVerify', 'loginVerifyCount']) {
			if (Object.hasOwn(params, field)) {
				loginPatch[field] = params[field];
				delete params[field];
			}
		}
		const hasLoginPatch = Object.keys(loginPatch).length > 0;
		let loginPolicy;
		const settingData = await this.query(c);
		delete params.hasTgBotToken;
		if (Object.hasOwn(params, 'tgBotToken')) {
			if (typeof params.tgBotToken !== 'string') throw new BizError('Telegram 机器人 Token 格式无效', 400);
			params.tgBotToken = params.tgBotToken.trim();
			if (!params.tgBotToken) delete params.tgBotToken;
		}
		if (hasLoginPatch || Object.hasOwn(params, 'siteKey') || Object.hasOwn(params, 'secretKey')) {
			loginPolicy = {...await this.loginVerificationPolicy(c), ...loginPatch};
			const {loginVerify, loginVerifyCount} = loginPolicy;
			if (![0, 1, 2].includes(loginVerify) || !Number.isInteger(loginVerifyCount) || loginVerifyCount < 1 || loginVerifyCount > 7) {
				throw new BizError(t('loginVerificationInvalid'), 400);
			}
			const candidate = {...settingData, ...params};
			if (loginVerify !== 1 && ![candidate.siteKey, candidate.secretKey].every(key => typeof key === 'string' && key.trim())) {
				throw new BizError(t('loginVerificationKeysRequired'), 400);
			}
		}
		const hasTgMsgCode = Object.hasOwn(params, 'tgMsgCode');
		const tgMsgCode = params.tgMsgCode;
		if (hasTgMsgCode && typeof tgMsgCode !== 'boolean') {
			throw new BizError(t('telegramCodeSettingInvalid'), 400);
		}
		delete params.tgMsgCode;
		const hasSubtitle = Object.hasOwn(params, 'subtitle');
		let subtitle;
		if (hasSubtitle) {
			if (typeof params.subtitle !== 'string' || params.subtitle.length > 100 || /[\x00-\x1f\x7f]/.test(params.subtitle))
				throw new BizError('Invalid website subtitle', 400);
			subtitle = params.subtitle.trim();
			delete params.subtitle;
		}
		await webhookConfig.save(c, params);
		delete params.resendWebhookSecret;
		delete params.hasResendWebhookSecret;
		for (const provider of OAUTH_PROVIDERS) await oauthConfigService.save(c, params, provider.id);
		if (Object.hasOwn(params, 'loginTemplate')) params.loginTemplate = normalizeLoginTemplate(params.loginTemplate);
		if (Object.hasOwn(params, 'r2Domain')) params.r2Domain = normalizeR2Domain(params.r2Domain);
		delete params.hasAi
		delete params.hasR2
		delete params.aiModels
		delete params.domainList
		for (const provider of OAUTH_PROVIDERS) {
			for (const suffix of ['Switch', 'ClientId', 'CallbackUrl', 'ClientSecret', 'HasSecret', 'MinTrustLevel']) delete params[provider.id + suffix];
		}
		delete params.regVerifyOpen
		delete params.addVerifyOpen
		delete params.storageType
		delete params.objectProxyBase

		if (Object.hasOwn(params, 'aiModel')) {
			params.aiModel = resolveAiModel(params.aiModel);
		}

		if(Object.keys(params).some(key=>['s3Prefix','attachmentStorage','bucket','endpoint','region','s3AccessKey','s3SecretKey','forcePathStyle'].includes(key))){
			await ensureStorageColumns(c);
			if(Object.hasOwn(params,'s3Prefix'))params.s3Prefix=normalizeStoragePrefix(params.s3Prefix);
			if(Object.hasOwn(params,'attachmentStorage')&&!['auto','R2','S3','KV'].includes(params.attachmentStorage))throw new BizError('请选择有效的附件存储',400);
			const candidate={...settingData,...params};
			if(candidate.attachmentStorage==='R2'&&!c.env.r2)throw new BizError('当前未绑定 R2 存储',400);
			if(candidate.attachmentStorage==='S3'||(params.bucket&&params.endpoint))validateS3Config(candidate);
		}
		const sendflareInput = params.sendflareTokens;
		delete params.sendflareTokens;
		const saveSmtpDog = params.smtpDogTokens === undefined ? null
			: await smtpDogService.prepareTokens(c, params.smtpDogTokens, settingData.domainList);
		delete params.smtpDogTokens;
		delete params.translation;
		delete params.regKeyHintEn;
		let resendTokens = { ...settingData.resendTokens, ...params.resendTokens };
		Object.keys(resendTokens).forEach(domain => {
			if (!resendTokens[domain]) delete resendTokens[domain];
		});

		const queenInput = Object.fromEntries(Object.entries(params.queenTokens || {})
			.filter(([, value]) => !String(value || '').endsWith('******')));
		let queenTokens = { ...settingData.queenTokens, ...queenInput };
		Object.keys(queenTokens).forEach(domain => {
			if (!queenTokens[domain]) delete queenTokens[domain];
		});

		// 每个域名独立选择发件服务，空值表示自动。
		let sendProviders = { ...settingData.sendProviders, ...params.sendProviders };
		Object.keys(sendProviders).forEach(domain => {
			if (!SEND_PROVIDERS.includes(sendProviders[domain])) delete sendProviders[domain];
		});
		if (Object.values(params.sendProviders || {}).includes('cloudflare') && typeof c.env.EMAIL?.send !== 'function') {
			throw new BizError(t('cloudflareEmailNotConfigured'), 400);
		}

		delete params.emailPrefixFilter;

		if (Array.isArray(params.emailKeywordBlacklist)) {
			params.emailKeywordBlacklist = params.emailKeywordBlacklist + '';
		}

		if (Array.isArray(params.senderDomainBlacklist)) {
			params.senderDomainBlacklist = params.senderDomainBlacklist + '';
		}

		if (Array.isArray(params.senderDomainWhitelist)) {
			params.senderDomainWhitelist = params.senderDomainWhitelist + '';
		}

		if (params.domainMapping && typeof params.domainMapping === 'object') {
			params.domainMapping = JSON.stringify(params.domainMapping);
		}

		if (Array.isArray(params.managedDomains)) {
			params.managedDomains = JSON.stringify(params.managedDomains);
		}

		params.resendTokens = JSON.stringify(resendTokens);
		params.queenTokens = JSON.stringify(queenTokens);
		params.sendProviders = JSON.stringify(sendProviders);
		await orm(c).update(setting).set({ ...params }).returning().get();
		if (hasSubtitle) await c.env.kv.put(KvConst.WEBSITE_SUBTITLE, subtitle);
		if (hasTgMsgCode) await c.env.kv.put(KvConst.TELEGRAM_VERIFICATION_CODE, tgMsgCode ? '1' : '0');
		if (hasLoginPatch) await c.env.kv.put(KvConst.LOGIN_VERIFICATION, JSON.stringify(loginPolicy));
		if (sendflareInput !== undefined) await sendflareService.saveTokens(c, sendflareInput);
		if (saveSmtpDog) await saveSmtpDog();
		await this.refresh(c);
	},

	async deleteBackground(c) {
		const {background} = await this.query(c);
		if (!background) return;
		await orm(c).update(setting).set({background: ''}).run();
		await this.refresh(c);
		if (isLoginBackgroundKey(background)) await r2Service.delete(c, background);
	},

	async setBackground(c, params) {
		let background = params?.background;
		const maxBytes = 10 * 1024 * 1024;
		if (typeof background !== 'string') throw new BizError('Invalid background image', 400);
		if (background && !isBackgroundUrl(background)) {
			const match = background.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/);
			if (!match || match[2].length % 4 !== 0) throw new BizError('Only JPEG, PNG, WebP and GIF images are supported', 400);
			const bytes = match[2].length * 3 / 4 - (match[2].match(/=*$/)?.[0].length || 0);
			if (bytes > maxBytes) throw new BizError('Background image must not exceed 10 MB', 400);
		}

		const {background: previousBackground} = await this.query(c);
		if (background && !isBackgroundUrl(background)) {
			const file = fileUtils.base64ToFile(background);
			const arrayBuffer = await file.arrayBuffer();
			if (safeObjectMetadata(arrayBuffer, 'background', {contentType: file.type}).contentType !== file.type) {
				throw new BizError('Invalid background image content', 400);
			}
			background = constant.BACKGROUND_PREFIX + await fileUtils.getBuffHash(arrayBuffer, c.env.jwt_secret) + fileUtils.getExtFileName(file.name);
			await r2Service.putObj(c, background, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${file.name}"`
			});
		}

		// Persist the new reference before removing the old object. Failed uploads leave the old background intact.
		await orm(c).update(setting).set({background}).run();
		await this.refresh(c);
		if (isLoginBackgroundKey(previousBackground) && previousBackground !== background) {
			await r2Service.delete(c, previousBackground);
		}
		return background;
	},

	async getGlobalToken(c) {
		const token   = await c.env.kv.get(KvConst.GLOBAL_TOKEN) || '';
		const enabled = (await c.env.kv.get(KvConst.GLOBAL_TOKEN_ENABLED)) === '1';
		return { token, enabled };
	},

	async setGlobalTokenEnabled(c, enabled) {
		await c.env.kv.put(KvConst.GLOBAL_TOKEN_ENABLED, enabled ? '1' : '0');
	},

	async generateGlobalToken(c) {
		const token = generateToken(32);
		await c.env.kv.put(KvConst.GLOBAL_TOKEN, token);
		return token;
	},

	// Anonymous clients receive only fields needed to render login and registration.
	async websiteConfig(c) {
		const [settingRow, {loginVerify}, loadingStyle] = await Promise.all([this.query(c), this.loginVerificationPolicy(c), readLoadingStyle(c.env)]);
		return {...this.loginConfig(settingRow), loadingStyle, loginVerify, loginVerification: loginVerify === 0};
	},

	loginConfig(settingRow) {

		return {
			register: settingRow.register,
			title: settingRow.title,
			subtitle: settingRow.subtitle || '',
			translation: { languages: settingRow.translation?.languages || [{ id: 'zh', serviceId: 'zh-Hans' }] },
			registerVerify: settingRow.registerVerify,
			siteKey: settingRow.siteKey,
			domainList: settingRow.loginDomain === 1 ? [] : settingRow.domainList,
			regKey: settingRow.regKey,
			regVerifyOpen: settingRow.regVerifyOpen,
			loginDomain: settingRow.loginDomain,
			...Object.fromEntries(OAUTH_PROVIDERS.map(provider => [provider.id + 'Switch', settingRow[provider.id + 'Switch']])),
			minEmailPrefix: settingRow.minEmailPrefix,
			regKeyHint: settingRow.regKeyHint || '',
			regKeyLink: settingRow.regKeyLink || '',
			colorTheme: normalizeColorTheme(settingRow.colorTheme),
			loginTemplate: normalizeLoginTemplate(settingRow.loginTemplate),
			background: normalizeLoginTemplate(settingRow.loginTemplate) === 'custom' && (isLoginBackgroundKey(settingRow.background) || isBackgroundUrl(settingRow.background)) ? settingRow.background : '',
		};
	},

	// Session-authenticated client configuration. Keep public login copy and
	// ordinary mailbox UI settings separate from the anonymous bootstrap.
	async clientConfig(c) {
		const [row, loadingStyle, board] = await Promise.all([this.query(c), readLoadingStyle(c.env),readBoard(c)]);
		return {
			...this.loginConfig(row),
			loadingStyle,
			manyEmail: row.manyEmail,
			addEmail: row.addEmail,
			autoRefresh: row.autoRefresh,
			addEmailVerify: row.addEmailVerify,
			addVerifyOpen: row.addVerifyOpen,
			send: row.send,
			objectProxyBase: row.objectProxyBase,
			noticeBoard: publishedBoard(board || legacyBoard(row)),
			noticeTitle: !board && row.notice === 0 ? row.noticeTitle : '',
			noticeContent: !board && row.notice === 0 ? row.noticeContent : '',
			noticeType: row.noticeType,
			noticeDuration: row.noticeDuration,
			noticePosition: row.noticePosition,
			noticeWidth: row.noticeWidth,
			noticeOffset: row.noticeOffset,
			notice: board ? 1 : row.notice,
			randomPrefixLength: row.randomPrefixLength,
			translation: row.translation,
			layoutMode: row.layoutMode || 'default',
			newEmailNotify: row.newEmailNotify ?? 0,
		};
	},

	getValidDomains(setting) {
		return (setting.domainList || []).map(d => d.replace(/^@/, ''));
	},

	isDomainValid(setting, domain) {
		const validDomains = this.getValidDomains(setting);
		if (validDomains.length === 0) return true;
		return validDomains.includes(domain);
	}
};

export default settingService;
