import KvConst from '../const/kv-const';
import BizError from '../error/biz-error';

const validDays = value => Number.isInteger(value) && value >= 0 && value <= 3650;

function validated(policy) {
	const { mode, days, mailDays, fileDays, imageDays } = policy || {};
	if (!['off', 'all', 'rules'].includes(mode) || !validDays(days) || days === 0 ||
		![mailDays, fileDays, imageDays].every(validDays) ||
		(mode === 'rules' && !(mailDays || fileDays || imageDays))) {
		throw BizError.translated('cleanupPolicyInvalid', 400);
	}
	return { mode, days, mailDays, fileDays, imageDays };
}

export async function readCleanupPolicy(c, legacyMailDays, legacyAttachmentDays) {
	const stored = await c.env.kv.get(KvConst.CLEANUP_POLICY, {type:'json'});
	if (stored != null) return validated(stored);
	const mailDays = Number(legacyMailDays) || 0;
	const fileDays = Number(legacyAttachmentDays) || 0;
	const mode = fileDays ? 'rules' : mailDays ? 'all' : 'off';
	return validated({ mode, days: mailDays || fileDays || 30, mailDays, fileDays, imageDays: fileDays });
}

export async function saveCleanupPolicy(c, policy) {
	await c.env.kv.put(KvConst.CLEANUP_POLICY, JSON.stringify(validated(policy)));
}
