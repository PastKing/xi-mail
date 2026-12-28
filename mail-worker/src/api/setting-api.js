import app from '../hono/hono';
import result from '../model/result';
import settingService, {isLoginBackgroundKey} from '../service/setting-service';
import r2Service from '../service/r2-service';
import {normalizeLoginTemplate} from '../const/login-templates';
import {blockSenderDomains} from '../service/sender-domain-block-service';
import s3Service from '../service/s3-service';
import rateLimit from '../service/security-rate-limit-service';
import userContext from '../security/user-context';
import {readBoard, publishedBoard} from '../service/notice-service';

app.get('/setting/notices', async c => {
	c.header('Cache-Control','no-store');
	const board = await readBoard(c);
	return c.json(result.ok(board && board.revision > Number(c.req.query('revision') || 0) ? publishedBoard(board) : null));
});

app.post('/setting/s3/test',async(c)=>{
	c.header('Cache-Control','no-store');
	await rateLimit.consume(c,'s3-test',String(userContext.getUserId(c)),5,60);
	return c.json(result.ok(await s3Service.testConnection(c,await c.req.json())));
});

app.post('/setting/senderDomain/block', async(c)=>{
	c.header('Cache-Control','no-store');
	const body=await c.req.json();
	const domains=Array.isArray(body?.domains)?body.domains:[body?.domain];
	return c.json(result.ok(await blockSenderDomains(c,domains)));
});

app.put('/setting/set', async (c) => {
	await settingService.set(c, await c.req.json());
	return c.json(result.ok());
});

app.get('/setting/query', async (c) => {
	c.header('Cache-Control', 'no-store');
	const setting = await settingService.get(c);
	return c.json(result.ok(setting));
});

app.get('/setting/websiteConfig', async (c) => {
	c.header('Cache-Control', 'no-store');
	const setting = await settingService.websiteConfig(c);
	return c.json(result.ok(setting));
})

// Public login image only: never accept a caller-supplied object key.
app.get('/setting/loginBackground', async c => {
    const {background, loginTemplate} = await settingService.query(c);
    if (normalizeLoginTemplate(loginTemplate) !== 'custom' || !isLoginBackgroundKey(background)) {
        return new Response('Not Found', {status: 404, headers: {'Cache-Control': 'no-store'}});
    }
    const response = await r2Service.toObjResp(c, background);
    response.headers.set('Cache-Control', 'no-store');
    if (response.status !== 200 || !/^image\/(?:jpeg|png|webp|gif)$/.test(response.headers.get('Content-Type') || '')) {
        return new Response('Not Found', {status: 404, headers: {'Cache-Control': 'no-store'}});
    }
    return response;
});

app.get('/setting/clientConfig', async (c) => {
	c.header('Cache-Control', 'no-store');
	const setting = await settingService.clientConfig(c);
	return c.json(result.ok(setting));
})

app.put('/setting/setBackground', async (c) => {
	const key = await settingService.setBackground(c, await c.req.json());
	return c.json(result.ok(key));
});

app.delete('/setting/deleteBackground', async (c) => {
	await settingService.deleteBackground(c);
	return c.json(result.ok());
});

app.get('/setting/globalToken', async (c) => {
	const data = await settingService.getGlobalToken(c);
	return c.json(result.ok(data));
});

app.put('/setting/globalToken/enabled', async (c) => {
	const { enabled } = await c.req.json();
	await settingService.setGlobalTokenEnabled(c, !!enabled);
	return c.json(result.ok());
});

app.post('/setting/globalToken/generate', async (c) => {
	const token = await settingService.generateGlobalToken(c);
	return c.json(result.ok({ token }));
});

