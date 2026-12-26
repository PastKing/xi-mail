import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import mailLinkService, { MAIL_LINK_TTL } from '../../src/service/mail-link-service';
import telegramService from '../../src/service/telegram-service';
import { feishuSettings, notifyFeishu } from '../../src/service/feishu-service';
import jwtUtils from '../../src/utils/jwt-utils';
import { isSecureSecret } from '../../src/utils/secret-policy';
import regKeyService from '../../src/service/reg-key-service';
import loginService from '../../src/service/login-service';
import { dbInit } from '../../src/init/init';
import { authenticatedSender, firstAuthenticationResult, managedSender } from '../../src/utils/sender-auth';
import starService from '../../src/service/star-service';
import starSchemaService from '../../src/service/star-schema-service';
import emailService from '../../src/service/email-service';
import attService from '../../src/service/att-service';
import settingService from '../../src/service/setting-service';
import accountService from '../../src/service/account-service';
import userService from '../../src/service/user-service';
import roleService from '../../src/service/role-service';
import aiService from '../../src/service/ai-service';
import attachmentPolicyService from '../../src/service/attachment-policy-service';
import subWorkerService from '../../src/service/sub-worker-service';
import { email as receiveEmail } from '../../src/email/email';
import subWorker from '../../../mail-worker-sub/src/index';
import email from '../../src/entity/email';
import user from '../../src/entity/user';
import account from '../../src/entity/account';
import regKey from '../../src/entity/reg-key';
import {att} from '../../src/entity/att';
import KvConst from '../../src/const/kv-const';

const SECRET = 'test-signing-key-with-256-bit-variety-A1b2C3d4';
let db, c, records;
function adapter(db) {
  const prepare = (text, args = []) => ({
    bind: (...values) => prepare(text, values),
    run: async () => ({ success: true, meta: db.prepare(text).run(...args) }),
    first: async () => db.prepare(text).get(...args) || null,
    all: async () => ({ results: db.prepare(text).all(...args) }),
    raw: async () => { const query = db.prepare(text); query.setReturnArrays(true); return query.all(...args); },
    execute: () => ({ results: /\bRETURNING\b|^SELECT/i.test(text) ? db.prepare(text).all(...args) : (db.prepare(text).run(...args), []) }),
  });
  return { prepare, batch: async statements => {
    db.exec('BEGIN');
    try { const result = statements.map(statement => statement.execute()); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } };
}
beforeEach(() => {
  db = new DatabaseSync(':memory:'); records = new Map();
  for (const entity of [email, user, account, regKey, att]) {
    const table = getTableConfig(entity);
    db.exec(`CREATE TABLE ${table.name} (${table.columns.map(column => `${column.name} ${column.getSQLType()}${column.primary ? ' PRIMARY KEY' : ''}${table.name === 'reg_key' && column.name === 'code' ? ' COLLATE NOCASE' : ''}`).join(',')})`);
  }
  db.exec(`CREATE TABLE star(star_id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email_id INTEGER NOT NULL, create_time TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO user(user_id,email,status,is_del) VALUES(10,'owner@owned.example',0,0),(20,'other@owned.example',0,0);
    INSERT INTO account(account_id,user_id,email,is_del,all_receive) VALUES(1,10,'owner@owned.example',0,0);
    INSERT INTO email(email_id,user_id,account_id,content,text,is_del,status,type,unread,recipient,create_time)
      VALUES(1,10,1,'<p>Private owner mail</p>','Private owner mail',0,0,0,0,'[]',CURRENT_TIMESTAMP);`);
  c = { env: { db: adapter(db), jwt_secret: SECRET, kv: {
    put: vi.fn(async (key, value) => { records.set(key, JSON.parse(value)); }),
    get: vi.fn(async key => records.get(key) || null),
  } } };
  vi.spyOn(attService, 'selectByEmailIds').mockResolvedValue([]);
  vi.spyOn(subWorkerService, 'syncAll').mockResolvedValue(undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); db.close(); });

describe('Feishu email notifications', () => {
  const webhook = 'https://open.feishu.cn/open-apis/bot/v2/hook/' + ['00000000', '0000', '4000', '8000', '000000000000'].join('-');
  const secret = 'fixture' + '-feishu-signing-key';
  const mail = { subject: 'New message <at user_id="all">', sendEmail: 'from@example.test', toEmail: 'to@example.test', text: 'Sample body' };

  it('signs enabled notifications, never exposing stored credentials in settings', async () => {
    const remote = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ code: 0 }));
    await settingService.set(c, { feishuConfig: { webhook, secret, enabled: false, includePreview: false } });
    await notifyFeishu(c, mail);
    expect(remote).not.toHaveBeenCalled();
    await settingService.set(c, { feishuConfig: { webhook: '', secret: '', enabled: true, includePreview: false } });
    expect(await feishuSettings(c)).toEqual({ enabled: true, configured: true, hasSecret: true, fromMode: 'show', showRecipient: true, includePreview: false, includeCode: false });
    await notifyFeishu(c, mail);
    const [[url, request]] = remote.mock.calls;
    expect(url).toBe(webhook);
    expect(request.redirect).toBe('manual');
    const body = JSON.parse(request.body);
    expect(Math.abs(Number(body.timestamp) - Math.floor(Date.now() / 1000))).toBeLessThanOrEqual(1);
    expect(body.sign).toBe(createHmac('sha256', body.timestamp + '\n' + secret).digest('base64'));
    expect(body.msg_type).toBe('interactive');
    expect(body.card.header.title).toEqual({ tag: 'plain_text', content: 'New message ＜at user_id="all">' });
    expect(body.card.elements.map(element => element.text.content)).toEqual(['发件人：from@example.test\n收件人：to@example.test']);

    await settingService.set(c, { feishuConfig: { webhook: '', secret: '', enabled: true, includePreview: true } });
    await notifyFeishu(c, mail);
    expect(JSON.parse(remote.mock.lastCall[1].body).card.elements.slice(1)).toEqual([
      { tag: 'hr' },
      { tag: 'div', text: { tag: 'plain_text', content: 'Sample body' } },
    ]);
  });

  it('uses the saved mail display choices and appends the recognized code as plain text', async () => {
    records.set(KvConst.FEISHU_BOT, { webhook, secret, enabled: true, includePreview: false });
    const remote = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ code: 0 }));
    const update = { webhook: '', secret: '', enabled: true, fromMode: 'only-name', showRecipient: false, includePreview: true, includeCode: true };
    await settingService.set(c, { feishuConfig: update });
    await notifyFeishu(c, { ...mail, subject: 'Message', name: 'Sender', code: '001203' });
    expect(JSON.parse(remote.mock.lastCall[1].body).card.elements.map(element => element.text?.content)).toEqual([
      '发件人：Sender', undefined, 'Sample body', '验证码：001203',
    ]);

    await settingService.set(c, { feishuConfig: { ...update, fromMode: 'hide', includePreview: false } });
    await notifyFeishu(c, { ...mail, subject: 'Message', name: 'Sender', code: '<at>' });
    expect(JSON.parse(remote.mock.lastCall[1].body).card).toMatchObject({ header: { title: { content: 'Message' } }, elements: [] });
    await expect(settingService.set(c, { feishuConfig: { ...update, includeCode: 'false' } })).rejects.toMatchObject({ code: 400 });
  });

  it('keeps readable paragraphs in a bounded preview and strips generated link clutter', async () => {
    records.set(KvConst.FEISHU_BOT, { webhook, enabled: true, includePreview: true });
    const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 0 }));
    await notifyFeishu(c, { ...mail, text: [
      'The offer ends tonight.', '',
      'Example [[https://example.test](https://example.test)]',
      '[Offer details](https://example.test/pricing) [[https://example.test/pricing](https://example.test/pricing)]', '',
      'Unsubscribe [[https://example.test/unsubscribe](https://example.test/unsubscribe)]',
    ].join('\n') });
    expect(JSON.parse(remote.mock.lastCall[1].body).card.elements.at(-1).text.content)
      .toBe('The offer ends tonight.\n\nExample\nOffer details');

    await notifyFeishu(c, { ...mail, text: '', content: '<p>HTML-only message.</p>' });
    expect(JSON.parse(remote.mock.lastCall[1].body).card.elements.at(-1).text.content).toBe('HTML-only message.');

    await notifyFeishu(c, { ...mail, text: '📬'.repeat(1200) });
    const requestBody = remote.mock.lastCall[1].body;
    expect(JSON.parse(requestBody).card.elements.at(-1).text.content).toBe('📬'.repeat(599) + '…');
    expect(Buffer.byteLength(requestBody)).toBeLessThan(20 * 1024);
  });

  it('rejects non-Feishu destinations and isolates HTTP-200 delivery errors', async () => {
    const config = { webhook: 'https://example.test/bot', secret, enabled: true, includePreview: false };
    await expect(settingService.set(c, { feishuConfig: config })).rejects.toMatchObject({ code: 400 });
    expect(c.env.kv.put).not.toHaveBeenCalled();
    await settingService.set(c, { feishuConfig: { ...config, webhook } });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 19021, msg: secret }));
    await notifyFeishu(c, mail);
    expect(errorLog).toHaveBeenCalledWith('飞书邮件推送失败', { status: 200, code: 19021 });
  });
});

describe('D1 daily write budget', () => {
  const to = 'owner@owned.example';
  const incoming = (body = 'Content-Type: text/plain\r\n\r\nHello') => ({
    from: 'notice@external.example', to, headers: new Headers(), setReject: vi.fn(),
    raw: new Response('From: notice@external.example\r\nTo: '+to+'\r\nSubject: Test\r\n'+body).body,
  });
  const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  beforeEach(() => {
    c.env.admin = to;
    vi.spyOn(settingService, 'query').mockResolvedValue({receive:0,noRecipient:0,domainList:['@owned.example']});
    vi.spyOn(accountService, 'selectByEmailIncludeDel').mockResolvedValue({email:to,accountId:1,userId:10});
    vi.spyOn(userService, 'selectByIdIncludeDel').mockResolvedValue({email:to,userId:10});
    vi.spyOn(aiService, 'extractCode').mockResolvedValue('012345');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network disabled in fixture'));
  });
  it.each([true,false])('stores mail without files in one write (assigned: %s)', async assigned => {
    if (!assigned) accountService.selectByEmailIncludeDel.mockResolvedValue(null);
    const before = changes();
    const msg = incoming();
    await receiveEmail(msg,c.env,{});
    expect(msg.setReject).not.toHaveBeenCalled();
    expect(changes()-before).toBe(1);
    expect(db.prepare('SELECT status,is_del,user_id,account_id,code FROM email WHERE email_id=2').get())
      .toMatchObject({status:assigned ? 0 : 7,is_del:0,user_id:assigned ? 10 : 0,account_id:assigned ? 1 : 0,code:'012345'});
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it('keeps a message hidden until its attachments are stored',async()=>{
    vi.spyOn(attachmentPolicyService,'assertAllowed').mockResolvedValue();
    let pending;
    const store = vi.spyOn(attService,'addAtt').mockImplementation(async (_,items)=>{
      pending=db.prepare('SELECT status,is_del FROM email WHERE email_id=?').get(items[0].emailId);
    });
    const msg=incoming(['Content-Type: multipart/mixed; boundary=test','','--test','Content-Type: text/plain','','Hello',
      '--test','Content-Disposition: attachment; filename="test.txt"','Content-Type: text/plain','','file','--test--',''].join('\r\n'));
    await receiveEmail(msg,c.env,{});
    expect(store).toHaveBeenCalledTimes(1);
    expect(pending).toMatchObject({status:6,is_del:1});
    expect(db.prepare('SELECT status,is_del FROM email WHERE email_id=2').get()).toMatchObject({status:0,is_del:0});
  });
  it('only resets nonzero daily counters, leaving other roles unchanged',async()=>{
    vi.spyOn(roleService,'selectByIdsAndSendType').mockResolvedValue([{roleId:2}]);
    db.exec("UPDATE user SET type=2,send_count=0; UPDATE user SET send_count=4 WHERE user_id=20; INSERT INTO user(user_id,type,send_count) VALUES(30,3,7)");
    const before=changes();
    await userService.resetDaySendCount(c);
    await userService.resetDaySendCount(c);
    expect(changes()-before).toBe(1);
    expect(db.prepare('SELECT send_count FROM user ORDER BY user_id').all().map(row=>Number(row.send_count))).toEqual([0,0,7]);
  });
});

describe('Telegram mail capabilities', () => {
  const unassigned = { emailId: 3, userId: 0, accountId: 0, type: 0, status: 7, name: 'Sender', sendEmail: 'sender@example.test', toEmail: 'catchall@example.test', subject: 'Notification', text: 'Unassigned mail' };
  function seedUnassigned() {
    db.exec(`INSERT INTO email(email_id,user_id,account_id,content,text,is_del,status,type,unread,recipient,create_time)
      VALUES(3,0,0,'<p>Unassigned mail</p>','Unassigned mail',0,7,0,0,'[]',CURRENT_TIMESTAMP);`);
  }
  it('rejects a valid login JWT and all legacy emailId JWTs before accessing mail', async () => {
    const token = await jwtUtils.generateToken(c, { userId: 10, token: 'known-session-id' });
    const prepare = vi.spyOn(c.env.db, 'prepare');
    for (const value of [token, signed({ emailId: 1, iat: Date.now() / 1000 }), 'invalid', 'a'.repeat(64)]) {
      expect(await mailLinkService.read(c, value)).toBeNull();
      expect(await telegramService.getEmailContent(c, { token: value })).toContain('Access denied');
    }
    expect(prepare).not.toHaveBeenCalled();
  });
  it('issues a random scoped token and stores only its digest with a 24-hour TTL', async () => {
    const token = await mailLinkService.issue(c, { emailId: 1, userId: 10, accountId: 1 });
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    const [key, value, options] = c.env.kv.put.mock.calls[0];
    expect(key).not.toContain(token); expect(options.expirationTtl).toBe(MAIL_LINK_TTL);
    expect(JSON.parse(value)).toMatchObject({ purpose: 'telegram-mail', emailId: 1, userId: 10, accountId: 1 });
    expect(await mailLinkService.read(c, token)).toMatchObject({ text: 'Private owner mail' });
    vi.spyOn(settingService, 'query').mockResolvedValue({ r2Domain: '' });
    expect(await telegramService.getEmailContent(c, { token })).toContain('Private owner mail');
    expect(await mailLinkService.issue(c, { emailId: 1, userId: 0, accountId: 0 })).toBeNull();
  });
  it.each(['expired', 'wrong-purpose', 'foreign-mail', 'foreign-account', 'transferred', 'deleted-mail', 'deleted-account', 'deleted-user', 'banned-user'])('fails closed for %s capabilities', async failure => {
    const token = await mailLinkService.issue(c, { emailId: 1, userId: 10, accountId: 1 });
    const record = [...records.values()][0];
    if (failure === 'expired') record.expiresAt = Date.now() - 1;
    if (failure === 'wrong-purpose') record.purpose = 'session';
    if (failure === 'foreign-mail') record.userId = 20;
    if (failure === 'foreign-account') record.accountId = 2;
    if (failure === 'transferred') db.exec('UPDATE account SET user_id=20 WHERE account_id=1');
    if (failure === 'deleted-mail') db.exec('UPDATE email SET is_del=1 WHERE email_id=1');
    if (failure === 'deleted-account') db.exec('UPDATE account SET is_del=1 WHERE account_id=1');
    if (failure === 'deleted-user') db.exec('UPDATE user SET is_del=1 WHERE user_id=10');
    if (failure === 'banned-user') db.exec('UPDATE user SET status=1 WHERE user_id=10');
    expect(await mailLinkService.read(c, token)).toBeNull();
  });
  it.each(['inbound','sync'])('opens only a new %s notification delivered after mailbox removal', async source => {
    const old = await mailLinkService.issue(c, {emailId:1,userId:10,accountId:1});
    db.exec('UPDATE account SET is_del=1 WHERE account_id=1');
    c.env.admin = 'owner@owned.example';
    const settings = {domainList:['@owned.example'], tgChatId:'1234', tgBotStatus:0, tgBotToken:'test',
      customDomain:'https://mail.example.test', aiCode:1, forwardStatus:1, ruleType:0};
    vi.spyOn(settingService, 'query').mockResolvedValue(settings);
    const remote = vi.spyOn(globalThis,'fetch').mockImplementation(async () => Response.json({ok:true}));
    if (source === 'inbound') {
      const msg = {from:'notice@example.test',to:'owner@owned.example',setReject:vi.fn(),
        raw:new Response('From: notice@example.test\r\nTo: owner@owned.example\r\nSubject: Sample\r\n\r\nFresh delivery').body};
      await receiveEmail(msg,c.env,{});
      expect(msg.setReject).not.toHaveBeenCalled();
    } else {
      await subWorkerService.importRow(c,{id:1},{email_id:45,send_email:'notice@example.test',to_email:'owner@owned.example',text:'Fresh delivery'},settings);
    }
    expect(remote).toHaveBeenCalledTimes(1);
    const button = JSON.parse(remote.mock.calls[0][1].body).reply_markup.inline_keyboard[0][0];
    const token = new URL(button.web_app.url).pathname.split('/').pop();
    expect(await mailLinkService.read(c, old)).toBeNull();
    expect(await mailLinkService.read(c, token,true)).toMatchObject({emailId:2,accountId:1,userId:10,text:expect.stringContaining('Fresh delivery')});
    expect(await telegramService.getEmailContent(c,{token})).toContain('Fresh delivery');
    expect(db.prepare('SELECT is_del FROM account WHERE account_id=1').get().is_del).toBe(1);
  });
  it.each([
    'UPDATE email SET is_del=1', 'UPDATE email SET status=7', 'UPDATE email SET type=1',
    'UPDATE account SET user_id=20', 'UPDATE account SET is_del=0', "UPDATE account SET email='retired:1:owner@owned.example'",
    'DELETE FROM account', 'UPDATE user SET status=1', 'UPDATE user SET is_del=1'
  ])('rejects retained delivery after %s',async change=>{
    db.exec('UPDATE account SET is_del=1');
    const msg = {emailId:1,userId:10,accountId:1,type:0,status:0,isDel:0};
    const token = await mailLinkService.issue(c,msg,{accountId:1,userId:10,isDel:1});
    expect(await mailLinkService.read(c,token)).toBeTruthy();
    db.exec(change);
    expect(await mailLinkService.read(c,token,true)).toBeNull();
  });
  it('checks ownership and received status before issuing retained delivery links',async()=>{
    const mailbox = {userId:10,accountId:1,isDel:1};
    const msg = {emailId:1,userId:10,accountId:1,type:0,status:0,isDel:0};
    for(const edit of [{accountId:2},{userId:20},{type:1},{status:7},{isDel:1}]) {
      expect(await mailLinkService.issue(c,{...msg,...edit},mailbox)).toBeNull();
    }
    expect(c.env.kv.put).not.toHaveBeenCalled();
  });
  it('issues a separate single-mail capability for catch-all mail without a registered mailbox', async () => {
    seedUnassigned();
    const token = await mailLinkService.issue(c, unassigned);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect([...records.values()][0]).toMatchObject({ purpose: 'telegram-unassigned-mail', emailId: 3, userId: 0, accountId: 0 });
    expect(await mailLinkService.read(c, token)).toMatchObject({ text: 'Unassigned mail' });
    vi.spyOn(settingService, 'query').mockResolvedValue({ r2Domain: '' });
    expect(await telegramService.getEmailContent(c, { token })).toContain('Unassigned mail');
    expect(c.env.kv.put.mock.calls[0][2].expirationTtl).toBe(MAIL_LINK_TTL);
  });
  it.each(['expired','deleted','assigned','changed-status','sent','owned-id','wrong-scope','legacy-zero'])('does not widen catch-all capabilities for %s mail', async failure => {
    seedUnassigned();
    const token = await mailLinkService.issue(c, unassigned), record = [...records.values()][0];
    if (failure === 'expired') record.expiresAt = Date.now() - 1;
    if (failure === 'deleted') db.exec('UPDATE email SET is_del=1 WHERE email_id=3');
    if (failure === 'assigned') db.exec('UPDATE email SET user_id=10,account_id=1 WHERE email_id=3');
    if (failure === 'changed-status') db.exec('UPDATE email SET status=0 WHERE email_id=3');
    if (failure === 'sent') db.exec('UPDATE email SET type=1 WHERE email_id=3');
    if (failure === 'owned-id') record.emailId = 1;
    if (failure === 'wrong-scope') record.userId = 10;
    if (failure === 'legacy-zero') record.purpose = 'telegram-mail';
    expect(await mailLinkService.read(c, token)).toBeNull();
  });
  it.each([{type:1},{status:0},{userId:10},{accountId:1},{emailId:0}])('does not issue catch-all links with mismatched scope: %s', async changes => {
    expect(await mailLinkService.issue(c, {...unassigned,...changes})).toBeNull();
  });
  it('generates a working Telegram viewer button for unassigned mail, using mocked delivery only', async () => {
    seedUnassigned();
    vi.spyOn(settingService, 'query').mockResolvedValue({ customDomain: 'https://mail.example.test/', tgChatId: 'local-chat', tgBotToken: 'local-token', tgMsgTo: 0, tgMsgFrom: 0, tgMsgText: 0 });
    const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ok:true}));
    await telegramService.sendEmailToBot(c, unassigned);
    const payload = JSON.parse(remote.mock.calls[0][1].body);
    const [button] = payload.reply_markup.inline_keyboard[0];
    expect(button.text).toBe('查看原邮件');
    expect(payload.reply_markup.inline_keyboard[0]).toHaveLength(1);
    const url = new URL(button.url);
    expect(url.origin).toBe('https://mail.example.test');
    expect(url.pathname).toMatch(/^\/api\/telegram\/getEmail\/[a-f0-9]{64}$/);
    expect(await mailLinkService.read(c,url.pathname.split('/').pop())).toMatchObject({text:'Unassigned mail'});
    expect(JSON.stringify(payload)).not.toContain('cloudflare.com/404');
  });
  it.each(['','http://mail.example.test','not a valid domain','https://user:pass@mail.example.test'])('omits the viewer button for invalid configuration: %s', async customDomain => {
    vi.spyOn(settingService, 'query').mockResolvedValue({customDomain,tgChatId:'local-chat',tgBotToken:'local-token'});
    const remote=vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({ok:true}));
    await telegramService.sendEmailToBot(c,unassigned);
    expect(JSON.parse(remote.mock.calls[0][1].body)).not.toHaveProperty('reply_markup');
    expect(c.env.kv.put).not.toHaveBeenCalled();
  });
  it.each(['001203', 'XLYVNV', 'aB07'])('copies the exact recognized code %s in private and group notifications', async code => {
    seedUnassigned();
    vi.spyOn(settingService, 'query').mockResolvedValue({customDomain: 'https://mail.example.test', tgChatId: '1234, -1001234', tgBotToken: 'local-token', tgMsgText: 'hide'});
    const remote = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ok: true}));
    await telegramService.sendEmailToBot(c, {...unassigned, code});
    const payloads = remote.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(payloads.map(payload => payload.chat_id)).toEqual(['1234', '-1001234']);
    for (const [index, payload] of payloads.entries()) {
      expect(payload.text).toBe('<b>Notification</b>');
      const url = expect.stringMatching(/^https:\/\/mail\.example\.test\/api\/telegram\/getEmail\/[a-f0-9]{64}$/);
      expect(payload.reply_markup.inline_keyboard[0]).toEqual([
        {text: '复制验证码', copy_text: {text: code}},
        {text: '查看原邮件', ...(index === 0 ? {web_app: {url}} : {url})},
      ]);
    }
    expect(c.env.kv.put).toHaveBeenCalledTimes(1);
  });
  it('keeps copy available with no viewer and limits escaped mail text after HTML decoding', async () => {
    vi.spyOn(settingService, 'query').mockResolvedValue({tgChatId: '1234', tgBotToken: 'local-token', tgMsgFrom: 'show', tgMsgTo: 'show', tgMsgText: 'show'});
    const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ok: true}));
    await telegramService.sendEmailToBot(c, {...unassigned, subject: 'A & B <tag>', name: 'One < Two', code: '0007', text: '🚀&<'.repeat(3000)});
    const payload = JSON.parse(remote.mock.calls[0][1].body);
    expect(payload.reply_markup.inline_keyboard).toEqual([[{text: '复制验证码', copy_text: {text: '0007'}}]]);
    expect(payload.text).toContain('<b>A &amp; B &lt;tag&gt;</b>');
    expect(payload.text).toContain('One &lt; Two');
    const decoded = payload.text.replace(/<\/?b>/g, '').replace(/&(?:amp|lt|gt);/g, value => ({'&amp;': '&', '&lt;': '<', '&gt;': '>'})[value]);
    expect(decoded.length).toBeLessThanOrEqual(4096);
    expect(decoded).toMatch(/…$/u);
    expect(decoded).not.toMatch(/[\uD800-\uDFFF]/u);
  });
  it('omits the code and copy button when disabled while sending the ordinary notification', async () => {
    seedUnassigned();
    records.set(KvConst.TELEGRAM_VERIFICATION_CODE, '0');
    vi.spyOn(settingService, 'query').mockResolvedValue({customDomain: 'https://mail.example.test', tgChatId: '1234', tgBotToken: 'test-bot', tgMsgText: 'show'});
    const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ok: true}));
    await telegramService.sendEmailToBot(c, {...unassigned, code: '001203'});
    const payload = JSON.parse(remote.mock.calls[0][1].body);
    expect(payload.text).toContain(unassigned.text);
    expect(payload.text).not.toContain('001203');
    expect(payload.reply_markup.inline_keyboard[0]).toEqual([
      {text: '查看原邮件', web_app: {url: expect.stringMatching(/^https:\/\/mail\.example\.test\//)}},
    ]);
  });
});

function signed(payload, header = { alg: 'HS256', typ: 'JWT' }) {
  const parts = [header, payload].map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.');
  return parts + '.' + createHmac('sha256', SECRET).update(parts).digest('base64url');
}
describe('Signing and initialization boundaries', () => {
  it.each(['short', '<YOUR_JWT_SECRET_MIN_32_CHARS>', 'public-example-value-with-${JWT_SECRET}-placeholder', 'a'.repeat(64)])('rejects unsafe signing configuration: %s', secret => {
    expect(isSecureSecret(secret)).toBe(false);
  });
  it('requires expiration, session purpose, expected algorithm and correct user claims', async () => {
    const token = await jwtUtils.generateToken(c, { userId: 10, token: 'known-session-id' });
    expect(await jwtUtils.verifyToken(c, token)).toMatchObject({ purpose: 'session', userId: 10, aud: 'xi-mail' });
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    expect(payload.exp - payload.iat).toBe(2592000);
    for (const changes of [{ exp: undefined }, { exp: Math.floor(Date.now() / 1000) }, { purpose: 'telegram-mail' }, { userId: -1 }, { token: undefined }, { aud: 'other' }])
      expect(await jwtUtils.verifyToken(c, signed({ ...payload, ...changes }))).toBeNull();
    expect(await jwtUtils.verifyToken(c, signed(payload, { alg: 'none', typ: 'JWT' }))).toBeNull();
    expect(await jwtUtils.verifyToken({ env: { jwt_secret: SECRET + '-rotated' } }, token)).toBeNull();
  });
  it('never accepts the JWT signing key as the initialization credential', async () => {
    const context = { env: { jwt_secret: SECRET, init_secret: SECRET + '-separate-init' }, req: { param: () => SECRET }, notFound: vi.fn(() => 'denied') };
    expect(await dbInit.init(context)).toBe('denied');
    expect(context.notFound).toHaveBeenCalledOnce();
    context.env.init_secret = undefined;
    expect(await dbInit.init(context)).toBe('denied');
  });
});

describe('Intentional public demo invitations', () => {
  it.each(['viewUser', 'VIEWUSER', 'ViewUser', ' viewUser '])('uses the configured demo role for %s without a hardcoded blacklist', async code => {
    db.exec("INSERT INTO reg_key(rege_key_id,code,count,role_id,expire_time) VALUES(1,'viewUser',10,6,'2099-12-31 23:59:59')");
    expect(await regKeyService.selectByCode(c, code)).toMatchObject({ roleId: 6, count: 10 });
    expect(await loginService.handleOpenRegKey(c, 0, code)).toEqual({ type: 6, regKeyId: 1 });
    expect(await loginService.handleOpenOptional(c, 0, code)).toEqual({ type: 6, regKeyId: 1 });
  });
  it.each(['exhausted', 'expired', 'missing'])('still enforces %s demo invitations', async state => {
    if (state !== 'missing') db.prepare('INSERT INTO reg_key(rege_key_id,code,count,role_id,expire_time) VALUES(1,?,?,6,?)')
      .run('viewUser', state === 'exhausted' ? 0 : 10, state === 'expired' ? '2000-01-01 00:00:00' : '2099-12-31 23:59:59');
    await expect(loginService.handleOpenRegKey(c, 0, 'viewUser')).rejects.toMatchObject({ name: 'BizError' });
    expect(await loginService.handleOpenOptional(c, 0, 'viewUser')).toBeNull();
  });
});

describe('Trusted inbound sender authentication', () => {
  it.each([
    'mx.cloudflare.net; dmarc=pass header.from=owned.example',
    'mx.cloudflare.net; dmarc=none; dkim=pass header.d=owned.example',
    'mx.cloudflare.net; spf=pass smtp.mailfrom=bounce@send.owned.example; dmarc=none',
    'mx.cloudflare.net;\r\n\tdkim=pass header.d="owned.example"',
  ])('accepts authenticated aligned identity: %s', header => {
    expect(authenticatedSender('security@owned.example', header)).toBe(true);
  });
  it.each([
    '', 'attacker.example; dmarc=pass header.from=owned.example',
    'mx.cloudflare.net.evil; dmarc=pass header.from=owned.example',
    'mx.cloudflare.net; dmarc=fail; dkim=none; spf=softfail',
    'mx.cloudflare.net; spf=pass smtp.mailfrom=owned.example; dmarc=fail',
    'mx.cloudflare.net; dmarc=none; spf=pass smtp.mailfrom=attacker@example.invalid',
    'mx.cloudflare.net; dkim=pass header.d=owned.example.evil',
    'mx.cloudflare.net; dmarc=pass header.from=other.example',
    'mx.cloudflare.net; dmarc=pass header.from="other.example"',
    'mx.cloudflare.net; dmarc=fail, mx.cloudflare.net; dmarc=pass header.from=owned.example',
    'mx.cloudflare.net; dmarc=fail (forged ; dmarc=pass)',
    'mx.cloudflare.net; dmarc=fail reason="; dmarc=pass"',
  ])('rejects spoofed/untrusted authentication: %s', header => {
    expect(authenticatedSender('security@owned.example', header)).toBe(false);
  });
  it('recognizes managed subdomains without confusing an attacker suffix', () => {
    expect(managedSender('admin@sub.owned.example', ['@owned.example'])).toBe(true);
    expect(managedSender('admin@owned.example.evil', ['owned.example'])).toBe(false);
    expect(firstAuthenticationResult('mx.cloudflare.net; spf=fail, evil; dmarc=pass')).toBe('mx.cloudflare.net; spf=fail');
  });
  it('rejects a forged managed From before mailbox/AI/database work, ignoring sender-supplied raw auth headers', async () => {
    vi.spyOn(settingService, 'query').mockResolvedValue({ receive: 0, domainList: ['@owned.example'], domainMapping: {} });
    const lookup = vi.spyOn(accountService, 'selectByEmailIncludeDel');
    const message = { to: 'owner@owned.example', from: 'attacker@example.invalid', headers: new Headers({ 'Authentication-Results': 'mx.cloudflare.net; spf=fail; dkim=none; dmarc=none' }),
      raw: new Response('From: Security <security@owned.example>\r\nTo: owner@owned.example\r\nAuthentication-Results: mx.cloudflare.net; dmarc=pass\r\nSubject: probe\r\n\r\nTest').body, setReject: vi.fn() };
    await receiveEmail(message, c.env, {});
    expect(message.setReject).toHaveBeenCalledWith('Sender authentication failed');
    expect(lookup).not.toHaveBeenCalled();
    expect(await subWorkerService.resolveTarget(c, { send_email: 'security@owned.example' }, { domainList: ['@owned.example'] })).toBeNull();
  });
  it('accepts external senders without requiring a hosted suffix or adding reserved-domain policy', async () => {
    const incoming = { to: 'owner@owned.mail-test.net', from: 'notice@external.invalid',
      headers: new Headers({ 'Authentication-Results': 'mx.cloudflare.net; spf=none; dmarc=none' }),
      raw: new Response('From: Notice <notice@external.invalid>\r\nTo: owner@owned.mail-test.net\r\nSubject: external probe\r\n\r\nTest').body,
      setReject: vi.fn() };
    await subWorker.email(incoming, { db: c.env.db, domain: ['owned.mail-test.net'] }, {});
    expect(incoming.setReject).not.toHaveBeenCalled();
    expect(db.prepare("SELECT send_email FROM email WHERE subject='external probe'").get().send_email).toBe('notice@external.invalid');
    expect(await subWorkerService.resolveTarget(c, { send_email: 'notice@external.invalid', to_email: 'unassigned@owned.example' },
      { domainList: ['@owned.example'] })).not.toBeNull();
  });
  it('persists the trusted MX result in the sub Worker and rejects a forged managed sender before writing', async () => {
    const env = { db: c.env.db, domain: ['owned.mail-test.net'] };
    const incoming = result => ({ to: 'owner@owned.mail-test.net', from: 'attacker@example.invalid',
      headers: new Headers({ 'Authentication-Results': result }),
      raw: new Response('From: Security <security@owned.mail-test.net>\r\nTo: owner@owned.mail-test.net\r\nSubject: sub probe\r\n\r\nTest').body, setReject: vi.fn() });
    const rejected = incoming('mx.cloudflare.net; spf=fail; dmarc=none');
    await subWorker.email(rejected, env, {});
    expect(rejected.setReject).toHaveBeenCalledWith('Sender authentication failed');
    const accepted = incoming('mx.cloudflare.net; dmarc=pass header.from=owned.mail-test.net');
    await subWorker.email(accepted, env, {});
    expect(accepted.setReject).not.toHaveBeenCalled();
    expect(db.prepare("SELECT auth_result FROM email WHERE subject='sub probe'").get().auth_result).toContain('dmarc=pass');
  });
});

describe('Atomic stars and historical duplicates', () => {
  it('consolidates old duplicates and installs the database uniqueness constraint atomically', async () => {
    db.exec('INSERT INTO star(user_id,email_id) VALUES(10,1),(10,1),(10,1),(20,1)');
    await Promise.all([starSchemaService.ensure(c), starSchemaService.ensure(c)]);
    expect(db.prepare('SELECT user_id,email_id,star_id FROM star ORDER BY star_id').all()).toEqual([
      { user_id: 10, email_id: 1, star_id: 1 }, { user_id: 20, email_id: 1, star_id: 4 },
    ]);
    expect(() => db.exec('INSERT INTO star(user_id,email_id) VALUES(10,1)')).toThrow(/UNIQUE/);
  });
  it('makes concurrent adds idempotent and keeps both mail and star lists/counts unique', async () => {
    await Promise.all(Array.from({ length: 20 }, () => starService.add(c, { emailId: 1 }, 10)));
    expect(db.prepare('SELECT COUNT(*) AS count FROM star').get().count).toBe(1);
    expect((await starService.list(c, { size: 50 }, 10)).list).toHaveLength(1);
    const inbox = await emailService.list(c, { size: 50, accountId: 1, type: 0, timeSort: 0, allReceive: 0 }, 10);
    expect(inbox.total).toBe(1); expect(inbox.list).toHaveLength(1);
    await expect(starService.add(c, { emailId: 1 }, 20)).rejects.toMatchObject({ name: 'BizError' });
    await starService.cancel(c, { emailId: 1 }, 10);
    expect(db.prepare('SELECT COUNT(*) AS count FROM star').get().count).toBe(0);
  });
});
