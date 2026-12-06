import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import verifyUtils from '../utils/verify-utils';

const providerNames = { resend: 'Resend', sendflare: 'SendFlare' };

export function normalizeSendRecipients({ receiveEmail, cc, bcc }) {
	const seen = new Set();
	const groups = [receiveEmail, cc, bcc].map(group => {
		if (group == null) return [];
		if (!Array.isArray(group) || group.length > 100) throw new BizError(t('invalidRecipient'), 400);

		const normalized = [];
		for (const address of group) {
			if (typeof address !== 'string' || address.length > 320) throw new BizError(t('invalidRecipient'), 400);
			const trimmed = address.trim();
			if (!verifyUtils.isEmail(trimmed)) throw new BizError(t('invalidRecipient'), 400);
			const key = trimmed.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			normalized.push(trimmed);
		}
		return normalized;
	});

	if (!seen.size) throw new BizError(t('emptyRecipientMsg'), 400);
	if (seen.size > 100) throw new BizError(t('invalidRecipient'), 400);
	return groups;
}

export function requireProviderPrimaryRecipient(provider, to) {
	const name = providerNames[provider?.type];
	if (name && !to.length) throw new BizError(t('providerPrimaryRecipientRequired', { name }), 400);
}

export function validateSeparateSendProvider(provider, copyRecipients, isInternal) {
	if (!copyRecipients.some(address => !isInternal(address))) return;
	if (provider?.type === 'queensmtp') throw new BizError(t('queenNoCcBcc'), 400);
	const name = providerNames[provider?.type];
	if (name) throw new BizError(t('providerSeparateCopyUnsupported', { name }), 400);
}
