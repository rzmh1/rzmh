// Explicit local staging launcher. Never connects to or modifies production data.
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync, writeFileSync } from 'node:fs';
import { config } from '../server/config.mjs';
import { createApp } from '../server/index.mjs';
import { passwordHash } from '../server/security.mjs';
if (process.env.NODE_ENV === 'production' || process.env.DATA_DIR) throw Error('Start staging in a clean shell without production NODE_ENV or DATA_DIR');
if (!process.env.APP_KEY) {
 const envFile=resolve('.env.staging');
 if(!existsSync(envFile))writeFileSync(envFile,'APP_KEY='+randomBytes(32).toString('base64')+'\n',{mode:0o600,flag:'wx'});
 process.loadEnvFile(envFile);
}
const dataDir=resolve('runtime/staging');
const cfg=config({...process.env,DATA_DIR:dataDir,PORT:process.env.PORT||'3000',REQUIRE_EMAIL_VERIFICATION:'0'});
const app=createApp(cfg);
for(const [email,name,role] of [['review-admin@example.test','مدير المراجعة','admin'],['review-student@example.test','طالب المراجعة','student']]){
 if(app.store.db.prepare('SELECT id FROM users WHERE email=?').get(email))continue;
 const id=randomUUID(),password=randomBytes(18).toString('base64url');
 app.store.db.prepare('INSERT INTO users(id,email,name,password_hash,role,email_verified,created_at) VALUES(?,?,?,?,?,1,?)').run(id,email,name,await passwordHash(password),role,new Date().toISOString());
 if(role==='student')app.store.db.prepare('INSERT INTO subscriptions VALUES(?,?,?,?,?,?,NULL)').run(randomUUID(),id,'month',new Date().toISOString(),new Date(Date.now()+30*86400000).toISOString(),'active');
 console.log(JSON.stringify({stagingOnly:true,email,password}));
}
app.server.listen(cfg.port,'0.0.0.0',()=>console.log('Isolated staging ready on '+cfg.port));

for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>app.server.close(()=>process.exit(0)));
