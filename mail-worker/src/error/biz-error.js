import { t } from '../i18n/i18n';

class BizError extends Error {
	static translated(key, code, values) {
		const error = new BizError(t(key, values), code);
		error.translationKey = key;
		error.translationValues = values;
		return error;
	}
	constructor(message, code) {
		super(message);
		this.code = code ? code : 501;
		this.name = 'BizError';
	}
}

export default BizError;
