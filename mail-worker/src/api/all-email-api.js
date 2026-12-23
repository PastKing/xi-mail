import app from '../hono/hono';
import emailService from '../service/email-service';
import accountService from '../service/account-service';
import userContext from '../security/user-context';
import result from '../model/result';
import {senderStatistics} from '../service/sender-statistics-service';

app.post('/allEmail/createMailbox', async c => {
	c.header('Cache-Control','no-store');
	const {emailId, token} = await c.req.json();
	return c.json(result.ok(await accountService.createFromMail(c, emailId, userContext.getUserId(c), token)));
});

app.get('/allEmail/senderStatistics', async (c) => {
	c.header('Cache-Control','no-store');
	return c.json(result.ok(await senderStatistics(c,c.req.query())));
});

app.get('/allEmail/list', async (c) => {
	const data = await emailService.allList(c, c.req.query());
	return c.json(result.ok(data));
})

app.delete('/allEmail/delete', async (c) => {
	const list = await emailService.physicsDelete(c, c.req.query());
	return c.json(result.ok(list));
})

app.delete('/allEmail/batchDelete', async (c) => {
	await emailService.batchDelete(c, c.req.query());
	return c.json(result.ok());
})

app.get('/allEmail/latest', async (c) => {
	const list = await emailService.allEmailLatest(c, c.req.query());
	return c.json(result.ok(list));
})
