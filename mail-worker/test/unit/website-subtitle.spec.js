import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {getTableConfig} from 'drizzle-orm/sqlite-core';
import setting from '../../src/entity/setting';
import settingService from '../../src/service/setting-service';
import KvConst from '../../src/const/kv-const';
import verifyRecordService from '../../src/service/verify-record-service';
import r2Service from '../../src/service/r2-service';

let db,c,values;
function adapter(db){
 const prepare=(text,args=[])=>({first:async()=>db.prepare(text).get(...args),bind:(...p)=>prepare(text,p),
  run:async()=>({meta:db.prepare(text).run(...args)}),
  raw:async()=>{const q=db.prepare(text);q.setReturnArrays(true);return q.all(...args);},
  all:async()=>({results:db.prepare(text).all(...args)})});
 return {prepare};
}
beforeEach(()=>{
 db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE attachments(key TEXT, size INTEGER, status TEXT)');
 const schema=getTableConfig(setting);
 db.exec(`CREATE TABLE setting(${schema.columns.map(col=>`${col.name} ${col.getSQLType()}`).join(',')})`);
 db.prepare('INSERT INTO setting(title) VALUES (?)').run('TempMail');
 values=new Map([[KvConst.SETTING,JSON.stringify({title:'TempMail',aiCode:0,aiModel:'test',queenTokens:{},resendTokens:{},sendProviders:{},emailPrefixFilter:'',subWorkerDomains:[],managedDomains:'[]'})]]);
 const cached=new Map();
 c={env:{db:adapter(db),domain:['example.test'],kv:{
  get:async(key,opts)=>opts?.type==='json'?JSON.parse(values.get(key)||'null'):values.get(key)||null,
  put:async(key,value)=>values.set(key,value),
 }},get:key=>cached.get(key),set:(key,value)=>cached.set(key,value)};
 vi.spyOn(settingService,'refresh').mockResolvedValue();
});

describe('验证码模型设置', () => {
 it('读取旧配置不改库，模型仅在管理页列出，保存时只允许目录内的 ID', async () => {
  vi.spyOn(verifyRecordService,'selectListByIP').mockResolvedValue([]);
  vi.spyOn(r2Service,'storageType').mockResolvedValue('KV');
  const internal = await settingService.query(c);
  internal.aiModel = '@cf/meta/llama-3.1-8b-instruct-fast';
  const admin = await settingService.get(c);
  expect(admin.aiModel).toBe('@cf/ibm-granite/granite-4.0-h-micro');
  expect(admin.aiModels.some(model=>model.mode)).toBe(false);
  expect(db.prepare('SELECT ai_model FROM setting').get().ai_model).toBeNull();
  expect(await settingService.websiteConfig(c)).not.toHaveProperty('aiModels');
  const id = '@cf/qwen/qwen3.8-27b';
  expect(admin.aiModels.map(m=>m.id)).toContain(id);
  await settingService.set(c,{aiModel:id});
  expect(db.prepare('SELECT ai_model FROM setting').get().ai_model).toBe(id);
  await settingService.set(c,{aiModel:'invalid'});
  expect(db.prepare('SELECT ai_model FROM setting').get().ai_model).toBe(admin.aiModel);
 });
});

describe('Telegram verification code setting', () => {
 it('shows only whether a token exists and keeps the stored token when the field is blank', async () => {
  const token = 'fixture' + '-telegram-token';
  db.prepare('UPDATE setting SET tg_bot_token=?').run(token);
  vi.spyOn(verifyRecordService,'selectListByIP').mockResolvedValue([]);
  vi.spyOn(r2Service,'storageType').mockResolvedValue('KV');
  const internal = await settingService.query(c);
  internal.tgBotToken = token;
  const admin = await settingService.get(c);
  expect(admin.hasTgBotToken).toBe(true);
  expect(admin).not.toHaveProperty('tgBotToken');
  expect((await settingService.query(c)).tgBotToken).toBe(token);
  expect(await settingService.websiteConfig(c)).not.toHaveProperty('tgBotToken');
  await settingService.set(c, { tgBotToken: ' ', tgMsgText: 'show' });
  expect(db.prepare('SELECT tg_bot_token FROM setting').get().tg_bot_token).toBe(token);
  await settingService.set(c, { tgBotToken: ' new-fixture-value ' });
  expect(db.prepare('SELECT tg_bot_token FROM setting').get().tg_bot_token).toBe('new-fixture-value');
 });
 it('defaults to enabled and persists explicit changes independently of other settings', async () => {
  expect(await settingService.telegramCodeEnabled(c)).toBe(true);

  await settingService.set(c, {tgMsgCode: false});
  await settingService.set(c, {title: 'New name'});
  expect(await settingService.telegramCodeEnabled(c)).toBe(false);
  expect(await settingService.websiteConfig(c)).not.toHaveProperty('tgMsgCode');

  await settingService.set(c, {tgMsgCode: true});
  expect(await settingService.telegramCodeEnabled(c)).toBe(true);
 });

 it('rejects a string instead of treating it as a boolean', async () => {
  await expect(settingService.set(c, {tgMsgCode: 'false'})).rejects.toMatchObject({code: 400});
  expect(values.has(KvConst.TELEGRAM_VERIFICATION_CODE)).toBe(false);
 });
});
afterEach(()=>{vi.restoreAllMocks();db.close();});

describe('Password login verification setting', () => {
 it('is opt-in, requires both Turnstile keys and preserves the public site key for registration', async () => {
  expect(await settingService.loginVerificationPolicy(c)).toEqual({loginVerify:1,loginVerifyCount:3});
  await expect(settingService.set(c, {loginVerification: true})).rejects.toMatchObject({code: 400});
  const raw = JSON.parse(values.get(KvConst.SETTING));
  values.set(KvConst.SETTING, JSON.stringify({...raw, siteKey: 'public-site-key', secretKey: ['fixture', 'secret'].join('-')}));
  c.set('setting', undefined);
  await settingService.set(c, {loginVerification: true});
  await settingService.set(c, {title: 'New name'});
  const config = await settingService.websiteConfig(c);
  expect(config).toMatchObject({loginVerification: true, siteKey: 'public-site-key'});
  expect(config).not.toHaveProperty('secretKey');
  await expect(settingService.set(c, {secretKey: ''})).rejects.toMatchObject({code: 400});
  await settingService.set(c, {loginVerification: false});
  expect(await settingService.websiteConfig(c)).toMatchObject({loginVerification: false, siteKey: 'public-site-key'});
 });

 it('reads legacy enabled values and saves the mode and threshold together', async () => {
  values.set(KvConst.LOGIN_VERIFICATION, '1');
  expect(await settingService.loginVerificationPolicy(c)).toEqual({loginVerify:0,loginVerifyCount:3});
  const raw = JSON.parse(values.get(KvConst.SETTING));
  values.set(KvConst.SETTING, JSON.stringify({...raw, siteKey:'public-site-key', secretKey:['fixture','secret'].join('-')}));
  await settingService.set(c, {loginVerify:2});
  await settingService.set(c, {loginVerifyCount:5});
  expect(await settingService.loginVerificationPolicy(c)).toEqual({loginVerify:2,loginVerifyCount:5});
  await expect(settingService.set(c, {loginVerifyCount:8})).rejects.toMatchObject({code:400});
  const publicConfig = await settingService.websiteConfig(c);
  expect(publicConfig).toMatchObject({loginVerify:2, loginVerification:false});
  expect(publicConfig).not.toHaveProperty('loginVerifyCount');
 });

 it('rejects non-boolean updates', async () => {
  await expect(settingService.set(c, {loginVerification: 'true'})).rejects.toMatchObject({code: 400});
  expect(values.has(KvConst.LOGIN_VERIFICATION)).toBe(false);
 });
});

describe('Website subtitle',()=>{
 it('defaults to an empty subtitle for existing sites',async()=>{
  expect((await settingService.query(c)).subtitle).toBe('');
 });
 it('saves a trimmed subtitle independently of the short title',async()=>{
  await settingService.set(c,{subtitle:'  Secure temporary email  '});
  expect(values.get(KvConst.WEBSITE_SUBTITLE)).toBe('Secure temporary email');
  expect(db.prepare('SELECT title FROM setting').get().title).toBe('TempMail');
 });
 it('preserves the subtitle when changing another setting and supports explicitly clearing it',async()=>{
  values.set(KvConst.WEBSITE_SUBTITLE,'Temporary email');
  await settingService.set(c,{title:'New name'});
  expect(values.get(KvConst.WEBSITE_SUBTITLE)).toBe('Temporary email');
  await settingService.set(c,{subtitle:''});
  expect(values.get(KvConst.WEBSITE_SUBTITLE)).toBe('');
 });
 it.each([null,42,{},'x'.repeat(101),'line\nbreak'])('rejects invalid subtitle values before persisting: %j',async subtitle=>{
  await expect(settingService.set(c,{subtitle})).rejects.toMatchObject({code:400});
  expect(values.has(KvConst.WEBSITE_SUBTITLE)).toBe(false);
 });
 it('exposes the short title and subtitle as separate public fields',async()=>{
  values.set(KvConst.WEBSITE_SUBTITLE,'Temporary email');
  const row=await settingService.query(c);
  vi.spyOn(settingService,'get').mockResolvedValue(row);
  const publicConfig=await settingService.websiteConfig(c);
  expect(publicConfig.title).toBe('TempMail');expect(publicConfig.subtitle).toBe('Temporary email');
 });
});

describe('Loading animation preference',()=>{
 it('defaults to the existing four-dot style and exposes the saved choice to app bootstrap',async()=>{
  expect(await settingService.websiteConfig(c)).toMatchObject({loadingStyle:'orbit'});
  expect(await settingService.clientConfig(c)).toMatchObject({loadingStyle:'orbit'});
  await settingService.set(c,{loadingStyle:'beam'});
  expect(values.get(KvConst.LOADING_STYLE)).toBe('beam');
  expect(await settingService.websiteConfig(c)).toMatchObject({loadingStyle:'beam'});
  expect(await settingService.clientConfig(c)).toMatchObject({loadingStyle:'beam'});
 });
 it('keeps appearance changes independent and rejects invalid or combined updates',async()=>{
  await settingService.set(c,{loadingStyle:'wave'});
  await settingService.set(c,{title:'Updated title'});
  expect(values.get(KvConst.LOADING_STYLE)).toBe('wave');
  await expect(settingService.set(c,{loadingStyle:'unknown'})).rejects.toMatchObject({code:400});
  await expect(settingService.set(c,{loadingStyle:'ring',title:'Other title'})).rejects.toMatchObject({code:400});
  expect(values.get(KvConst.LOADING_STYLE)).toBe('wave');
 });
});
