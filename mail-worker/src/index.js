import app from './hono/webs';
import { email } from './email/email';
import userService from './service/user-service';
import verifyRecordService from './service/verify-record-service';
import emailService from './service/email-service';
import r2Service from './service/r2-service';
import oauthService from "./service/oauth-service";
import subWorkerService from './service/sub-worker-service';
import securityRateLimit from './service/security-rate-limit-service';
import sessionService from './service/session-service';
import mailShare from './service/mail-share-service';
import twoFactor from './service/two-factor-service';
import { secureResponse } from './security/response-headers';
import { readInitialAppearance } from './service/loading-style';

const SUB_SYNC_CRON = '* * * * *';
export default {
	 async fetch(req, env, ctx) {

		const url = new URL(req.url)
		const localHost = url.hostname === 'localhost' || url.hostname.endsWith('.localhost')
			|| url.hostname === '127.0.0.1' || url.hostname === '[::1]';
		if (url.protocol === 'http:' && !localHost) {
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 308);
		}

		if (url.pathname.startsWith('/api/')) {
			url.pathname = url.pathname.replace('/api', '')
			req = new Request(url.toString(), req)
			return secureResponse(await app.fetch(req, env, ctx), url, false, true);
		}

		 if (url.pathname.startsWith('/attachments/')) {
			url.pathname='/oss'+url.pathname;
			return secureResponse(await app.fetch(new Request(url.toString(),req),env,ctx), url);
		 }
		 if (url.pathname.startsWith('/static/')) {
			 return secureResponse(await r2Service.toObjResp({ env }, url.pathname.substring(1)), url);
		 }

		if (env.assets) {
			let response = await env.assets.fetch(req);
			const html = response.headers.get('Content-Type')?.startsWith('text/html');
			if (html && req.method === 'GET' && response.status === 200 && typeof HTMLRewriter === 'function') {
				const {loader, theme, customColor} = await readInitialAppearance(env);
				response = new HTMLRewriter().on('html', {
					element(element) {
						element.setAttribute('data-loader', loader);
						element.setAttribute('data-color-theme', theme);
						if (customColor) element.setAttribute('style', '--xi-custom-primary:' + customColor);
					}
				}).transform(response);
				const headers = new Headers(response.headers);
				headers.set('Cache-Control', 'no-store');
				headers.delete('etag');
				headers.delete('content-length');
				response = new Response(response.body, {status: response.status, headers});
			}
			return secureResponse(response, url, html);
		}
		return secureResponse(new Response('Xi-Mail API is running. Frontend is deployed separately.', {
			status: 200, headers: { 'Content-Type': 'text/plain' }
		}), url);
	},
	email: email,
	async scheduled(c, env, ctx) {
		await subWorkerService.syncAll({ env })
		// 每分钟的 cron 只用于同步子 Worker 邮件，其余清理任务只在每日 cron 执行
		if (c.cron === SUB_SYNC_CRON) return;
		await securityRateLimit.cleanup({ env });
		await sessionService.cleanupRevocations({ env });
		await twoFactor.cleanup({ env });
		await mailShare.cleanup({ env });

		await verifyRecordService.clearRecord({ env })
		await userService.resetDaySendCount({ env })
		await emailService.completeReceiveAll({ env })
		await emailService.autoClean({ env })
		await oauthService.clearNoBindOathUser({ env })
		await userService.autoBanInactiveUsers({ env })
	},
};
