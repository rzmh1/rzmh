import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApp } from "../server/index.mjs";
import { config } from "../server/config.mjs";
import { passwordHash } from "../server/security.mjs";

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "ruzmah-page-builder-"));
  const cfg = config({
    DATA_DIR: dir,
    APP_KEY: randomBytes(32).toString("base64"),
    APP_ORIGIN: "http://127.0.0.1:3000",
  });
  const app = createApp(cfg);
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  cfg.origin = "http://127.0.0.1:" + app.server.address().port;
  const id = randomUUID();
  app.store.db.prepare(
    "INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)",
  ).run(id,"owner@example.test","مالك رُزمة",await passwordHash("a-very-long-test-password"),"admin",new Date().toISOString());
  return {
    ...app,cfg,
    async close() {
      app.server.close();
      await once(app.server,"close");
      await rm(dir,{recursive:true,force:true});
    },
  };
}

async function browser(f) {
  let cookie="",csrf="";
  return {
    async request(path,{method="GET",body,headers={}}={}) {
      const res=await fetch(f.cfg.origin+path,{
        method,
        headers:{
          Origin:f.cfg.origin,
          ...(cookie?{Cookie:cookie}:{}),
          ...(csrf?{"X-CSRF-Token":csrf}:{}),
          ...(body?{"Content-Type":"application/json"}:{}),
          ...headers,
        },
        body:body===undefined?undefined:JSON.stringify(body),
        redirect:"manual",
      });
      if(res.headers.get("set-cookie"))cookie=res.headers.get("set-cookie").split(";")[0];
      const data=await res.json().catch(()=>null);
      if(data?.csrf)csrf=data.csrf;
      return {status:res.status,data,headers:res.headers};
    },
  };
}

test("page builder creates, previews, publishes, hides, orders and deletes isolated page sections",async()=>{
  const f=await fixture();
  try{
    const owner=await browser(f),guest=await browser(f);
    assert.equal((await guest.request("/api/admin/page-blocks")).status,401);
    const login=await owner.request("/api/auth/admin-login",{method:"POST",body:{email:"owner@example.test",password:"a-very-long-test-password"}});
    assert.equal(login.status,200);
    const draft={
      page:"home",placement:"hero",blockId:"hero-block1",title:"قسم تجريبي",
      order:20,visible:true,height:360,html:"<h2>قسم تجريبي</h2>",
      css:"h2{color:purple}",js:'document.body.dataset.ready="yes"',
    };
    const saved=await owner.request("/api/admin/page-blocks",{method:"POST",body:draft});
    assert.equal(saved.status,200);
    assert.equal(saved.data.status,"draft");
    assert.equal((await owner.request("/api/custom")).data.length,0);
    const preview=await owner.request("/api/admin/custom/preview",{method:"POST",body:draft});
    assert.equal(preview.status,200);
    assert.match(preview.data.url,/^\/custom\/preview\//);
    const published=await owner.request("/api/admin/page-blocks",{method:"POST",body:{...draft,publish:true}});
    assert.equal(published.status,200);
    const publicBlocks=(await owner.request("/api/custom")).data;
    assert.equal(publicBlocks.length,1);
    assert.equal(publicBlocks[0].page,"home");
    assert.equal(publicBlocks[0].placement,"hero");
    assert.equal(publicBlocks[0].title,"قسم تجريبي");
    const frame=await fetch(f.cfg.origin+"/custom/published/"+published.data.id);
    assert.equal(frame.status,200);
    assert.match(frame.headers.get("content-security-policy"),/sandbox allow-scripts/);
    assert.match(await frame.text(),/قسم تجريبي/);
    const list=await owner.request("/api/admin/page-blocks");
    assert.equal(list.status,200);
    assert.equal(list.data.blocks[0].activeVersionId,published.data.id);
    assert(list.data.versions.length>=2);
    assert.equal((await owner.request("/api/admin/page-blocks/hero-block1",{method:"PATCH",body:{visible:false}})).status,200);
    assert.equal((await owner.request("/api/custom")).data.length,0);
    assert.equal((await owner.request("/api/admin/page-blocks/hero-block1",{method:"PATCH",body:{visible:true,order:7,title:"عنوان محدث"}})).status,200);
    assert.equal((await owner.request("/api/custom")).data[0].title,"عنوان محدث");
    const updated=await owner.request("/api/admin/page-blocks",{method:"POST",body:{...draft,title:"إصدار ثان",html:"<h2>الإصدار الثاني</h2>",publish:true}});
    assert.equal(updated.status,200);
    const history=(await owner.request("/api/admin/page-blocks")).data.versions;
    assert(history.length>=3);
    const prior=history.find(v=>v.id===published.data.id);
    assert(prior);
    const restored=await owner.request("/api/admin/custom/"+prior.id,{method:"POST",body:{}});
    assert.equal(restored.status,200);
    const active=(await owner.request("/api/custom")).data[0];
    const restoredFrame=await fetch(f.cfg.origin+"/custom/published/"+active.id);
    assert.match(await restoredFrame.text(),/قسم تجريبي/);
    assert.equal((await owner.request("/api/admin/page-blocks/hero-block1",{method:"DELETE"})).status,200);
    assert.equal((await owner.request("/api/custom")).data.length,0);
    assert.equal((await owner.request("/api/admin/page-blocks")).data.blocks.length,0);
  }finally{await f.close();}
});

test("page builder rejects unknown targets, invalid slots and non-owner writes",async()=>{
  const f=await fixture();
  try{
    const owner=await browser(f),student=await browser(f);
    await owner.request("/api/auth/admin-login",{method:"POST",body:{email:"owner@example.test",password:"a-very-long-test-password"}});
    await student.request("/api/auth/register",{method:"POST",body:{email:"student@example.test",name:"طالب",password:"a-long-student-password"}});
    const payload={page:"home",placement:"dashboard-secret",blockId:"invalid-1",title:"غير صالح",html:"<p>test</p>",css:"",js:""};
    assert.equal((await owner.request("/api/admin/page-blocks",{method:"POST",body:payload})).status,400);
    assert.equal((await owner.request("/api/admin/page-blocks",{method:"POST",body:{...payload,page:"admin",placement:"top"}})).status,400);
    assert.equal((await student.request("/api/admin/page-blocks",{method:"POST",body:{...payload,placement:"hero"}})).status,403);
  }finally{await f.close();}
});
