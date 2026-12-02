import app from '../hono/hono';
import result from '../model/result';
import publicService from '../service/public-service';
import { readJsonBody } from '../lib/json-body';

app.post('/public/genToken', async (c) => {
	c.header('Cache-Control', 'no-store');
	const data = await publicService.genToken(c, await readJsonBody(c));
	return c.json(result.ok(data));
});

app.post('/public/emailList', async (c) => {
	const list = await publicService.emailList(c, await c.req.json());
	return c.json(result.ok(list));
});

app.post('/public/addUser', async (c) => {
	await publicService.addUser(c, await c.req.json());
	return c.json(result.ok());
});
