import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {listFolders,updateFolders,folderAccounts} from '../../src/service/account-folder-service';

let db,adapter;
beforeEach(()=>{
	db=new DatabaseSync(':memory:');
	db.exec(`CREATE TABLE account(
		account_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,email TEXT,name TEXT DEFAULT '',
		sort INTEGER DEFAULT 0,status INTEGER DEFAULT 0,all_receive INTEGER DEFAULT 0,
		is_del INTEGER DEFAULT 0,create_time TEXT,latest_email_time TEXT)`);
	db.exec("INSERT INTO account(account_id,user_id,email,sort) VALUES(1,10,'a@example.test',2),(2,10,'b@example.test',1),(3,20,'c@example.test',0)");
	adapter={
		prepare(sql,...args) {
			return {
				bind:(...values)=>adapter.prepare(sql,values),
				first:async()=>db.prepare(sql).get(...(args[0]||[])),
				all:async()=>({results:db.prepare(sql).all(...(args[0]||[]))}),
				run:async()=>({meta:{changes:Number(db.prepare(sql).run(...(args[0]||[])).changes)}}),
			};
		},
		batch:async statements=>Promise.all(statements.map(statement=>statement.run())),
	};
});
afterEach(()=>db.close());

describe('personal mailbox folders',()=>{
	it('creates its schema on first use and isolates folders by user',async()=>{
		expect(await listFolders(adapter,10)).toEqual([]);
		await updateFolders(adapter,10,{action:'create',name:'工作'});
		await updateFolders(adapter,20,{action:'create',name:'私人'});
		expect((await listFolders(adapter,10)).map(f=>f.name)).toEqual(['工作']);
		expect((await listFolders(adapter,20)).map(f=>f.name)).toEqual(['私人']);
	});
	it('filters custom and unsorted mailboxes, then moves only owned rows',async()=>{
		await listFolders(adapter,10);
		await updateFolders(adapter,10,{action:'create',name:'常用'});
		const [{folderId}]=await listFolders(adapter,10);
		await updateFolders(adapter,10,{action:'move',accountId:2,folderId});
		expect((await folderAccounts(adapter,10,{folderId, size:100})).map(a=>a.email)).toEqual(['b@example.test']);
		expect((await folderAccounts(adapter,10,{folderId:0,size:100})).map(a=>a.email)).toEqual(['a@example.test']);
		await expect(updateFolders(adapter,10,{action:'move',accountId:3,folderId})).rejects.toMatchObject({code:404});
		await expect(updateFolders(adapter,10,{action:'move',accountId:2,folderId:999})).rejects.toMatchObject({code:404});
		await updateFolders(adapter,10,{action:'move',accountId:2,folderId:0});
		expect((await folderAccounts(adapter,10,{folderId:0,size:100})).map(a=>a.email)).toEqual(['a@example.test','b@example.test']);
	});
	it('renames, reorders, shifts mailboxes and detaches removed folders',async()=>{
		await listFolders(adapter,10);
		await updateFolders(adapter,10,{action:'create',name:'工作'});
		await updateFolders(adapter,10,{action:'create',name:'私人'});
		let folders=await listFolders(adapter,10);
		await updateFolders(adapter,10,{action:'rename',folderId:folders[0].folderId,name:'常用'});
		await updateFolders(adapter,10,{action:'order',folderIds:[folders[1].folderId,folders[0].folderId]});
		expect((await listFolders(adapter,10)).map(f=>f.name)).toEqual(['私人','常用']);
		const target=folders[1].folderId;
		for(const accountId of [1,2]) await updateFolders(adapter,10,{action:'move',accountId,folderId:target});
		await updateFolders(adapter,10,{action:'shift',folderId:target,accountId:2,direction:'up'});
		expect((await folderAccounts(adapter,10,{folderId:target,size:100})).map(a=>a.accountId)).toEqual([2,1]);
		const first=(await folderAccounts(adapter,10,{folderId:target,size:1}))[0];
		expect((await folderAccounts(adapter,10,{folderId:target,size:1,folderPosition:first.folderPosition,accountId:first.accountId})).map(a=>a.accountId)).toEqual([1]);
		await updateFolders(adapter,10,{action:'delete',folderId:target});
		expect((await folderAccounts(adapter,10,{folderId:0,size:100})).map(a=>a.accountId)).toEqual([1,2]);
	});
	it('detaches assignment after mailbox deletion or ownership transfer',async()=>{
		await listFolders(adapter,10);
		await updateFolders(adapter,10,{action:'create',name:'工作'});
		const [{folderId}]=await listFolders(adapter,10);
		await updateFolders(adapter,10,{action:'move',accountId:1,folderId});
		db.exec('UPDATE account SET user_id=20 WHERE account_id=1');
		expect((await folderAccounts(adapter,10,{folderId,size:100}))).toEqual([]);
		expect(db.prepare('SELECT count(*) n FROM account_folder_member WHERE user_id=10').get().n).toBe(0);
		await updateFolders(adapter,10,{action:'move',accountId:2,folderId});
		db.exec('UPDATE account SET is_del=1 WHERE account_id=2');
		expect(db.prepare('SELECT count(*) n FROM account_folder_member WHERE user_id=10').get().n).toBe(0);
		db.exec('UPDATE account SET is_del=0,user_id=10 WHERE account_id=2');
		await updateFolders(adapter,10,{action:'move',accountId:2,folderId});
		db.exec('DELETE FROM account WHERE account_id=2');
		expect(db.prepare('SELECT count(*) n FROM account_folder_member WHERE user_id=10').get().n).toBe(0);
	});
	it('rejects invalid names, duplicate names and foreign folder ordering',async()=>{
		await listFolders(adapter,10);
		for(const name of ['', 'x'.repeat(49)]) await expect(updateFolders(adapter,10,{action:'create',name})).rejects.toMatchObject({code:400});
		await updateFolders(adapter,10,{action:'create',name:'Inbox'});
		await expect(updateFolders(adapter,10,{action:'create',name:'inbox'})).rejects.toMatchObject({code:409});
		await updateFolders(adapter,20,{action:'create',name:'Other'});
		await expect(updateFolders(adapter,10,{action:'order',folderIds:[2]})).rejects.toMatchObject({code:409});
	});
});
