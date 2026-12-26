import { Hono } from 'hono';
const app = new Hono();

import result from '../model/result';
import {localizedError} from '../i18n/api-errors';
import BizError from '../error/biz-error';
import { cors } from 'hono/cors';
import { allowedApiOrigin } from '../security/response-headers';
import { d1Diagnostic } from '../lib/d1-diagnostic';

app.use('*', cors({
	origin: (origin, c) => allowedApiOrigin(origin, new URL(c.req.url).origin, c.env?.CORS_ALLOWED_ORIGINS),
	allowHeaders: ['Content-Type', 'Authorization', 'accept-language', 'x-admin-auth'],
	allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
	credentials: false,
	maxAge: 86400,
}));

app.onError(async (err, c) => {
	const message = err.name === 'BizError' ? await localizedError(c, err) : '';
	if (err.name === 'BizError') {
		if (c.req.path.startsWith('/oss/')) {
			c.header('Cache-Control','no-store');
			return c.json(result.fail(message,err.code),[401,403,404].includes(err.code)?err.code:400);
		}
		console.log(err.message);
	} else {
		const diagnostic = d1Diagnostic(err);
		const readBatchSize = c.get('readBatchSize');
		if (diagnostic && Number.isSafeInteger(readBatchSize)) diagnostic.readBatchSize = readBatchSize;
		console.error(diagnostic ?? err);
		if (diagnostic?.message === 'D1 daily-write-limit' || diagnostic?.message === 'D1 daily-read-limit') {
			const key = diagnostic.message === 'D1 daily-write-limit' ? 'dbDailyWriteLimit' : 'dbDailyReadLimit';
			c.header('Cache-Control', 'no-store');
			return c.json(result.fail(await localizedError(c, BizError.translated(key)), 503));
		}
	}

	if (['get','put'].some(method => err.message === `Cannot read properties of undefined (reading '${method}')`)) {
		return c.json(result.fail(await localizedError(c, BizError.translated('kvBindingMissing')),502));
	}

	if (err.message === `Cannot read properties of undefined (reading 'prepare')`) {
		return c.json(result.fail(await localizedError(c, BizError.translated('dbBindingMissing')),502));
	}

	// 只回显业务异常文案，其余（D1/运行时错误等）统一兜底，避免泄露后端细节
	if (err.name === 'BizError') {
		if (err.code === 429) {
			c.header('Retry-After', String(err.retryAfter || 60));
			return c.json(result.fail(message, 429), 429);
		}
		return c.json(result.fail(message, err.code));
	}

	return c.json(result.fail(await localizedError(c, BizError.translated('serviceUnavailable')), 500));
});

export default app;


