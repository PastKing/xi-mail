const verifyUtils = {
	positiveId(value) {
		if (typeof value !== 'number' && !(typeof value === 'string' && /^[0-9]+$/.test(value))) return null;
		const id = Number(value);
		return Number.isSafeInteger(id) && id > 0 ? id : null;
	},
	isEmail(str) {
		return  /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+@([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(str);
	},
	isDomain(str) {
		return /^(?!:\/\/)([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(str);
	}
}

export default  verifyUtils
