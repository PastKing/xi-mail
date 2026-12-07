import app from '../hono/hono';
import accountService from '../service/account-service';
import result from '../model/result';
import userContext from '../security/user-context';
import {listFolders, updateFolders} from '../service/account-folder-service';

app.get('/account/folders', async c => {
	return c.json(result.ok(await listFolders(c.env.db, userContext.getUserId(c))));
});

app.post('/account/folders', async c => {
	await updateFolders(c.env.db, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok());
});

app.get('/account/list', async (c) => {
	const list = await accountService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.delete('/account/delete', async (c) => {
	await accountService.delete(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/account/add', async (c) => {
	const account = await accountService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(account));
});

app.put('/account/setName', async (c) => {
	const saved = await accountService.setName(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(saved));
});

app.put('/account/setAllReceive', async (c) => {
	await accountService.setAllReceive(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/setAsTop', async (c) => {
	await accountService.setAsTop(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/cancelTop', async (c) => {
	await accountService.cancelTop(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});
