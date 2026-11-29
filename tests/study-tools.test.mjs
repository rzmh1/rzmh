import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createApp } from '../server/index.mjs';
import { config } from '../server/config.mjs';
import { passwordHash } from '../server/security.mjs';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2L5sAAAAASUVORK5CYII=';
async function fixture(){
 const dir=await mkdtemp(join(tmpdir(),'ruzmah-tools-')),cfg=config({DATA_DIR:dir,APP_KEY:randomBytes(32).toString('base64')});
 const app=createApp(cfg);app.server.listen(0,'127.0.0.1');await once(app.server,'listening');cfg.origin='http://127.0.0.1:'+app.server.address().port;
 const password='a-secure-test-password';app.store.db.prepare('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)').run('owner','owner@example.test','مالك',await passwordHash(password),'admin',new Date().toISOString());
 async function client(email){
  let cookie='',csrf='';
  async function request(path,method='GET',body,extra={}){const r=await fetch(cfg.origin+path,{method,headers:{Cookie:cookie,Origin:cfg.origin,'Content-Type':'application/json','X-CSRF-Token':csrf,...extra},body:body===undefined?undefined:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const data=(r.headers.get('content-type')||'').includes('application/json')?await r.json():await r.text();if(data.csrf)csrf=data.csrf;return {status:r.status,data,headers:r.headers};}
  let auth;
  if(email==='owner@example.test')auth=await request('/api/auth/admin-login','POST',{email,password});
  else auth=await request('/api/auth/register','POST',{email,password,name:'طالب'});
  return {request,id:auth.data.user.id};
 }
 return {...app,cfg,client,close:async()=>{await new Promise(r=>app.server.close(r));await rm(dir,{recursive:true,force:true});}};
}
test('notebook and ink persist on the server and enforce ownership, CSRF, origin and upload validation',async()=>{
 const f=await fixture();try{
 const a=await f.client('a@example.test'),b=await f.client('b@example.test');
 const saved=await a.request('/api/notebook','POST',{title:'سؤال',image:png,source:'#/bank'});assert.equal(saved.status,201);
 assert.equal((await a.request('/api/notebook')).data.length,1);
 assert.equal((await b.request('/api/notebook/'+saved.data.id)).status,404);
 assert.equal((await b.request('/api/notebook/'+saved.data.id,'DELETE',{})).status,404);
 assert.equal((await a.request('/api/notebook/'+saved.data.id)).data.image,png);
 assert.equal((await a.request('/api/notebook','POST',{image:'data:image/png;base64,PHNjcmlwdD4='})).status,400);
 assert.equal((await a.request('/api/notebook','POST',{image:png,source:'javascript:alert(1)'})).status,400);
 assert.equal((await a.request('/api/notebook','POST',{image:png},{'X-CSRF-Token':'bad'})).status,403);
 assert.equal((await a.request('/api/notebook','POST',{image:png},{Origin:'https://attacker.test'})).status,403);
 const strokes=[{kind:'eraser',color:'#ffffff',size:28,points:[{x:.5,y:.5}]}];
 assert.equal((await a.request('/api/student/ink?scope=bank','PUT',{strokes})).status,200);
 assert.deepEqual((await a.request('/api/student/ink?scope=bank')).data,strokes);
 assert.deepEqual((await b.request('/api/student/ink?scope=bank')).data,[]);
 assert.equal((await a.request('/api/student/ink?scope=bank','PUT',{strokes:[{...strokes[0],points:[{x:8,y:0}]}]})).status,400);
 assert.equal((await a.request('/api/notebook/'+saved.data.id,'PATCH',{title:'مراجعة'})).status,200);
 assert.equal((await a.request('/api/notebook/'+saved.data.id)).data.title,'مراجعة');
 assert.equal((await a.request('/api/notebook/'+saved.data.id,'DELETE',{})).status,200);
 assert.equal((await a.request('/api/notebook')).data.length,0);
 }finally{await f.close();}
});
test('daily leaks require admin approval, preserve source questions and record real student results',async()=>{
 const f=await fixture();try{
 const owner=await f.client('owner@example.test'),a=await f.client('a@example.test');
 assert.equal((await a.request('/api/leaks','POST',{})).status,403);
 assert.equal((await a.request('/api/admin/leak-days')).status,403);
 assert.equal((await a.request('/api/leak-days')).status,403);
 await owner.request('/api/admin/subscriptions','POST',{userId:a.id,planId:'month',days:30});
 const body={day:'2026-11-29',title:'تدريب اليوم',testId:'foundation-check',published:false};
 const draft=await owner.request('/api/admin/leak-days','POST',body);assert.equal(draft.status,201);
 assert.equal((await a.request('/api/leak-days')).data.length,0);
 assert.equal((await owner.request('/api/admin/leak-days','POST',{...body,day:'2026-02-31'})).status,400);
 assert.equal((await owner.request('/api/admin/leak-days','POST',{...body,published:true})).status,200);
 assert.equal((await a.request('/api/leak-days')).data.length,1);
 const attempt=await a.request('/api/tests/start','POST',{id:'foundation-check'});assert.equal(attempt.status,200);
 await a.request('/api/attempts/'+attempt.data.id+'/answer','POST',{id:attempt.data.questions[0].id,choice:0});
 await a.request('/api/attempts/'+attempt.data.id+'/finish','POST',{});
 assert.equal((await a.request('/api/leak-days')).data[0].result.id,attempt.data.id);
 const before=f.store.getContent().questions.length;
 await owner.request('/api/admin/leak-days/'+draft.data.id,'DELETE',{});
 assert.equal(f.store.getContent().questions.length,before);
 assert.equal((await a.request('/api/leak-days')).data.length,0);
 }finally{await f.close();}
});
test('account permissions require reauthentication, reject students and prevent locking out current admin',async()=>{
 const f=await fixture();try{
 const owner=await f.client('owner@example.test'),a=await f.client('a@example.test');
 assert.equal((await a.request('/api/admin/users/'+a.id,'PATCH',{role:'admin',disabled:false,password:'a-secure-test-password'})).status,403);
 assert.equal((await owner.request('/api/admin/users/'+a.id,'PATCH',{role:'admin',disabled:false,password:'wrong'})).status,403);
 assert.equal((await owner.request('/api/admin/users/owner','PATCH',{role:'student',disabled:false,password:'a-secure-test-password'})).status,409);
 assert.equal((await owner.request('/api/admin/users/'+a.id,'PATCH',{role:'admin',disabled:false,password:'a-secure-test-password'})).status,200);
 assert.equal((await a.request('/api/session')).data.user,null);
 assert.equal(f.store.db.prepare('SELECT role FROM users WHERE id=?').get(a.id).role,'admin');
 }finally{await f.close();}
});
test('root serves connected platform and retains the optional design reference under /preview/',async()=>{
 const f=await fixture();try{
 const r=await fetch(f.cfg.origin+'/');assert.equal(r.status,200);assert.equal(r.url,f.cfg.origin+'/');assert.match(await r.text(),/src="app.js"/);
 assert.equal((await fetch(f.cfg.origin+'/preview/')).status,200);
 }finally{await f.close();}
});
