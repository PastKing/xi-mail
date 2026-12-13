import KvConst from '../const/kv-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

export const DEFAULT_ATTACHMENT_POLICY = Object.freeze({
	maxAttachmentFileMb: 10,
	maxAttachmentEmailMb: 20,
	storageWarningGb: 8,
	storageLimitGb: 0,
	attachmentCleanDays: 0,
});

const LIMITS = Object.freeze({
	maxAttachmentFileMb: [1, 50],
	maxAttachmentEmailMb: [1, 100],
	storageWarningGb: [0, 10000],
	storageLimitGb: [0, 10000],
	attachmentCleanDays: [0, 3650],
});

const formatPolicy = value => {
	const policy = { ...DEFAULT_ATTACHMENT_POLICY };
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		for (const key of Object.keys(policy)) {
			if (Number.isInteger(value[key])) policy[key] = value[key];
		}
	}
	return policy;
};

function actualSize(item) {
	const content = item?.content ?? item?.buff;
	if (typeof content === 'string') {
		const base64 = content;
		if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1 ||
			(base64.endsWith('=') && base64.length % 4 !== 0)) return null;
		const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
		return Math.max(0, Math.floor(base64.length * 3 / 4) - padding);
	}
	if (content instanceof ArrayBuffer) return content.byteLength;
	if (ArrayBuffer.isView(content)) return content.byteLength;
	return null;
}

const attachmentPolicy = {
	async get(c) {
		const value = await c.env.kv.get(KvConst.ATTACHMENT_POLICY, { type: 'json' });
		return formatPolicy(value);
	},

	async save(c, patch) {
		if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Object.keys(patch).length) {
			throw BizError.translated('attachmentPolicyInvalid', 400);
		}
		const unknown = Object.keys(patch).filter(key => !Object.hasOwn(LIMITS, key));
		if (unknown.length) throw BizError.translated('attachmentPolicyFieldInvalid', 400);
		const candidate = { ...await this.get(c), ...patch };
		for (const [key, value] of Object.entries(candidate)) {
			const [min, max] = LIMITS[key];
			if (!Number.isInteger(value) || value < min || value > max) {
				throw BizError.translated('attachmentPolicyRangeInvalid', 400);
			}
		}
		if (candidate.maxAttachmentEmailMb < candidate.maxAttachmentFileMb) {
			throw BizError.translated('attachmentEmailLimitBelowFileLimit', 400);
		}
		if (candidate.storageWarningGb && candidate.storageLimitGb && candidate.storageWarningGb > candidate.storageLimitGb) {
			throw BizError.translated('attachmentWarningAboveLimit', 400);
		}
		await c.env.kv.put(KvConst.ATTACHMENT_POLICY, JSON.stringify(candidate));
		return candidate;
	},

	async usage(c) {
		const row = await c.env.db.prepare(`SELECT COUNT(*) AS fileCount, COALESCE(SUM(fileSize),0) AS bytes
			FROM (SELECT key, MAX(COALESCE(size,0)) AS fileSize FROM attachments WHERE COALESCE(CAST(status AS TEXT),'0')='0' GROUP BY key)`).first();
		return { attachmentFileCount: Number(row?.fileCount || 0), attachmentStorageBytes: Number(row?.bytes || 0) };
	},

	async assertAllowed(c, entries) {
		if (!entries?.length) return;
		const files = (entries || []).map(item => ({ name: String(item?.filename || t('attachmentFallbackName')), size: actualSize(item) }));
		if (files.some(item => item.size === null)) throw BizError.translated('attachmentPayloadInvalid', 400);
		const policy = await this.get(c);
		const perFile = policy.maxAttachmentFileMb * 1024 * 1024;
		const totalLimit = policy.maxAttachmentEmailMb * 1024 * 1024;
		const oversized = files.find(item => item.size > perFile);
		if (oversized) throw BizError.translated('attachmentSingleLimitExceeded', 400, { name: oversized.name, limit: policy.maxAttachmentFileMb });
		const incomingBytes = files.reduce((sum, item) => sum + item.size, 0);
		if (incomingBytes > totalLimit) throw BizError.translated('attachmentEmailLimitExceeded', 400, { limit: policy.maxAttachmentEmailMb });
		if (policy.storageLimitGb > 0) {
			const current = await this.usage(c);
			const cap = policy.storageLimitGb * 1024 * 1024 * 1024;
			if (current.attachmentStorageBytes + incomingBytes > cap) {
				throw BizError.translated('attachmentStorageLimitReached', 507);
			}
		}
		return { ...policy, incomingBytes };
	},
};

export default attachmentPolicy;
