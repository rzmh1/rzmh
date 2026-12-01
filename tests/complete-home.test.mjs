import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../dist/data.js';
import { platformHome } from '../dist/platform-home.js';
import { storeConfig } from '../dist/store-config.js';
test('connected redesigned home honors admin visibility and escapes custom headings',()=>{
 const saved=db.storefront;
 try{
  const config=storeConfig(db);
  db.storefront={...config,sections:config.sections.map((s)=>({...s,visible:['features','pricing'].includes(s.id),order:s.id==='features'?0:100,title:s.id==='pricing'?'<img onerror=alert(1)>':s.title}))};
  const html=platformHome();assert(html.indexOf('id="features"')<html.indexOf('id="pricing"'));assert(!html.includes('id="catalog"'));assert(html.includes('&lt;img onerror=alert(1)&gt;'));assert(!html.includes('<img onerror=alert(1)>'));
 }finally{db.storefront=saved;}
});
