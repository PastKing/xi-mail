import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
let DatabaseSync;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch {}
import worker from '../../src/index';
import accountService from '../../src/service/account-service';
import emailService from '../../src/service/email-service';
import attService from '../../src/service/att-service';
import queenSmtpService from '../../src/service/queen-smtp-service';
import { Resend } from 'resend';
import loginService from '../../src/service/login-service';
import twoFactor from '../../src/service/two-factor-service';
import userService from '../../src/service/user-service';
import roleService from '../../src/service/role-service';
import settingService from '../../src/service/setting-service';
import sessionService from '../../src/service/session-service';
import permService from '../../src/service/perm-service';
import subWorkerService from '../../src/service/sub-worker-service';
import turnstileService from '../../src/service/turnstile-service';
import rateLimit from '../../src/service/security-rate-limit-service';
import resendService from '../../src/service/resend-service';
import webhookConfig from '../../src/service/resend-webhook-config-service';
import cryptoUtils from '../../src/utils/crypto-utils';
import jwtUtils from '../../src/utils/jwt-utils';
import { email as emailTable } from '../../src/entity/email';
import { att as attachmentTable } from '../../src/entity/att';
import { d1Diagnostic } from '../../src/lib/d1-diagnostic';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { trustedStateChangeOrigin } from '../../src/security/response-headers';
import { dbInit } from '../../src/init/init';
import KvConst from '../../src/const/kv-const';

function d1(db) {
  const prepare = (sql, params = []) => ({
    bind: (...values) => {
      if (values.length > 100) throw new Error('D1: too many SQL variables');
      return prepare(sql, values);
    },
    run: async () => ({ success: true, meta: db.prepare(sql).run(...params) }),
    all: async () => ({ success: true, results: db.prepare(sql).all(...params) }),
    first: async () => db.prepare(sql).get(...params) || null,
    raw: async () => { const stmt = db.prepare(sql); stmt.setReturnArrays(true); return stmt.all(...params); },
    execute: () => /\bRETURNING\b|^SELECT/i.test(sql) ? { success: true, results: db.prepare(sql).all(...params) } : { success: true, meta: db.prepare(sql).run(...params) },
  });
  return { prepare, batch: async statements => {
    db.exec('BEGIN');
    try { const result = statements.map(statement => statement.execute()); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } };
}
let sql, c, settings, values, role, currentUser;
function context(userId = 10, ip = '192.0.2.10') {
  return { env: c.env, req: { header: name => name.toLowerCase() === 'cf-connecting-ip' ? ip : undefined },
    get: key => key === 'user' ? { userId, email: `user${userId}@allowed.example` } : undefined };
}
function mailbox(id, userId, email, deleted = 0) {
  sql.prepare('INSERT INTO account(account_id, user_id, email, is_del) VALUES (?, ?, ?, ?)').run(id, userId, email, deleted);
}
function mail(id, accountId, userId, deleted = 0) {
  sql.prepare('INSERT INTO email(email_id, account_id, user_id, content, text, is_del, status, resend_email_id) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
    .run(id, accountId, userId, '<p>private</p>', 'private', deleted, 're-' + id);
}
describe('creating a mailbox from an unassigned delivery',()=>{
  beforeEach(()=>{
    mail(7,0,0);
    sql.exec("UPDATE email SET type=0,status=7,to_email='NewBox@allowed.example'");
  });
  it('creates for the current user once without reassigning the source mail',async()=>{
    const created=await accountService.createFromMail(c,7,10);
    expect(created.email).toBe('newbox@allowed.example');
    expect(sql.prepare('SELECT user_id FROM account').get().user_id).toBe(10);
    expect(sql.prepare('SELECT user_id,account_id,status FROM email').get()).toMatchObject({user_id:0,account_id:0,status:7});
    await expect(accountService.createFromMail(context(11),7,11)).rejects.toThrow();
    expect(sql.prepare('SELECT count(*) n FROM account').get().n).toBe(1);
  });
  it('uses the configured administrator’s own account and the normal admin verification exemption',async()=>{
    currentUser.email=c.env.admin;
    settings.addEmailVerify=0;
    const adminContext={...c,get:key=>key==='user'?currentUser:undefined};
    const created=await accountService.createFromMail(adminContext,7,currentUser.userId);
    expect(created.email).toBe('newbox@allowed.example');
    expect(sql.prepare('SELECT user_id FROM account').get().user_id).toBe(currentUser.userId);
  });
  it.each(['type=1','status=0','is_del=1','user_id=10','account_id=1'])('rejects ineligible mail: %s',async field=>{
    sql.exec('UPDATE email SET '+field);
    await expect(accountService.createFromMail(c,7,10)).rejects.toMatchObject({code:409});
    expect(sql.prepare('SELECT count(*) n FROM account').get().n).toBe(0);
  });
  it('enforces allowed domains, quota and CAPTCHA before creating',async()=>{
    role.availDomain='blocked.example';
    await expect(accountService.createFromMail(c,7,10)).rejects.toMatchObject({code:403});
    role.availDomain='allowed.example';
    mailbox(5,10,'old@allowed.example');
    role.accountCount=1;
    await expect(accountService.createFromMail(c,7,10)).rejects.toMatchObject({code:403});
    role.accountCount=2;
    settings.addEmailVerify=0;
    const verify=vi.spyOn(turnstileService,'verify').mockResolvedValue(undefined);
    expect(await accountService.createFromMail(c,7,10)).toEqual({requiresVerification:true});
    expect(sql.prepare('SELECT count(*) n FROM account').get().n).toBe(1);
    await accountService.createFromMail(c,7,10,'proof');
    expect(verify).toHaveBeenCalledWith(c,'proof');
  });
});
const signingSecret = 'whsec_' + Buffer.from('local-signature-test-key-32-bytes!').toString('base64');
function signed(payload, seconds = Math.floor(Date.now() / 1000)) {
  const id = 'msg_fixture', timestamp = String(seconds);
  return { id, timestamp, signature: 'v1,' + createHmac('sha256', Buffer.from(signingSecret.slice(6), 'base64')).update(`${id}.${timestamp}.${payload}`).digest('base64') };
}
beforeEach(() => {
  sql = new DatabaseSync(':memory:'); values = new Map();
  sql.exec(`CREATE TABLE account (account_id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    name TEXT NOT NULL DEFAULT '', status INTEGER NOT NULL DEFAULT 0, latest_email_time TEXT, create_time TEXT DEFAULT CURRENT_TIMESTAMP,
    user_id INTEGER NOT NULL, all_receive INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, is_del INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE attachments(att_id INTEGER PRIMARY KEY, account_id INTEGER, user_id INTEGER, email_id INTEGER, key TEXT,status TEXT DEFAULT '0');`);
  // Real entity column names ensure queries fail if a fix uses an incomplete or incorrect schema.
  const columns = getTableConfig(emailTable).columns.map(column => `${column.name} ${column.getSQLType()}${column.primary ? ' PRIMARY KEY' : ''}`);
  sql.exec('CREATE TABLE email (' + columns.join(',') + ')');
  const db = d1(sql);
  c = { env: { db, admin: 'admin@allowed.example', jwt_secret: 'security-test-key-with-sufficient-length', kv: {
    get: async (key, options) => { const value = values.get(key); return value === undefined ? null : options?.type === 'json' ? JSON.parse(value) : value; },
    put: async (key, value) => { values.set(key, value); }, delete: async key => { values.delete(key); },
  } } };
  c = context();
  settings = { addEmail: 0, manyEmail: 0, addEmailVerify: 1, addVerifyCount: 3, minEmailPrefix: 3,
    emailPrefixFilter: [], emailKeywordBlacklist: [], domainList: ['@allowed.example', '@blocked.example'] };
  role = { accountCount: 10, availDomain: 'allowed.example' };
  currentUser = { userId: 10, email: 'user10@allowed.example', type: 2, status: 0, isDel: 0 };
  vi.spyOn(settingService, 'query').mockImplementation(async () => settings);
  vi.spyOn(userService, 'selectById').mockImplementation(async () => currentUser);
  vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue(undefined);
  vi.spyOn(roleService, 'selectById').mockImplementation(async () => role);
  vi.spyOn(permService, 'userPermKeys').mockResolvedValue([]);
  vi.spyOn(subWorkerService, 'syncAll').mockResolvedValue(undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); sql.close(); });

describe.skipIf(!DatabaseSync)('D1 parameter budget', () => {
  const ids = Array.from({length: 500}, (_, i) => i + 1);
  beforeEach(() => {
    sql.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<501)
      INSERT INTO email(email_id,user_id,unread,is_del) SELECT i,CASE WHEN i=100 THEN 20 ELSE 10 END,0,0 FROM n;`);
  });
  it('reports the D1 cause without recording SQL or parameter values', () => {
    const err = new Error('Failed query: SELECT private_data', {cause:new Error('D1_ERROR: too many SQL variables')});
    err.stack = 'private data\n at Object.read (index.js:111:7)';
    err.cause.stack = 'D1_ERROR: too many SQL variables\n at cloudflare-internal:d1-api:191:19';
    expect(d1Diagnostic(err)).toEqual({message:'D1 parameter-limit',frames:['index.js:111:7','cloudflare-internal:d1-api:191:19']});
    expect(d1Diagnostic(new Error('other'))).toBeNull();
  });
  it.each(['read','write'])('distinguishes a daily D1 %s limit from a busy database',async kind=>{
    const err = new Error('Failed query: SELECT private_data', {cause:new Error("D1_ERROR: Your account has exceeded D1's free tier daily row "+kind+" limit.")});
    expect(d1Diagnostic(err).message).toBe('D1 daily-'+kind+'-limit');
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    vi.spyOn(loginService,'login').mockRejectedValue(err);
    const response=await worker.fetch(new Request('https://local.test/api/login',{method:'POST',body:'{}',headers:{'Content-Type':'application/json'}}),c.env,{});
    const data=await response.json();
    expect(data.code).toBe(503);
    expect(data.message).toContain(kind==='write'?'写入额度':'读取额度');
    expect(data.message).toContain('UTC 00:00');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private_data');
  });
  it.each([1, 50, 51, 98, 99, 100, 500])('marks %i IDs in one statement, skips foreign and already read mail', async size => {
    const prepare = vi.spyOn(c.env.db, 'prepare');
    const selected = ids.slice(0, size);
    await emailService.read(c, {emailIds:[...selected, '1', true, null, '501.0', -1, [501]]}, 10);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(sql.prepare('SELECT email_id FROM email WHERE unread=1 ORDER BY email_id').all().map(x=>x.email_id))
      .toEqual(selected.filter(id => id !== 100));
    await emailService.read(c, {emailIds:selected}, 10);
    expect(sql.prepare('SELECT changes() n').get().n).toBe(0);
  });
  it('ignores malformed and empty read requests', async () => {
    const prepare = vi.spyOn(c.env.db, 'prepare');
    for (const emailIds of [null, [], '1', [true, '1.1', [1], {}, 0]]) await emailService.read(c,{emailIds},10);
    expect(prepare).not.toHaveBeenCalled();
  });
  it('scopes both delete modes and associated stars to owned IDs', async () => {
    sql.exec('CREATE TABLE star(email_id INTEGER); INSERT INTO star SELECT email_id FROM email');
    settings.syncDelete = 1;
    await emailService.delete(c,{emailIds:ids.join(',')},10);
    expect(sql.prepare('SELECT count(*) n FROM email WHERE is_del=1').get().n).toBe(499);
    settings.syncDelete = 0;
    await emailService.delete(c,{emailIds:ids.join(',')},10);
    for (const table of ['email','star']) {
      expect(sql.prepare('SELECT email_id FROM '+table+' ORDER BY email_id').all().map(x=>x.email_id)).toEqual([100,501]);
    }
  });
  it('handles large user selections without affecting other users', async () => {
    sql.exec('CREATE TABLE user(user_id INTEGER PRIMARY KEY, is_del INTEGER,status INTEGER); INSERT INTO user SELECT email_id,1,1 FROM email');
    await userService.batchRestore(c,{userIds:ids});
    expect(sql.prepare('SELECT count(*) n FROM user WHERE is_del=0 AND status=0').get().n).toBe(500);
    expect(sql.prepare('SELECT status FROM user WHERE user_id=501').get().status).toBe(1);
  });
  it.each(['INTEGER','TEXT'])('batches attachments atomically and looks up exact keys with %s status', async statusType => {
    const columns = getTableConfig(attachmentTable).columns.map(col => col.name+' '+(col.name==='status'?statusType:col.getSQLType())+(col.primary?' PRIMARY KEY':''));
    sql.exec('DROP TABLE attachments; CREATE TABLE attachments ('+columns.join(',')+', UNIQUE(key))');
    const rows = ids.slice(0,121).map(id=>({key:"attachments/it's-"+id,filename:'test.png',mimeType:'image/png'}));
    await expect(attService.saveArticleAtt(c,[...rows, {...rows[0]}],10,1,1)).rejects.toThrow(/UNIQUE/);
    expect(sql.prepare('SELECT count(*) n FROM attachments').get().n).toBe(0);
    await attService.saveArticleAtt(c, rows,10,1,1);
    expect(await attService.selectOneByKeys(c,rows.slice(1).map(x=>x.key))).toHaveLength(120);
  });
});

describe.skipIf(!DatabaseSync)('Outbound sender identity', () => {
  let render, deliver;
  const params = () => ({ accountId: 1, name: 'Sender', receiveEmail: ['recipient@external.example'],
    text: 'test', content: '<p>test</p>', subject: 'test', attachments: [],
    from: 'forged@outside.invalid', sendEmail: 'forged@outside.invalid' });
  beforeEach(() => {
    settings.send = 0;
    settings.domainList = ['@allowed.example'];
    settings.queenTokens = { 'allowed.example': 'local-test-token' };
    settings.resendTokens = {};
    role.sendType = 'count'; role.sendCount = 0; currentUser.sendCount = 0;
    c.req.url = 'https://local.example/api/email/send';
    render = vi.spyOn(attService, 'toImageUrlHtml').mockResolvedValue({ imageDataList: [], html: '<p>test</p>' });
    vi.spyOn(attService, 'selectByEmailIds').mockResolvedValue([]);
    deliver = vi.spyOn(queenSmtpService, 'send').mockResolvedValue({ ids: ['local-test'], failed: [] });
  });
  it.each(['foreign', 'missing', 'deleted', 'removed-domain'])('rejects %s sender before processing or delivery', async kind => {
    role.availDomain = '';
    if (kind !== 'missing') mailbox(1, kind === 'foreign' ? 20 : 10,
      kind === 'removed-domain' ? 'sender@removed.example' : 'sender@allowed.example', kind === 'deleted' ? 1 : 0);
    await expect(emailService.send(c, params(), 10)).rejects.toMatchObject({ name: 'BizError' });
    expect(render).not.toHaveBeenCalled(); expect(deliver).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT COUNT(*) AS count FROM email').get().count).toBe(0);
  });
  it('still enforces the role domain permission', async () => {
    mailbox(1, 10, 'sender@allowed.example'); role.availDomain = 'different.example';
    await expect(emailService.send(c, params(), 10)).rejects.toMatchObject({ code: 403 });
    expect(deliver).not.toHaveBeenCalled();
  });
  it('ignores supplied From addresses and strips display-name control characters', async () => {
    mailbox(1, 10, 'sender@allowed.example');
    await emailService.send(c, { ...params(), name: 'Sender\r\nBcc: other\u0000' }, 10);
    expect(deliver).toHaveBeenCalledWith('local-test-token', expect.objectContaining({
      from: 'sender@allowed.example', fromName: 'Sender  Bcc: other',
    }));
    expect(sql.prepare('SELECT send_email FROM email').get().send_email).toBe('sender@allowed.example');
  });
  it('quotes and escapes Resend display names while retaining the owned sender', async () => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.resendTokens = { 'allowed.example': 're_local_test' };
    const send = vi.spyOn(Resend.prototype, 'post').mockResolvedValue({ data: { id: 'local-test' }, error: null });
    await emailService.send(c, { ...params(), name: 'Example "Team" \\ <forged@outside.invalid>\r\n' }, 10);
    expect(send).toHaveBeenCalledWith('/emails', expect.objectContaining({
      from: '"Example \\"Team\\" \\\\ <forged@outside.invalid>" <sender@allowed.example>',
    }), expect.anything());
    expect(deliver).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT send_email FROM email').get().send_email).toBe('sender@allowed.example');
  });
  it('uses SendFlare with the owned sender and persists a provider-specific delivery ID', async () => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.sendflareTokens = { 'allowed.example': 'local-flare-token' };
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ success: true, data: { emilId: 'flare-one' } }));
    await emailService.send(c, params(), 10);
    expect(JSON.parse(request.mock.calls[0][1].body).from).toBe('sender@allowed.example');
    expect(sql.prepare('SELECT send_email,resend_email_id FROM email').get()).toEqual({send_email:'sender@allowed.example',resend_email_id:'sendflare:flare-one'});
    expect(deliver).not.toHaveBeenCalled();
  });
  it('passes CC and BCC to Resend and stores them on the sender copy', async () => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.resendTokens = { 'allowed.example': 're_local_test' };
    const send = vi.spyOn(Resend.prototype, 'post').mockResolvedValue({ data: { id: 'local-cc' }, error: null });
    const cc = ['copy@external.example'], bcc = ['hidden@external.example'];
    await emailService.send(c, { ...params(), cc, bcc }, 10);
    expect(send).toHaveBeenCalledWith('/emails', expect.objectContaining({ to: params().receiveEmail, cc, bcc }), expect.anything());
    const row = sql.prepare('SELECT cc,bcc FROM email').get();
    expect(JSON.parse(row.cc)).toEqual(cc);
    expect(JSON.parse(row.bcc)).toEqual(bcc);
  });
  it('passes CC and BCC through SendFlare', async () => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.sendflareTokens = { 'allowed.example': 'local-flare-token' };
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ success: true, data: { emilId: 'flare-cc' } }));
    await emailService.send(c, { ...params(), cc: ['copy@external.example'], bcc: ['hidden@external.example'] }, 10);
    expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({
      cc: ['copy@external.example'], bcc: ['hidden@external.example'],
    });
  });
  it('routes a reply through SMTPDog using the owned sender and persists the queued id', async () => {
    mailbox(1, 10, 'sender@allowed.example');
    await c.env.kv.put('integration:smtpdog:tokens',JSON.stringify({'allowed.example':'local-key'}));
    settings.sendProviders={'allowed.example':'smtpdog'};
    vi.spyOn(emailService,'selectById').mockResolvedValue({messageId:'<local-id>'});
    const request = vi.fn(async()=>Response.json({status:'queued',message_id:'fixture-message'},{status:202}));
    vi.stubGlobal('fetch',request);
    await emailService.send(c,{...params(),sendType:'reply',emailId:123},10);
    expect(request).toHaveBeenCalledTimes(1);
    const [url,options]=request.mock.calls[0];
    expect(url).toBe('https://api.smtpdog.com/v1/mail/send');
    expect(options).toMatchObject({method:'POST',redirect:'manual',headers:{Authorization:'Bearer local-key'}});
    expect(JSON.parse(options.body)).toEqual({from:'"Sender" <sender@allowed.example>',to:'recipient@external.example',subject:'test',text:'test',html:'<p>test</p>'});
    expect(sql.prepare('SELECT resend_email_id FROM email').get().resend_email_id).toBe('smtpdog:fixture-message');
    expect(deliver).not.toHaveBeenCalled();
  });
  it.each([
    [{cc:['other@external.example']},'smtpDogRecipientLimit'],
    [{bcc:['hidden@external.example']},'smtpDogRecipientLimit'],
    [{receiveEmail:['a@external.example','b@external.example']},'smtpDogRecipientLimit'],
    [{attachments:[{filename:'demo.txt',content:'SGk=',size:2}]},'smtpDogNoAttachment'],
    [{subject:' '},'smtpDogMessageRequired'],
    [{name:'x'.repeat(101)},'smtpDogNameLimit'],
  ])('rejects unsupported SMTPDog options without sending or saving %#',async(extra,key)=>{
    mailbox(1, 10, 'sender@allowed.example');
    settings.queenTokens={};
    await c.env.kv.put('integration:smtpdog:tokens',JSON.stringify({'allowed.example':'local-key'}));
    const request=vi.fn();
    vi.stubGlobal('fetch',request);
    await expect(emailService.send(c,{...params(),...extra},10)).rejects.toMatchObject({code:400,translationKey:key});
    expect(request).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT COUNT(*) n FROM email').get().n).toBe(0);
  });
  it('sends inline SMTPDog images as individual image links without file parts', async () => {
    mailbox(1, 10, 'sender@allowed.example');
    settings.queenTokens = {};
    await c.env.kv.put('integration:smtpdog:tokens',JSON.stringify({'allowed.example':'fixture-key'}));
    const image = {key:'attachments/'+'a'.repeat(32),contentId:'pic',content:'AAAA',size:3,filename:'pic.png',mimeType:'image/png'};
    render.mockResolvedValue({imageDataList:[image],html:'<p><img src="cid:pic"></p>'});
    vi.spyOn(attService,'saveArticleAtt').mockResolvedValue(undefined);
    const request = vi.fn(async()=>Response.json({status:'queued',message_id:'inline-id'},{status:202}));
    vi.stubGlobal('fetch',request);
    await emailService.send(c,params(),10);
    const body=JSON.parse(request.mock.calls[0][1].body);
    expect(body.html).toContain('https://local.example/api/attachment/sent/');
    expect(body.html).not.toMatch(/cid:|attachments\/|access=/);
    expect(body).not.toHaveProperty('attachments');
  });
  it('sends through the Cloudflare binding only for the selected domain and persists its message ID', async () => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.resendTokens = {}; settings.sendflareTokens = {};
    settings.sendProviders = { 'allowed.example': 'cloudflare' };
    const send = vi.fn().mockResolvedValue({ messageId: 'cf-message-1' });
    c.env.EMAIL = { send };
    vi.spyOn(attService, 'saveSendAtt').mockResolvedValue(undefined);
    const attachment = { content: 'SGVsbG8=', filename: 'hello.txt', size: 5, contentType: 'text/plain' };
    const cc = ['copy@external.example'], bcc = ['hidden@external.example'];
    await emailService.send(c, { ...params(), cc, bcc, attachments: [attachment] }, 10);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      from: { email: 'sender@allowed.example', name: 'Sender' },
      to: ['recipient@external.example'], cc, bcc,
      attachments: [{ content: 'SGVsbG8=', filename: 'hello.txt', type: 'text/plain', disposition: 'attachment' }],
    }));
    expect(sql.prepare('SELECT send_email,resend_email_id,bcc FROM email').get()).toEqual({
      send_email: 'sender@allowed.example', resend_email_id: 'cloudflare:cf-message-1', bcc: JSON.stringify(bcc),
    });
  });
  it('enforces Cloudflare’s 50-recipient limit before calling the binding', async () => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.resendTokens = {}; settings.sendflareTokens = {};
    settings.sendProviders = { 'allowed.example': 'cloudflare' };
    const send = vi.fn(); c.env.EMAIL = { send };
    const recipients = Array.from({ length: 51 }, (_, index) => `r${index}@external.example`);
    await expect(emailService.send(c, { ...params(), receiveEmail: recipients }, 10))
      .rejects.toMatchObject({ code: 400, message: expect.stringContaining('50') });
    expect(send).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT COUNT(*) AS count FROM email').get().count).toBe(0);
  });
  it('refuses CC/BCC when QueenSMTP is the selected provider', async () => {
    mailbox(1, 10, 'sender@allowed.example');
    await expect(emailService.send(c, { ...params(), cc: ['copy@external.example'] }, 10))
      .rejects.toMatchObject({ code: 400, message: expect.stringContaining('QueenSMTP') });
    expect(deliver).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT COUNT(*) AS count FROM email').get().count).toBe(0);
  });
  it('keeps BCC only on the sender copy for internal deliveries', async () => {
    mailbox(1, 10, 'sender@allowed.example');
    mailbox(2, 20, 'to@allowed.example');
    mailbox(3, 30, 'copy@allowed.example');
    mailbox(4, 40, 'hidden@allowed.example');
    vi.spyOn(roleService, 'selectByUserIds').mockResolvedValue([20, 30, 40].map(userId => ({
      ...role, userId, userEmail: `user${userId}@allowed.example`, banEmail: '', availDomain: 'allowed.example',
    })));
    await emailService.send(c, { ...params(), receiveEmail: ['to@allowed.example'], cc: ['copy@allowed.example'], bcc: ['hidden@allowed.example'] }, 10);
    const rows = sql.prepare('SELECT user_id,to_email,cc,bcc FROM email ORDER BY email_id').all();
    expect(rows).toHaveLength(4);
    expect(JSON.parse(rows[0].bcc)).toEqual(['hidden@allowed.example']);
    expect(rows.slice(1).every(row => JSON.parse(row.bcc).length === 0)).toBe(true);
    expect(rows.slice(1).map(row => row.to_email)).toEqual(['to@allowed.example', 'copy@allowed.example', 'hidden@allowed.example']);
    expect(deliver).not.toHaveBeenCalled();
  });
  it.each([
    [{ success: true, code: 0, data: [{ emailId: 'first' }, { emailId: 'second' }] }, 'sendflare:first,second'],
    [{ success: true, code: 0, requestId: 'batch-receipt', data: null }, 'sendflare:request:batch-receipt'],
  ])('persists an accepted two-recipient send exactly once, including a request receipt: %j', async (response, expectedId) => {
    mailbox(1, 10, 'sender@allowed.example'); settings.queenTokens = {};
    settings.sendflareTokens = { 'allowed.example': 'local-flare-token' };
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(response));
    const recipients = ['first@external.example', 'second@external.example'];
    const result = await emailService.send(c, { ...params(), receiveEmail: recipients }, 10);
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe('https://api.sendflare.com/v1/batchSend');
    expect(JSON.parse(request.mock.calls[0][1].body).to).toEqual(recipients);
    const row = sql.prepare('SELECT send_email,resend_email_id,recipient,status FROM email').get();
    expect(row.send_email).toBe('sender@allowed.example');
    expect(row.resend_email_id).toBe(expectedId);
    expect(JSON.parse(row.recipient).map(item => item.address)).toEqual(recipients);
    expect(row.status).toBe(1);
    expect(result).toHaveLength(1);
    expect(sql.prepare('SELECT COUNT(*) AS count FROM email').get().count).toBe(1);
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe.skipIf(!DatabaseSync)('Mailbox ownership and availability', () => {
  it('uses address keywords for new mailboxes and ignores the retired prefix filter', async () => {
    settings.emailPrefixFilter = ['legacy'];
    const legacyName = await accountService.add(c,{email:'legacy@allowed.example'},10);
    expect(legacyName.email).toBe('legacy@allowed.example');

    settings.emailKeywordBlacklist = ['BLOCK'];
    await expect(accountService.add(c,{email:'new-blocked@allowed.example'},10)).rejects.toThrow();
    expect(sql.prepare("SELECT count(*) AS count FROM account WHERE email='new-blocked@allowed.example'").get().count).toBe(0);
  });
  it.each(['new', 'restore', 'reclaim', 'mixed'])('atomically enforces the last quota slot for concurrent %s writes', async mode => {
    for (let id = 1; id <= 9; id++) mailbox(id, 10, `existing${id}@allowed.example`);
    const candidates = Array.from({ length: 6 }, (_, index) => {
      const kind = mode === 'mixed' ? ['new', 'restore', 'reclaim'][index % 3] : mode;
      const address = `quota${index}@allowed.example`;
      if (kind !== 'new') mailbox(100 + index, kind === 'restore' ? 10 : 20, address, 1);
      return { email: address };
    });
    // Force every request past the old COUNT check before ANY request can write.
    // This deterministically reproduces the TOCTOU interleaving from the report.
    const lookup = accountService.selectByEmailIncludeDel.bind(accountService);
    let entered = 0, release;
    const barrier = new Promise(resolve => { release = resolve; });
    vi.spyOn(accountService, 'selectByEmailIncludeDel').mockImplementation(async (...args) => {
      const row = await lookup(...args);
      if (++entered === candidates.length) release();
      await barrier;
      return row;
    });
    const results = await Promise.allSettled(candidates.map(params => accountService.add(c, params, 10)));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter(result => result.status === 'rejected');
    expect(rejected).toHaveLength(5);
    for (const result of rejected) expect(result.reason.code).toBe(403);
    expect(await accountService.countUserAccount(c, 10)).toBe(10);
    // A denied reclaim must leave the old owner's deleted address untouched.
    for (let index = 0; index < results.length; index++) {
      if (results[index].status === 'rejected') {
        const old = sql.prepare('SELECT email, is_del FROM account WHERE account_id = ?').get(100 + index);
        if (old) expect(old).toEqual({ email: candidates[index].email, is_del: 1 });
      }
    }
  });
  it.each(['admin', 'unlimited'])('retains %s quota exemptions in atomic writes', async mode => {
    role.accountCount = mode === 'unlimited' ? 0 : 1;
    if (mode === 'admin') currentUser.email = c.env.admin;
    mailbox(1, 10, 'existing@allowed.example');
    const results = await Promise.all([2, 3, 4].map(id => accountService.add(c, { email: `unlimited${id}@allowed.example` }, 10)));
    expect(results).toHaveLength(3);
    expect(await accountService.countUserAccount(c, 10)).toBe(4);
  });
  it('creates an independent mailbox when another user reclaims a deleted address, preserving old mail and attachments', async () => {
    mailbox(1, 20, 'reused@allowed.example', 1); mail(1, 1, 20); mail(2, 1, 20, 1);
    sql.prepare('INSERT INTO attachments(att_id,account_id,user_id) VALUES (1, 1, 20)').run();
    const fresh = await accountService.add(c, { email: 'reused@allowed.example' }, 10);
    expect(fresh.accountId).not.toBe(1); expect(fresh.userId).toBe(10);
    expect(sql.prepare('SELECT user_id, is_del FROM email ORDER BY email_id').all()).toEqual([{ user_id: 20, is_del: 0 }, { user_id: 20, is_del: 1 }]);
    expect(sql.prepare('SELECT user_id, account_id FROM attachments').get()).toEqual({ user_id: 20, account_id: 1 });
    await expect(emailService.content(c, { emailId: 1 }, 10)).rejects.toMatchObject({ code: 404 });
    expect(await emailService.content(context(20), { emailId: 1 }, 20)).toMatchObject({ text: 'private' });
  });
  it('restores the original owner without resurrecting individually deleted mail', async () => {
    mailbox(1, 10, 'restore@allowed.example', 1); mail(1, 1, 10, 1);
    expect((await accountService.add(c, { email: 'restore@allowed.example' }, 10)).accountId).toBe(1);
    expect(sql.prepare('SELECT is_del FROM email').get().is_del).toBe(1);
  });
  it('never reassigns another user primary login identity, even after deletion', async () => {
    mailbox(1, 20, 'primary@allowed.example', 1); mail(1, 1, 20);
    userService.selectByEmailIncludeDel.mockResolvedValue({ userId: 20, email: 'primary@allowed.example', isDel: 1 });
    await expect(accountService.add(c, { email: 'primary@allowed.example' }, 10)).rejects.toMatchObject({ name: 'BizError' });
    expect(sql.prepare('SELECT email, user_id FROM account').get()).toEqual({ email: 'primary@allowed.example', user_id: 20 });
  });
  it.each([0, 1])('enforces domain permission before examining existing/deleted records (deleted=%i)', async deleted => {
    mailbox(1, 20, 'blocked@blocked.example', deleted);
    const lookup = vi.spyOn(accountService, 'selectByEmailIncludeDel');
    await expect(accountService.add(c, { email: 'blocked@blocked.example' }, 10)).rejects.toMatchObject({ code: 403 });
    expect(lookup).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT user_id, is_del FROM account').get()).toEqual({ user_id: 20, is_del: deleted });
  });
  it('enforces quota and CAPTCHA before restoring a deleted address', async () => {
    mailbox(1, 10, 'active@allowed.example'); mailbox(2, 20, 'reused@allowed.example', 1);
    role.accountCount = 1;
    await expect(accountService.add(c, { email: 'reused@allowed.example' }, 10)).rejects.toMatchObject({ code: 403 });
    role.accountCount = 10; settings.addEmailVerify = 0;
    vi.spyOn(turnstileService, 'verify').mockRejectedValue(new Error('captcha-required'));
    await expect(accountService.add(c, { email: 'reused@allowed.example' }, 10)).rejects.toThrow('captcha-required');
    expect(sql.prepare('SELECT user_id FROM account WHERE account_id=2').get().user_id).toBe(20);
  });
  it('permits only one successful claimant during competing address reuse', async () => {
    mailbox(1, 20, 'race@allowed.example', 1);
    const results = await Promise.allSettled([accountService.add(c, { email: 'race@allowed.example' }, 10), accountService.add(context(11), { email: 'race@allowed.example' }, 11)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(sql.prepare("SELECT count(*) AS count FROM account WHERE email='race@allowed.example' AND is_del=0").get().count).toBe(1);
  });
  it('does not restore an archived address when the old owner races a new claimant', async () => {
    mailbox(1, 20, 'race@allowed.example', 1); mail(1, 1, 20);
    const results = await Promise.allSettled([accountService.add(c, { email: 'race@allowed.example' }, 10), accountService.add(context(20), { email: 'race@allowed.example' }, 20)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(sql.prepare("SELECT count(*) AS count FROM account WHERE email LIKE 'retired:%' AND is_del=0").get().count).toBe(0);
    expect(sql.prepare('SELECT user_id FROM email').get().user_id).toBe(20);
  });
  it('returns the same content error and empty latest response for foreign and missing IDs', async () => {
    mailbox(1, 20, 'foreign@allowed.example'); mail(1, 1, 20);
    const errors = [];
    for (const emailId of [1, 999999]) { try { await emailService.content(c, { emailId }, 10); } catch (error) { errors.push({ code: error.code, message: error.message }); } }
    expect(errors[0]).toEqual(errors[1]);
    for (const accountId of [1, 999999]) {
      expect(await emailService.latest(c, { accountId, emailId: 0, allReceive: 1 }, 10)).toEqual([]);
      expect(await accountService.setAllReceive(c, { accountId }, 10)).toBeUndefined();
    }
    expect(subWorkerService.syncAll).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT all_receive FROM account').get().all_receive).toBe(0);
  });
  it('still allows owners to toggle their default receiving mailbox', async () => {
    mailbox(1, 10, 'own@allowed.example');
    await accountService.setAllReceive(c, { accountId: 1 }, 10);
    expect(sql.prepare('SELECT all_receive FROM account').get().all_receive).toBe(1);
  });
  it('keeps at most one default receiving mailbox under concurrent updates', async () => {
    mailbox(1, 10, 'one@allowed.example'); mailbox(2, 10, 'two@allowed.example'); mailbox(3, 10, 'three@allowed.example');
    await Promise.all([
      accountService.setAllReceive(c, { accountId: 1 }, 10),
      accountService.setAllReceive(c, { accountId: 2 }, 10),
      accountService.setAllReceive(c, { accountId: 3 }, 10),
    ]);
    expect(sql.prepare('SELECT SUM(all_receive) AS count FROM account WHERE user_id=10').get().count).toBe(1);
  });
  it('filters foreign mail in the query while preserving explicit all-mail permission', async () => {
    mailbox(1, 20, 'foreign@allowed.example'); mail(1, 1, 20);
    await expect(emailService.content(c, { emailId: 1 }, 10)).rejects.toMatchObject({ code: 404 });
    permService.userPermKeys.mockResolvedValue(['all-email:query']);
    expect(await emailService.content(c, { emailId: 1 }, 10)).toMatchObject({ text: 'private' });
  });
  it('does not disclose foreign versus missing accounts through list or deletion', async () => {
    mailbox(1, 20, 'foreign@allowed.example');
    for (const accountId of [1, 99999]) {
      expect(await emailService.list(c, { accountId, size: 20, type: 0 }, 10)).toMatchObject({ list: [], total: 0 });
      await expect(accountService.delete(c, { accountId }, 10)).rejects.toMatchObject({ code: 404 });
    }
  });
});

describe('State-changing request origin checks', () => {
  it('accepts same-origin, configured extension and non-browser requests while rejecting foreign origins', () => {
    const make = headers => new Request('https://mail.example/api/account/delete', { method: 'DELETE', headers });
    expect(trustedStateChangeOrigin(make({ Origin: 'https://mail.example' }))).toBe(true);
    expect(trustedStateChangeOrigin(make({ Origin: 'https://evil.example' }))).toBe(false);
    expect(trustedStateChangeOrigin(make({ Origin: 'chrome-extension://abc' }), 'chrome-extension://abc')).toBe(true);
    expect(trustedStateChangeOrigin(make({ Referer: 'https://evil.example/page' }))).toBe(false);
    expect(trustedStateChangeOrigin(make({ Referer: 'https://mail.example/page' }))).toBe(true);
    expect(trustedStateChangeOrigin(make({}))).toBe(true);
    expect(trustedStateChangeOrigin(make({ Origin: 'null' }))).toBe(false);
  });
});

describe.skipIf(!DatabaseSync)('Public initialization throttling', () => {
  it('limits repeated initialization requests per Cloudflare client IP', async () => {
    const initialize = vi.spyOn(dbInit, 'init').mockResolvedValue(new Response('ok'));
    const request = () => worker.fetch(new Request('https://local.test/api/init/placeholder', {
      headers: { 'CF-Connecting-IP': '192.0.2.55' },
    }), c.env, {});
    for (let attempt = 0; attempt < 10; attempt++) expect((await request()).status).toBe(200);
    const limited = await request();
    expect(limited.status).toBe(429);
    expect(initialize).toHaveBeenCalledTimes(10);
  });
});

describe.skipIf(!DatabaseSync)('Atomic login throttling and credential responses', () => {
  const requestPublicToken = body => worker.fetch(new Request('https://local.test/api/public/genToken', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.10' }, body: JSON.stringify(body),
  }), c.env, {});
  it('rejects a revoked token even when an edge KV copy still lists it', async () => {
    const token = 'revoked-session-token';
    const authInfo = { tokens: [], sessions: {}, user: { userId: 10, email: 'user10@allowed.example' }, refreshTime: new Date().toISOString() };
    sessionService.add(c, authInfo, token, 'password');
    await sessionService.save(c, 10, authInfo);
    const jwt = await jwtUtils.generateToken(c, { userId: 10, token });
    await sessionService.recordRevoked(c, 10, [token]);
    const response = await worker.fetch(new Request('https://local.test/api/my/sessions', { headers: { Authorization: jwt } }), c.env, {});
    expect((await response.json()).code).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  const publicCredentials = () => ({ email: c.env.admin, password: 'fixture-password' });

  it('requires a valid login Turnstile response before looking up credentials to issue a legacy token', async () => {
    values.set(KvConst.LOGIN_VERIFICATION, '1');
    settings.secretKey = 'fixture-turnstile-key';
    const savedToken = 'fixture-existing-public-key';
    values.set(KvConst.PUBLIC_KEY, savedToken);
    const verify = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ success: true, action: 'register' }));

    const response = await requestPublicToken(publicCredentials());
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect((await response.json()).code).toBe(428);
    expect(verify).not.toHaveBeenCalled();
    const invalid = await requestPublicToken({ ...publicCredentials(), token: 'fixture-wrong-action' });
    expect((await invalid.json()).code).toBe(400);
    expect(userService.selectByEmailIncludeDel).not.toHaveBeenCalled();
    expect(values.get(KvConst.PUBLIC_KEY)).toBe(savedToken);
  });

  it('counts password failures across both entry points in rule-based mode', async () => {
    values.set(KvConst.LOGIN_VERIFICATION, JSON.stringify({ loginVerify: 2, loginVerifyCount: 1 }));
    vi.spyOn(cryptoUtils, 'verifyPassword').mockResolvedValue(false);
    const rejected = await requestPublicToken(publicCredentials());
    expect((await rejected.json()).code).toBe(501);
    await expect(loginService.login(c, publicCredentials())).rejects.toMatchObject({ code: 428 });
    const challenged = await requestPublicToken(publicCredentials());
    expect((await challenged.json()).code).toBe(428);
    expect(userService.selectByEmailIncludeDel).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('issues the legacy token after required checks, with Turnstile enabled = %s', async enabled => {
    values.set(KvConst.LOGIN_VERIFICATION, enabled ? '1' : '0');
    const turnstile = vi.spyOn(turnstileService, 'verify').mockResolvedValue();
    vi.mocked(userService.selectByEmailIncludeDel).mockResolvedValue({ ...currentUser, email: c.env.admin });
    vi.spyOn(cryptoUtils, 'verifyPassword').mockResolvedValue(true);
    vi.spyOn(userService, 'upgradePasswordHash').mockResolvedValue();
    const factor = { user_id: currentUser.userId };
    vi.spyOn(twoFactor, 'row').mockResolvedValue(factor);
    const consume = vi.spyOn(twoFactor, 'consume').mockResolvedValue();
    const response = await requestPublicToken({ ...publicCredentials(), code: '123456', ...(enabled ? { token: 'fixture-challenge' } : {}) });
    const result = await response.json();
    expect(result.code).toBe(200);
    expect(values.get(KvConst.PUBLIC_KEY)).toBe(result.data.token);
    expect(consume.mock.calls[0].slice(1)).toEqual([factor, '123456']);
    if (enabled) expect(turnstile.mock.calls[0].slice(1)).toEqual(['fixture-challenge', 'login']);
    else expect(turnstile).not.toHaveBeenCalled();
  });
  it.each([
    ['purple', 'purple', null],
    ['#A13Fc9', 'custom', '#a13fc9'],
    ['#123456;display:none', 'indigo', null],
    [null, 'indigo', null],
  ])('renders only validated initial appearance attributes for %j', async (colorTheme, expected, custom) => {
    const attributes = {};
    vi.stubGlobal('HTMLRewriter', class {
      on(selector, handler) {
        expect(selector).toBe('html');
        handler.element({setAttribute: (name, value) => { attributes[name] = value; }});
        return this;
      }
      transform(response) { return response; }
    });
    try {
      values.set(KvConst.SETTING, JSON.stringify({colorTheme, noticeContent:'private'}));
      values.set(KvConst.LOADING_STYLE, 'wave');
      const env = {...c.env, assets: {fetch: async () => new Response('<html></html>', {
        headers: {'Content-Type':'text/html', etag:'original'}
      })}};
      const response = await worker.fetch(new Request('https://local.test/login'), env, {});
      expect(attributes).toEqual({'data-loader':'wave','data-color-theme':expected,
        ...(custom ? {style:'--xi-custom-primary:' + custom} : {})});
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.has('etag')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('protects the SPA and API responses and limits cross-origin access to configured clients', async () => {
    const env = {...c.env, CORS_ALLOWED_ORIGINS: 'https://frontend.example',
      assets: {fetch: async () => new Response('<!doctype html><title>Xi-Mail</title>', {headers: {'Content-Type': 'text/html'}})}};
    const home = await worker.fetch(new Request('https://local.test/'), env, {});
    for (const [key, value] of Object.entries({
      'Strict-Transport-Security': 'max-age=31536000', 'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    })) expect(home.headers.get(key)).toBe(value);
    expect(home.headers.get('Content-Security-Policy')).toContain("script-src 'self' https://challenges.cloudflare.com");
    const insecure = await worker.fetch(new Request('http://local.test/api/login?return=%2Finbox', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({email: 'private@example.test'}),
    }), env, {});
    expect(insecure.status).toBe(308);
    const secureUrl = new URL(insecure.headers.get('Location'));
    expect(secureUrl.protocol).toBe('https:');
    expect(secureUrl.pathname).toBe('/api/login');
    expect(secureUrl.search).toBe('?return=%2Finbox');
    const dev = await worker.fetch(new Request('http://localhost/'), env, {});
    expect(dev.status).not.toBe(308);
    expect(dev.headers.get('Strict-Transport-Security')).toBeNull();
    for (const origin of ['https://local.test', 'https://frontend.example', 'https://frontend.example.invalid', 'null']) {
      const api = await worker.fetch(new Request('https://local.test/api/setting/clientConfig', {
        method: 'OPTIONS', headers: {Origin: origin, 'Access-Control-Request-Method': 'GET'},
      }), env, {});
      expect(api.status).toBe(204);
      expect(api.headers.get('Access-Control-Allow-Origin')).toBe(origin.endsWith('.invalid') || origin === 'null' ? null : origin);
      expect(api.headers.get('Vary')).toContain('Origin');
      expect(api.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    }
  });
  it('validates the login Turnstile action before reading the account', async () => {
    settings.siteKey = 'fixture-site-key';
    settings.secretKey = ['fixture', 'turnstile', 'secret'].join('-');
    values.set(KvConst.LOGIN_VERIFICATION, '1');
    const lookup = vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue(undefined);
    const verify = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({success: false}))
      .mockResolvedValueOnce(Response.json({success: true, action: 'register'}))
      .mockResolvedValueOnce(Response.json({success: true, action: 'login'}));
    const credentials = {email: 'target@allowed.example', password: ['fixture', 'password'].join('-')};
    try {
      await expect(loginService.login(c, credentials)).rejects.toMatchObject({code: 428});
      expect(verify).not.toHaveBeenCalled();
      for (const token of ['rejected-fixture', 'registration-fixture']) {
        await expect(loginService.login(c, {...credentials, token})).rejects.toMatchObject({code: 400});
      }
      expect(lookup).not.toHaveBeenCalled();
      await expect(loginService.login(c, {...credentials, token: 'login-fixture'})).rejects.toBeDefined();
      expect(lookup).toHaveBeenCalledExactlyOnceWith(c, credentials.email);
    } finally {
      verify.mockRestore();
    }
  });
  it('requires Turnstile only after the configured IP failure threshold is reached', async () => {
    values.set(KvConst.LOGIN_VERIFICATION, JSON.stringify({loginVerify:2,loginVerifyCount:3}));
    const lookup = vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue(undefined);
    const verify = vi.spyOn(turnstileService, 'verify').mockResolvedValue();
    const credentials = {email: 'target@allowed.example', password: 'synthetic-password'};
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(loginService.login(c, credentials)).rejects.not.toMatchObject({code: 428});
    }
    await expect(loginService.login(c, credentials)).rejects.toMatchObject({code: 428});
    expect(lookup).toHaveBeenCalledTimes(3);
    expect(verify).not.toHaveBeenCalled();
    await expect(loginService.login(c, {...credentials, token:'captcha-fixture'})).rejects.not.toMatchObject({code: 428});
    expect(verify).toHaveBeenCalledExactlyOnceWith(c, 'captcha-fixture', 'login');
    await expect(loginService.login(context(10, '192.0.2.11'), credentials)).rejects.not.toMatchObject({code: 428});
    const bucket = await rateLimit.key('login-failure-ip', '192.0.2.10');
    sql.prepare('UPDATE security_rate_limit SET expires_at = 0 WHERE bucket = ?').run(bucket);
    await expect(loginService.login(c, credentials)).rejects.not.toMatchObject({code: 428});
    expect(lookup).toHaveBeenCalledTimes(6);
  });
  it('revokes the current session on logout and prevents caching mail responses', async () => {
    const token = 'local-session-id';
    const jwt = await jwtUtils.generateToken(c, {userId: currentUser.userId, token});
    c.req.header = () => undefined;
    const auth = {user: currentUser, tokens: [], refreshTime: new Date().toISOString()};
    sessionService.add(c, auth, token, 'password');
    await sessionService.save(c, currentUser.userId, auth);
    vi.spyOn(emailService, 'list').mockResolvedValue({list: []});
    vi.spyOn(emailService, 'content').mockResolvedValue({text: 'Local mail fixture'});
    const request = (path, method = 'GET') => worker.fetch(new Request('https://local.test/api' + path, {
      method, headers: {Authorization: jwt},
    }), c.env, {});
    for (const path of ['/email/list', '/email/content?emailId=1']) {
      const response = await request(path);
      expect((await response.json()).code).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    expect((await (await request('/logout', 'DELETE')).json()).code).toBe(200);
    const loggedOut = await request('/email/list');
    expect((await loggedOut.json()).code).toBe(401);
    expect(loggedOut.headers.get('Cache-Control')).toBe('no-store');
  });
  it('applies an account cooldown across different IPs without blocking other accounts', async () => {
    const lookup = vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue(undefined);
    const verify = vi.spyOn(cryptoUtils, 'verifyPassword').mockResolvedValue(false);
    const credentials = {email: 'target@allowed.example', password: ['fixture', 'password'].join('-')};
    for (let index = 1; index <= 20; index++) {
      const client = {...c, req: {header: () => `192.0.2.${index}`}};
      await expect(loginService.login(client, credentials)).rejects.toBeDefined();
    }
    const next = {...c, req: {header: () => '192.0.2.21'}};
    await expect(loginService.login(next, {...credentials, email: ' TARGET@ALLOWED.EXAMPLE '})).rejects.toMatchObject({code: 429});
    expect(verify).toHaveBeenCalledTimes(20);
    await expect(loginService.login(next, {...credentials, email: 'another@allowed.example'})).rejects.toBeDefined();
    expect(lookup).toHaveBeenCalledTimes(21);
  });
  it('limits password spraying by counting failed credentials across different accounts per IP', async () => {
    const lookup = vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue(undefined);
    vi.spyOn(cryptoUtils, 'verifyPassword').mockResolvedValue(false);
    const client = {...c, req: {header: name => name === 'CF-Connecting-IP' ? '192.0.2.222' : undefined}};
    for (let index = 0; index < 20; index++) {
      await expect(loginService.login(client, {email: `spray-${index}@allowed.example`, password: 'incorrect'}))
        .rejects.toMatchObject({code: 501});
    }
    await expect(loginService.login(client, {email: 'spray-last@allowed.example', password: 'incorrect'}))
      .rejects.toMatchObject({code: 429});
    expect(lookup).toHaveBeenCalledTimes(20);
  });
  it('enforces limits atomically across concurrent requests and resets an expired window', async () => {
    const attempts = await Promise.allSettled(Array.from({ length: 20 }, () => rateLimit.consume(c, 'test', 'same-subject', 8, 60)));
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(8);
    expect(attempts.filter(result => result.status === 'rejected')).toHaveLength(12);
    const key = await rateLimit.key('test', 'same-subject');
    expect(sql.prepare('SELECT attempts FROM security_rate_limit WHERE bucket=?').get(key).attempts).toBe(8);
    const before=sql.prepare('SELECT total_changes() AS n').get().n;
    await expect(rateLimit.consume(c,'test','same-subject',8,60)).rejects.toMatchObject({code:429,retryAfter:expect.any(Number)});
    expect(sql.prepare('SELECT total_changes() AS n').get().n).toBe(before);
    sql.prepare('UPDATE security_rate_limit SET expires_at=0 WHERE bucket=?').run(key);
    await expect(rateLimit.consume(c, 'test', 'same-subject', 8, 60)).resolves.toBeUndefined();
  });
  it('does not leak whether an account is missing, deleted or has an incorrect password', async () => {
    const { salt, hash } = await cryptoUtils.hashPassword('right-password');
    const lookup = vi.spyOn(userService, 'selectByEmailIncludeDel');
    const hashes = vi.spyOn(cryptoUtils, 'verifyPassword');
    const errors = [];
    for (const record of [undefined, { ...currentUser, salt, password: hash }, { ...currentUser, isDel: 1, salt, password: hash }]) {
      lookup.mockResolvedValue(record);
      try { await loginService.login(c, { email: 'target@allowed.example', password: 'incorrect' }); }
      catch (error) { errors.push({ code: error.code, message: error.message }); }
    }
    expect(errors).toHaveLength(3); expect(errors[0]).toEqual(errors[1]); expect(errors[1]).toEqual(errors[2]);
    expect(hashes).toHaveBeenCalledTimes(3);
  });
  it('returns real HTTP 429 with Retry-After before another password lookup', async () => {
    const lookup = vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue(undefined);
    let response;
    for (let attempt = 0; attempt < 9; attempt++) response = await worker.fetch(new Request('https://local.test/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.100' },
      body: JSON.stringify({ email: 'target@allowed.example', password: 'wrong' }),
    }), c.env, {});
    expect(response.status).toBe(429); expect(Number(response.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await response.json()).code).toBe(429); expect(lookup).toHaveBeenCalledTimes(8);
  });
  it('a successful password login clears account failures but retains the IP spray counter', async () => {
    const { salt, hash } = await cryptoUtils.hashPassword('right-password');
    vi.spyOn(userService, 'selectByEmailIncludeDel').mockResolvedValue({ ...currentUser, salt, password: hash });
    vi.spyOn(jwtUtils, 'generateToken').mockResolvedValue('local-session-token');
    vi.spyOn(sessionService, 'get').mockResolvedValue(null);
    vi.spyOn(sessionService, 'add').mockImplementation(() => {});
    vi.spyOn(userService, 'updateUserInfo').mockResolvedValue(undefined);
    expect(await loginService.login(c, { email: 'user10@allowed.example', password: 'right-password' })).toBe('local-session-token');
    const count = sql.prepare('SELECT count(*) AS n FROM security_rate_limit').get().n;
    expect(count).toBe(1);
  });
  it('does not exempt lookalike public route prefixes from authentication', async () => {
    for (const path of ['/login-anything', '/setting/websiteConfig-private', '/setting/clientConfig', '/webhooks-extra', '/public/genToken-extra', '/public/latestRelease-extra']) {
      const response = await worker.fetch(new Request('https://local.test/api' + path), c.env, {});
      expect((await response.json()).code).toBe(401);
    }
  });
  it('checks the latest release through GitHub redirects and caches only the validated tag', async () => {
    const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, {
      status: 302, headers: { Location: 'https://github.com/PastKing/xi-mail/releases/tag/v3.6.18' },
    }));
    const request = () => worker.fetch(new Request('https://local.test/api/public/latestRelease'), c.env, {});
    const first = await request();
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ code: 200, data: { tag_name: 'v3.6.18' } });
    expect(remote).toHaveBeenCalledExactlyOnceWith('https://github.com/PastKing/xi-mail/releases/latest', expect.objectContaining({redirect:'manual'}));
    const second = await request();
    expect(await second.json()).toMatchObject({ code: 200, data: { tag_name: 'v3.6.18' } });
    expect(remote).toHaveBeenCalledTimes(1);
    expect(JSON.parse(values.get('github:xi-mail:latest-release'))).toEqual({ tag_name: 'v3.6.18', checkedAt: expect.any(Number) });
  });

  it('falls back to the GitHub release API on missing or unrelated redirects', async () => {
    const remote = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, {status:302,headers:{Location:'https://example.org/PastKing/xi-mail/releases/tag/v9.0.0'}}))
      .mockResolvedValueOnce(Response.json({tag_name:'v3.6.22',draft:false,prerelease:false,body:'private test data'}));
    const res = await worker.fetch(new Request('https://local.test/api/public/latestRelease'), c.env, {});
    expect(remote).toHaveBeenLastCalledWith('https://api.github.com/repos/PastKing/xi-mail/releases/latest',
      expect.objectContaining({redirect:'manual'}));
    expect((await res.json()).data).toEqual({tag_name:'v3.6.22',checkedAt:expect.any(Number)});
  });

  it('can still report a verified tag during KV failures', async () => {
    vi.spyOn(c.env.kv, 'get').mockRejectedValue(new Error('read failure'));
    vi.spyOn(c.env.kv, 'put').mockRejectedValue(new Error('write failure'));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null,{status:302,headers:{Location:'/PastKing/xi-mail/releases/tag/v3.6.22'}}));
    const res = await worker.fetch(new Request('https://local.test/api/public/latestRelease'), c.env, {});
    expect(await res.json()).toMatchObject({code:200,data:{tag_name:'v3.6.22'}});
  });

  it('marks previous checks as stale without extending their lifetime and recovers on success', async () => {
    const key = 'github:xi-mail:latest-release';
    const old = {tag_name:'v3.6.21',checkedAt:Date.now()-31*60000};
    values.set(key,JSON.stringify(old));
    const remote = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(new Response(null,{status:403}))
      .mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:'/PastKing/xi-mail/releases/tag/v3.6.22'}}));
    const request = () => worker.fetch(new Request('https://local.test/api/public/latestRelease'), c.env, {});
    expect((await (await request()).json()).data).toEqual({...old,stale:true});
    expect(values.get(key)).toBe(JSON.stringify(old));
    expect((await (await request()).json()).data).toEqual({tag_name:'v3.6.22',checkedAt:expect.any(Number)});
    expect(remote).toHaveBeenCalledTimes(3);
  });

  it.each([
    {tag_name:'v4.0.0',draft:true,prerelease:false},
    {tag_name:'v4.0.0',draft:false,prerelease:true},
    {tag_name:'next',draft:false,prerelease:false},
  ])('rejects non-release API results and expired data: %j', async result => {
    values.set('github:xi-mail:latest-release',JSON.stringify({tag_name:'v3.6.19',checkedAt:Date.now()-8*86400000}));
    vi.spyOn(globalThis,'fetch').mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(Response.json(result));
    const res=await worker.fetch(new Request('https://local.test/api/public/latestRelease'),c.env,{});
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
  });

  it('supports the old short-lived cache and only exposes the tag', async () => {
    values.set('github:xi-mail:latest-release',JSON.stringify({tag_name:'v3.6.22',extra:'unused'}));
    const remote=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('unexpected network request'));
    const res=await worker.fetch(new Request('https://local.test/api/public/latestRelease'),c.env,{});
    expect((await res.json()).data).toEqual({tag_name:'v3.6.22'});
    expect(remote).not.toHaveBeenCalled();
  });
});

describe.skipIf(!DatabaseSync)('Resend signed webhook boundary', () => {
  const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: 're-1' } });
  it('rejects unsigned callbacks before they can write to the database', async () => {
    const update = vi.spyOn(emailService, 'updateEmailStatus');
    await expect(resendService.webhooks(c, payload, {})).rejects.toMatchObject({ code: 401 });
    expect(update).not.toHaveBeenCalled();
  });
  it('fails closed until an administrator configures a signing secret', async () => {
    await expect(resendService.webhooks(c, payload, signed(payload))).rejects.toMatchObject({ code: 503 });
  });
  it.each(['tampered', 'expired', 'future', 'forged'])('rejects %s webhook requests', async kind => {
    await webhookConfig.save(c, { resendWebhookSecret: signingSecret });
    let headers = signed(payload), body = payload;
    if (kind === 'tampered') body = payload.replace('delivered', 'bounced');
    if (kind === 'expired') headers = signed(payload, Math.floor(Date.now() / 1000) - 601);
    if (kind === 'future') headers = signed(payload, Math.floor(Date.now() / 1000) + 601);
    if (kind === 'forged') headers.signature = 'v1,' + Buffer.alloc(32).toString('base64');
    const update = vi.spyOn(emailService, 'updateEmailStatus');
    await expect(resendService.webhooks(c, body, headers)).rejects.toMatchObject({ code: 401 });
    expect(update).not.toHaveBeenCalled();
  });
  it('accepts a valid signature over the raw body and updates only the matching Resend email', async () => {
    mailbox(1, 10, 'own@allowed.example'); mail(1, 1, 10); mail(2, 1, 10);
    await webhookConfig.save(c, { resendWebhookSecret: signingSecret });
    const headers = signed(payload);
    const response = await worker.fetch(new Request('https://local.test/api/webhooks', { method: 'POST', body: payload,
      headers: { 'svix-id': headers.id, 'svix-timestamp': headers.timestamp, 'svix-signature': headers.signature } }), c.env, {});
    expect(response.status).toBe(200);
    expect(sql.prepare('SELECT status FROM email WHERE email_id=1').get().status).toBe(2);
    expect(sql.prepare('SELECT status FROM email WHERE email_id=2').get().status).toBe(1);
  });
  it('keeps secrets when saved blank and supports rotating signing keys', async () => {
    await webhookConfig.save(c, { resendWebhookSecret: signingSecret });
    await webhookConfig.save(c, { resendWebhookSecret: '' });
    expect(await webhookConfig.get(c)).toEqual([signingSecret]);
    await webhookConfig.save(c, { resendWebhookSecret: 'whsec_' + Buffer.alloc(32).toString('base64') + ',' + signingSecret });
    vi.spyOn(emailService, 'updateEmailStatus').mockResolvedValue(undefined);
    await expect(resendService.webhooks(c, payload, signed(payload))).resolves.toBeUndefined();
  });
  it('exposes only the configured flag in settings and no signing secret in public config', async () => {
    c.req.url = 'https://mail.example/api/setting/websiteConfig';
    await webhookConfig.save(c, { resendWebhookSecret: signingSecret });
    settingService.query.mockRestore();
    values.set('setting:', JSON.stringify({ aiCode: 0, aiModel: 'test', queenTokens: {}, sendProviders: {},
      emailPrefixFilter: '', subWorkerDomains: [], managedDomains: '[]' }));
    const queried = await settingService.query(c);
    expect(queried.hasResendWebhookSecret).toBe(true);
    expect(JSON.stringify(queried)).not.toContain(signingSecret);
    const publicFixture={ ...queried, title: 'Xi-Mail', objectProxyBase: 'https://mail.example', r2Domain:'r2.example.test', notice:0, noticeTitle:'private-title', noticeContent:'private-notice-body',
      siteKey: 'public-turnstile-site-key', domainList: ['@allowed.example'], secretKey: 'private-turnstile-secret', resendWebhookSecret: signingSecret, linuxdoClientSecret: 'private-client-secret' };
    vi.spyOn(settingService, 'query').mockResolvedValue(publicFixture);
    const publicConfig = await settingService.websiteConfig(c);
    expect(publicConfig.siteKey).toBe('public-turnstile-site-key');
    expect(publicConfig.r2Domain).toBeUndefined();
    expect(publicConfig.objectProxyBase).toBeUndefined();
    expect(publicConfig.noticeContent).toBeUndefined();
    expect(publicConfig.noticeTitle).toBeUndefined();
    expect(publicConfig.autoRefresh).toBeUndefined();
    expect(publicConfig.addEmailVerify).toBeUndefined();
    expect(publicConfig.translation.mailTranslation).toBeUndefined();
    expect(publicConfig.domainList).toEqual(['@allowed.example']);
    expect(JSON.stringify(publicConfig)).not.toContain('private-');
    expect(JSON.stringify(publicConfig)).not.toContain(signingSecret);
    expect(publicConfig.hasResendWebhookSecret).toBeUndefined();
    const clientConfig=await settingService.clientConfig(c);
    expect(clientConfig.noticeContent).toBe('private-notice-body');
    expect(clientConfig.objectProxyBase).toBe('https://mail.example');
  });
  it('acknowledges valid unrelated events without exposing whether an email exists', async () => {
    await webhookConfig.save(c, { resendWebhookSecret: signingSecret });
    await expect(resendService.webhooks(c, payload, signed(payload))).resolves.toBeUndefined();
    const unknown = JSON.stringify({ type: 'domain.updated', data: {} });
    const update = vi.spyOn(emailService, 'updateEmailStatus');
    await expect(resendService.webhooks(c, unknown, signed(unknown))).resolves.toBeUndefined();
    expect(update).not.toHaveBeenCalled();
  });
});
