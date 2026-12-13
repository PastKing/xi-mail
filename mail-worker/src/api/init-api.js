import app from '../hono/hono';
import { dbInit } from '../init/init';
import securityRateLimit from '../service/security-rate-limit-service';
import reqUtils from '../utils/req-utils';

app.get('/init/:secret', (c) => {
	return initialize(c);
})

async function initialize(c) {
	await securityRateLimit.consume(c, 'public-init', reqUtils.getIp(c), 10, 900);
	return dbInit.init(c);
}
