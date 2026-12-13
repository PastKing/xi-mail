import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import policy,{DEFAULT_ATTACHMENT_POLICY} from '../../src/service/attachment-policy-service';
import attService from '../../src/service/att-service';
import r2Service from '../../src/service/r2-service';
import {readCleanupPolicy, saveCleanupPolicy} from '../../src/service/cleanup-policy';
import emailService from '../../src/service/email-service';
import settingService from '../../src/service/setting-service';

let db,values,c;
function adapter(database) {
 const prepare=(sql,args=[])=>({
  bind:(...params)=>prepare(sql,params),
  first:async()=>database.prepare(sql).get(...args),
  all:async()=>({results:database.prepare(sql).all(...args)}),
  raw:async()=>database.prepare(sql).all(...args).map(row=>Object.values(row)),
  run:async()=>({meta:database.prepare(sql).run(...args)}),
 });
 return {prepare};
}
beforeEach(()=>{
 db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE attachments(att_id INTEGER PRIMARY KEY,key TEXT NOT NULL,size INTEGER,create_time TEXT,status INTEGER DEFAULT 0,email_id INTEGER,user_id INTEGER,account_id INTEGER)');
 values=new Map();
 db.exec('ALTER TABLE attachments ADD COLUMN mime_type TEXT');
 c={env:{db:adapter(db),kv:{
  get:async(key,options)=>{const value=values.get(key);return options?.type==='json'&&value?JSON.parse(value):value??null},
  put:async(key,value)=>values.set(key,value),
 }},get:()=>undefined};
});
afterEach(()=>{vi.restoreAllMocks();db.close();});

describe('admin mail cleanup',()=>{
 beforeEach(()=>{
  db.exec(`CREATE TABLE email(email_id INTEGER PRIMARY KEY AUTOINCREMENT,send_email TEXT,subject TEXT,name TEXT,to_email TEXT,create_time TEXT);
   CREATE TABLE star(email_id INTEGER);
   CREATE INDEX idx_email_send_email_nocase ON email(send_email COLLATE NOCASE)`);
 });
 it('matches long addresses literally and ignores case without using a D1 LIKE pattern',async()=>{
  const addr='a_b%'+ 'x'.repeat(50)+'@example.test';
  const insert=db.prepare('INSERT INTO email(send_email) VALUES (?)');
  insert.run(addr);
  insert.run(addr.replace('_','Z'));
  insert.run(addr.replace('%','other'));
  const queries=vi.spyOn(c.env.db,'prepare');
  await emailService.batchDelete(c,{sendEmail:addr.toUpperCase(),type:'eq'});
  expect(queries.mock.calls.some(([text])=>/\bLIKE\b/i.test(text))).toBe(false);
  expect(db.prepare('SELECT email_id FROM email ORDER BY email_id').all().map(r=>r.email_id)).toEqual([2,3]);
 });
 it('respects prefix, substring, combined filters and an empty selection',async()=>{
  db.exec(`INSERT INTO email(subject,name) VALUES ('50%_Sale','A'),('Re: 50%_Sale','A'),('50ZZSale','A'),('50%_Sale','B')`);
  const ids=()=>db.prepare('SELECT email_id FROM email ORDER BY email_id').all().map(r=>r.email_id);
  await emailService.batchDelete(c,{type:'eq'});
  expect(ids()).toEqual([1,2,3,4]);
  await emailService.batchDelete(c,{type:'left',subject:'50%_s',sendName:'a'});
  expect(ids()).toEqual([2,3,4]);
  await emailService.batchDelete(c,{type:'include',subject:'50%_s'});
  expect(ids()).toEqual([3]);
 });
 it('keeps newer mail and shared files when deleting more than one page of matches',async()=>{
  db.exec(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1010)
   INSERT INTO email(email_id,send_email) SELECT x,'news@example.test' FROM n;
   INSERT INTO email(send_email) VALUES ('other@example.test');
   INSERT INTO star SELECT email_id FROM email;
   INSERT INTO attachments(key,email_id) VALUES ('attachments/shared',1),('attachments/shared',1011),('attachments/old',1010)`);
  const remove=vi.spyOn(r2Service,'delete').mockImplementation(async()=>{
   db.exec(`INSERT INTO email(send_email) VALUES ('news@example.test')`);
  });
  await emailService.batchDelete(c,{type:'eq',sendEmail:'news@example.test'});
  expect(db.prepare('SELECT email_id FROM email ORDER BY email_id').all().map(r=>r.email_id)).toEqual([1011,1012]);
  expect(db.prepare('SELECT email_id FROM star').all()).toEqual([{email_id:1011}]);
  expect(db.prepare('SELECT email_id FROM attachments').all()).toEqual([{email_id:1011}]);
  expect(remove.mock.calls.map(call=>call[1])).toEqual([['attachments/old']]);
 });
});

describe('Site attachment policy',()=>{
 it('uses conservative defaults and saves only validated policy fields',async()=>{
  expect(await policy.get(c)).toEqual(DEFAULT_ATTACHMENT_POLICY);
  const saved=await policy.save(c,{maxAttachmentFileMb:5});
  expect(saved).toMatchObject({...DEFAULT_ATTACHMENT_POLICY,maxAttachmentFileMb:5});
  await expect(policy.save(c,{maxAttachmentFileMb:101})).rejects.toMatchObject({code:400});
  await expect(policy.save(c,{unknown:1})).rejects.toMatchObject({code:400});
  await expect(policy.save(c,{maxAttachmentEmailMb:4})).rejects.toMatchObject({code:400});
 });
 it('measures actual payloads instead of trusting client size metadata',async()=>{
  await expect(policy.assertAllowed(c,[{filename:'empty.pdf',size:0}])).rejects.toMatchObject({code:400});
  await expect(policy.assertAllowed(c,[{filename:'image.png',content:'AQID'}])).resolves.toMatchObject({incomingBytes:3});
  await expect(policy.assertAllowed(c,[{filename:'bad.png',content:'data:image/png;base64,AQID'}])).rejects.toMatchObject({code:400});
 });
 it('enforces per-file and per-message limits',async()=>{
  await policy.save(c,{maxAttachmentFileMb:1,maxAttachmentEmailMb:2});
  await expect(policy.assertAllowed(c,[{filename:'large.bin',buff:new Uint8Array(1024*1024+1)}])).rejects.toMatchObject({code:400});
  await expect(policy.assertAllowed(c,[{buff:new Uint8Array(1024*1024)},{buff:new Uint8Array(1024*1024)},{buff:new Uint8Array(1)}])).rejects.toMatchObject({code:400});
  await expect(policy.assertAllowed(c,[{buff:new Uint8Array(1024*1024)},{buff:new Uint8Array(1024*1024)}])).resolves.toMatchObject({incomingBytes:2*1024*1024});
 });
 it('counts active unique objects once and enforces the optional site cap',async()=>{
  db.exec(`INSERT INTO attachments(key,size,create_time,status) VALUES
   ('attachments/a',100,'2026-01-01','0'),('attachments/a',100,'2026-01-02','0'),
   ('attachments/b',50,'2026-01-03','0'),('attachments/gone',500,'2026-01-03','purged')`);
  expect(await policy.usage(c)).toEqual({attachmentFileCount:2,attachmentStorageBytes:150});
  await policy.save(c,{storageWarningGb:0,storageLimitGb:1});
  vi.spyOn(policy,'usage').mockResolvedValue({attachmentFileCount:2,attachmentStorageBytes:1024**3});
  await expect(policy.assertAllowed(c,[{buff:new Uint8Array(1)}])).rejects.toMatchObject({code:507});
  await expect(policy.assertAllowed(c,[])).resolves.toBeUndefined();
 });
});

describe('Independent attachment retention',()=>{
 it('migrates legacy periods without writing or enabling new categories',async()=>{
  expect(await readCleanupPolicy(c,0,0)).toMatchObject({mode:'off'});
  expect(await readCleanupPolicy(c,90,0)).toMatchObject({mode:'all',days:90});
  expect(await readCleanupPolicy(c,0,15)).toMatchObject({mode:'rules',mailDays:0,imageDays:15,fileDays:15});
  expect(await readCleanupPolicy(c,90,15)).toMatchObject({mode:'rules',mailDays:90,imageDays:15,fileDays:15});
  expect(values.size).toBe(0);
 });
 it('keeps an explicit off policy even when legacy periods exist; rejects invalid rules',async()=>{
  const off = {mode:'off',days:30,mailDays:0,fileDays:0,imageDays:0};
  await saveCleanupPolicy(c,off);
  await expect(saveCleanupPolicy(c,{...off,mode:'rules'})).rejects.toMatchObject({code:400});
  await expect(saveCleanupPolicy(c,{...off,mode:'all',days:0})).rejects.toMatchObject({code:400});
  expect(await readCleanupPolicy(c,90,15)).toEqual(off);
  vi.spyOn(settingService,'query').mockResolvedValue({autoCleanDays:90});
  vi.spyOn(policy,'get').mockResolvedValue({attachmentCleanDays:15});
  const purge=vi.spyOn(attService,'purgeOlderThan').mockResolvedValue(0);
  await emailService.autoClean(c);
  expect(purge).not.toHaveBeenCalled();
  await saveCleanupPolicy(c,{...off,mode:'rules',imageDays:10});
  await emailService.autoClean(c);
  expect(purge).toHaveBeenCalledExactlyOnceWith(c,expect.any(String),[],'images');
 });
 it('separates images from ordinary files and preserves excluded, shared and static objects',async()=>{
  db.exec(`INSERT INTO attachments(key,user_id,mime_type,create_time) VALUES
   ('attachments/photo',1,'IMAGE/JPEG','2026-01-01'),('attachments/pdf',1,'application/pdf','2026-01-01'),
   ('attachments/photo',2,'image/jpeg','2026-01-01'),('attachments/recent',1,'image/png','2026-02-01'),
   ('static/logo',1,'image/svg+xml','2026-01-01'),('attachments/missing',1,NULL,'2026-01-01')`);
  const remove=vi.spyOn(r2Service,'delete').mockResolvedValue();
  const excluded=Array.from({length:150},(_,n)=>n+2);
  expect(await attService.purgeOlderThan(c,'2026-02-01',excluded,'images')).toBe(1);
  expect(remove).not.toHaveBeenCalled();
  expect(await attService.purgeOlderThan(c,'2026-02-01',excluded,'files')).toBe(2);
  expect(remove.mock.calls[0][1]).toEqual(['attachments/pdf','attachments/missing']);
  expect(db.prepare("SELECT COUNT(*) AS n FROM attachments WHERE status='0'").get().n).toBe(3);
 });
 it('cleans an expired whole message and its files but skips newer and excluded mail',async()=>{
  db.exec(`CREATE TABLE user(user_id INTEGER PRIMARY KEY,email TEXT);
   CREATE TABLE email(email_id INTEGER PRIMARY KEY,user_id INTEGER,create_time TEXT);
   CREATE TABLE star(email_id INTEGER);
   INSERT INTO user VALUES(1,'one@example.test'),(2,'keep@example.test');
   INSERT INTO email VALUES(11,1,'2001-01-01'),(12,2,'2001-01-01'),(13,1,'2099-01-01');
   INSERT INTO attachments(key,email_id,user_id,create_time,mime_type) VALUES
   ('attachments/old',11,1,'2001-01-01','application/pdf'),('attachments/shared',11,1,'2001-01-01','image/png'),
   ('attachments/shared',12,2,'2001-01-01','image/png');`);
  vi.spyOn(settingService,'query').mockResolvedValue({autoCleanExclude:'KEEP@example.test'});
  const remove=vi.spyOn(r2Service,'delete').mockResolvedValue();
  await saveCleanupPolicy(c,{mode:'all',days:60,mailDays:0,fileDays:0,imageDays:0});
  await emailService.autoClean(c);
  expect(db.prepare('SELECT email_id FROM email ORDER BY email_id').all().map(row=>row.email_id)).toEqual([12,13]);
  expect(db.prepare('SELECT email_id,status FROM attachments').all()).toEqual([{email_id:12,status:0}]);
  expect(remove.mock.calls.map(call=>call[1])).toEqual([['attachments/old']]);
 });
 it('preserves a shared object until its final active attachment reference expires',async()=>{
  db.exec(`INSERT INTO attachments(att_id,key,size,create_time,status) VALUES
   (1,'attachments/shared.png',10,'2026-01-01','0'),
   (2,'attachments/shared.png',10,'2026-01-02','0'),
   (3,'attachments/shared.png',10,'2026-01-10','0')`);
  const remove=vi.spyOn(r2Service,'delete').mockResolvedValue();
  const first=await attService.purgeOlderThan(c,'2026-01-05');
  expect(first).toBe(2);
  expect(db.prepare('SELECT status FROM attachments WHERE att_id=1').get().status).toBe('purged');
  expect(db.prepare('SELECT status FROM attachments WHERE att_id=3').get().status).toBe(0);
  expect(remove).not.toHaveBeenCalled();

  const second=await attService.purgeOlderThan(c,'2026-01-20');
  expect(second).toBe(1);
  expect(remove).toHaveBeenCalledOnce();
  expect(remove.mock.calls[0][1]).toEqual(['attachments/shared.png']);
  expect(db.prepare('SELECT COUNT(*) AS n FROM attachments WHERE status=\'0\'').get().n).toBe(0);
 });
 it('retries a failed object deletion and releases repeated references from a whole mail together',async()=>{
  db.exec(`INSERT INTO attachments(key,email_id,create_time) VALUES
    ('attachments/a',1,'2026-01-01'),('attachments/a',1,'2026-01-01'),
    ('attachments/b',1,'2026-01-01'),('attachments/b',2,'2026-03-01')`);
  const remove=vi.spyOn(r2Service,'delete').mockRejectedValueOnce(new Error('temporary storage failure')).mockResolvedValue();
  await expect(attService.removeByEmailIds(c,[1])).rejects.toThrow('temporary storage failure');
  await attService.removeByEmailIds(c,[1]);
  expect(remove.mock.calls.map(call=>call[1])).toEqual([['attachments/a'],['attachments/a']]);
  expect(db.prepare('SELECT email_id,status FROM attachments').all()).toEqual([{email_id:2,status:0}]);
 });
});
