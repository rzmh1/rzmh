import { test as base, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
import { once } from 'node:events';
import { createApp } from '../../server/index.mjs';
import { config } from '../../server/config.mjs';
import { passwordHash } from '../../server/security.mjs';

// A real API and isolated SQLite database; no intercepted/mock browser responses.
const test = base.extend({
  app: [async ({}, use) => {
    const dir = await mkdtemp(join(tmpdir(), 'ruzmah-browser-'));
    const cfg = config({ DATA_DIR: dir, APP_KEY: randomBytes(32).toString('base64') });
    const app = createApp(cfg);
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    cfg.origin = `http://127.0.0.1:${app.server.address().port}`;
    const password = randomBytes(24).toString('base64url');
    for (const role of ['admin', 'student']) {
      const id = randomUUID();
      app.store.db.prepare('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)')
        .run(id, `${role}@example.test`, role === 'admin' ? 'مالك الاختبار' : 'طالب الاختبار', await passwordHash(password), role, new Date().toISOString());
      if (role === 'student') app.store.db.prepare('INSERT INTO subscriptions VALUES(?,?,?,?,?,?,NULL)')
        .run(randomUUID(), id, 'year', new Date().toISOString(), new Date(Date.now() + 86400000).toISOString(), 'active');
    }
    try { await use({ ...app, url: cfg.origin, password }); }
    finally {
      await new Promise((resolve, reject) => app.server.close(err => err ? reject(err) : resolve()));
      await rm(dir, { recursive: true, force: true });
    }
  }, { scope: 'worker' }],
});
test.beforeEach(async ({ app }) => {
  // Each scenario starts with independent rate counters; limit behavior is tested by the API suite.
  app.store.db.prepare('DELETE FROM rate_limits').run();
});
async function login(page, app, email) {
  const owner = email === "admin@example.test";
  const route = owner ? "admin-login" : "login";
  const form = owner ? "#admin-auth-form" : "#auth-form";
  await page.goto(`${app.url}/platform.html#/${route}`);
  await page.locator(`${form} input[name=email]`).fill(email);
  await page.locator(`${form} input[name=password]`).fill(app.password);
  await page.locator(`${form} button[type=submit]`).click();
  await expect(page.locator(form)).toHaveCount(0);
}
function trackFailures(page) {
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });
  return failures;
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`public RTL pages render without missing resources at ${viewport.width}px`, async ({ page, app }) => {
    const failures = trackFailures(page);
    await page.setViewportSize(viewport);
    for (const route of ['', 'sections', 'section/qudrat', 'section/tahsili', 'section/step', 'instructors', 'course/quant-basics', 'pricing', 'subscription/year', 'updates', 'about', 'login', 'signup', 'admin-login']) {
      await page.goto(`${app.url}/platform.html#/${route}`);
      await expect(page.locator('#main')).toBeVisible();
      await expect(page.locator('#main')).not.toContainText('تعذر الاتصال');
      expect(await page.locator('#main').innerText()).not.toHaveLength(0);
      expect(await page.locator('html').getAttribute('dir')).toBe('rtl');
      expect(await page.evaluate(() => getComputedStyle(document.body).direction)).toBe('rtl');
      const overflow = await page.evaluate(() => ({ok:document.documentElement.scrollWidth <= innerWidth+1, width:innerWidth,scrollWidth:document.documentElement.scrollWidth,items:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+2||e.getBoundingClientRect().left< -2).slice(0,10).map(e=>({class:String(e.className),width:e.getBoundingClientRect().width,left:e.getBoundingClientRect().left}))}));
      expect(overflow.ok,route+' '+JSON.stringify(overflow)).toBe(true);
    }
    await page.goto(`${app.url}/platform.html`);
    await page.locator('[data-action=theme]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter(f => f.family === 'Ruzmah').some(f => f.status === 'loaded');
    })).toBe(true);
    if (viewport.width < 500) {
      await page.locator('[data-action=mobile-menu]').click();
      await expect(page.locator('#main-nav')).toHaveClass(/open/);
      await page.keyboard.press('Escape');
      await expect(page.locator('#main-nav')).not.toHaveClass(/open/);
    }
    await page.screenshot({ path: `test-results/storefront-${viewport.width}.png`, fullPage: true });
    expect(failures).toEqual([]);
  });
}

test('registration, session persistence, login/logout and unpaid subscription gate', async ({ page, app }) => {
  const failures = trackFailures(page);
  const email = `${randomUUID()}@example.test`;
  await page.goto(`${app.url}/platform.html#/signup`);
  await page.locator('#auth-form input[name=name]').fill('طالب تسجيل جديد');
  await page.locator('#auth-form input[name=email]').fill(email);
  await page.locator('#auth-form input[name=password]').fill(app.password);
  await page.locator('#auth-form button[type=submit]').click();
  await expect(page).toHaveURL(/#\/sections$/);
  await page.reload();
  await expect(page.locator('[data-action=logout]')).toBeVisible();
  await page.goto(`${app.url}/platform.html#/journey`);
  await expect(page.locator('#main')).toContainText('منصة الطالب ضمن اشتراكك الشامل');
  await page.goto(`${app.url}/platform.html#/subscription/year`);
  await expect(page.locator('#main')).toContainText('99.99');
  await expect(page.locator('#main')).toContainText('الدفع غير متاح حاليًا');
  await expect(page.locator('#subscription-form')).toHaveCount(0);
  await page.locator('[data-action=logout]').click();
  await expect(page.locator('[data-action=logout]')).toHaveCount(0);
  await login(page, app, email);
  await page.goto(`${app.url}/platform.html#/admin`);
  await expect(page.locator('.admin-shell')).toHaveCount(0);
  expect(failures).toEqual([]);
});

test('owner dashboard loads every tab and the local CodeMirror editor', async ({ page, app }) => {
  const failures = trackFailures(page);
  await login(page, app, 'admin@example.test');
  await page.goto(`${app.url}/platform.html#/admin`);
  await expect(page.locator('.admin-shell')).toBeVisible();
  const tabs = await page.locator('[data-admin-tab]').evaluateAll(nodes => nodes.map(n => n.dataset.adminTab));
  expect(tabs.length).toBeGreaterThan(15);
  for (const tab of tabs) {
    await page.locator(`[data-admin-tab="${tab}"]`).click();
    await expect(page.locator(`[data-admin-tab="${tab}"]`)).toHaveClass('active');
    await expect(page.locator('#admin-content')).not.toContainText('جارٍ تحميل البيانات');
    await expect(page.locator('#admin-content')).not.toContainText('تعذر تحميل');
    if (tab === 'custom') await expect(page.locator('.cm-editor')).toHaveCount(3);
    if (tab === 'content-studio') {
      await expect(page.locator('#ai-studio-form')).toBeVisible();
      await expect(page.locator('#ai-pdf-file')).toHaveAttribute('accept', 'application/pdf,.pdf');
      await expect(page.locator('#ai-studio-form [name=createTest]')).toBeChecked();
    }
  }
  await page.locator('[data-admin-tab=storefront]').click();
  await page.locator('input[name=supportEmail]').fill('support@example.test');
  await page.locator('#store-content-form button[type=submit]').click();
  await expect(page.locator('#toast')).toContainText('حُفظ');
  await page.reload();
  await page.locator('[data-admin-tab=storefront]').click();
  await expect(page.locator('input[name=supportEmail]')).toHaveValue('support@example.test');
  expect(failures).toEqual([]);
});

test('subscribed student completes onboarding, saves choices and replans real content', async ({ page, app }) => {
  const failures = trackFailures(page);
  await login(page, app, 'student@example.test');
  await page.goto(`${app.url}/platform.html#/welcome`);
  const form = page.locator('#welcome-form');
  await expect(form).toHaveAttribute('data-key', 'sectionId');
  await form.locator('[name=sectionId][value=qudrat]').click();
  await expect(form).toHaveAttribute('data-key', 'examDate');
  const exam = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  await form.locator('[name=examDate]').fill(exam);
  await form.locator('button[type=submit]').click();
  await form.locator('[name=selfLevel][value=beginner]').click();
  await form.locator('[name=dailyMinutes][value="120"]').click();
  await expect(form).toHaveAttribute('data-key', 'foundation');
  await form.locator('[data-welcome-back]').click();
  await expect(form.locator('[name=dailyMinutes][value="120"]')).toBeChecked();
  await form.locator('button[type=submit]').click();
  await form.locator('[name=foundation]').first().click();
  await form.locator('[data-welcome-skip]').click();
  await expect(form).toHaveAttribute('data-key', 'summary');
  await expect(form).toContainText('120 دقيقة');
  await form.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/#\/plan$/);
  await expect(page.locator('#learning-root')).toContainText('جدول الخطة');
  await expect(page.locator(".study-week a")).toHaveCount(7);
  await page.goto(app.url+'/#/courses');
  await expect(page.locator('main h1')).toHaveText('دوراتي');
  await page.locator("#course-search").fill("بحث مستحيل");
  await expect(page.locator(".study-course-card")).toHaveCount(0);
  await page.locator("#course-search").clear();
  await expect(page.locator('#welcome-form')).toHaveCount(0);
  await page.locator('.study-course-card a').first().click();
  await expect(page.locator('main')).toContainText('دروس الدورة');
  await page.goBack();
  await expect(page.locator('main h1')).toHaveText('دوراتي');
  await page.goForward();
  await expect(page.locator('main')).toContainText('دروس الدورة');
  await page.goto(app.url+'/#/dashboard');
  await expect(page.locator('main')).toContainText('واصل من حيث توقفت');
  const shortcuts = page.locator('section.dash-shortcuts');
  await expect(shortcuts).toBeVisible();
  for (const route of ['bank', 'tests', 'mistakes', 'plan']) {
    await expect(shortcuts.locator(`a[href="#/${route}"]`)).toBeVisible();
  }
  for (const route of ['learning-settings', 'bank', 'tests', 'mistakes', 'scratch', 'subscription', 'tutor']) {
    await page.goto(`${app.url}/platform.html#/${route}`);
    await expect(page.locator('#main')).toBeVisible();
    await expect(page.locator('#main')).not.toContainText('تعذر الاتصال');
  }
  await page.goto(`${app.url}/platform.html#/learning-settings`);
  await expect(page.locator('#learning-settings input[name=targetScore]')).toHaveCount(0);
  await page.locator('#learning-settings input[name=hours]').fill('3');
  await page.locator('#learning-settings button[type=submit]').click();
  await expect(page).toHaveURL((url) => url.hash === "#/journey");
  await page.reload();
  const me = await page.evaluate(() => fetch('/api/learning/me').then(r => r.json()));
  expect(me.profile.dailyMinutes).toBe(180);
  expect(me.selectedCourseIds).toContain('quant-basics');
  expect(failures).toEqual([]);
});


test('subscribed student resumes the same quiz question after a full page reload', async ({ page, app }) => {
  const failures = trackFailures(page);
  await login(page, app, 'student@example.test');
  await page.goto(`${app.url}/platform.html#/tests`);
  await page.locator('[data-action=start-quiz]').first().click();
  await expect(page.locator('#main')).toContainText('السؤال 1 من');
  await page.locator('[data-action=quiz-next]').click();
  await expect(page.locator('#main')).toContainText('السؤال 2 من');
  const stored = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('ruzmah-quiz-index:'));
    return key ? localStorage.getItem(key) : null;
  });
  expect(stored).toBe('1');
  await page.reload();
  await expect(page.locator('#main')).toContainText('السؤال 2 من');
  expect(failures).toEqual([]);
});

for (const mobile of [false,true]) {
 test(`smart pen, four tools, real crop, server notebook and tutor handoff (${mobile?'touch':'mouse'})`,async({browser,app})=>{
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile});
  const page=await context.newPage(),failures=trackFailures(page);
  try{
   await login(page,app,'student@example.test');
   await page.goto(app.url+'/#/bank');
   await expect(page.locator('.question-card').first()).toBeVisible();
   await page.locator('.smart-launcher').click();
   await expect(page.locator('[data-smart-mode]')).toHaveCount(4);
   await page.locator('[data-smart-mode=pen]').click();
   await expect(page.locator('.smart-dock')).toBeHidden();
   await expect(page.locator('.smart-launcher')).toBeVisible();
   const box=await page.locator('.question-card').first().boundingBox();
   const from={x:box.x+30,y:box.y+45},to={x:box.x+130,y:box.y+95};
   async function draw(a,b){
    if(mobile){const cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...a,id:0}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...b,id:0}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
    else{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:6});await page.mouse.up();}
   }
   await draw(from,to);
   await expect.poll(()=>page.evaluate(()=>fetch('/api/student/ink?scope=bank').then(r=>r.json()).then(x=>x.length))).toBeGreaterThan(0);
   await page.locator('.smart-launcher').click();await page.locator('[data-smart-mode=marker]').click();await expect(page.locator('.smart-dock')).toBeHidden();await draw({...from,y:from.y+15},{...to,y:to.y+15});
   await page.locator('.smart-launcher').click();await page.locator('[data-smart-mode=eraser]').click();await expect(page.locator('.smart-dock')).toBeHidden();await draw(from,to);
   await expect.poll(()=>page.evaluate(()=>fetch('/api/student/ink?scope=bank').then(r=>r.json()).then(x=>x.at(-1)?.kind))).toBe('eraser');
   expect(await page.locator('.smart-ink').evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('none');
   await expect(page.locator('[data-smart-mode=select]')).toHaveCount(0);
   await page.locator('.smart-launcher').click();await page.locator('[data-smart-mode=crop]').click();await expect(page.locator('.smart-dock')).toBeHidden();
   const title = await page.locator(".question-card h3").boundingBox();
   await draw({x:title.x+4,y:title.y+4},{x:title.x+Math.min(title.width-4,250),y:title.y+Math.max(title.height,38)});
   await expect(page.locator('.smart-crop-actions')).toBeVisible({timeout:15000});
   await expect(page.locator('.study-crop-preview')).toHaveAttribute('src', /^data:image\/png;base64,/);
   await page.locator('[data-smart=save]').click();await expect(page.locator('#toast')).toContainText('حُفظت القصاصة');
   await page.goto(app.url+'/#/notebook');await expect(page.locator('.notebook-card')).not.toHaveCount(0);
   await expect(page.locator('[data-note-image]').first()).toHaveJSProperty('complete',true);
   await page.locator('.notebook-card input').first().fill('قصاصة مراجعة محفوظة');await page.locator('[data-note-action=rename]').first().click();await expect(page.locator('#toast')).toContainText('حُفظ');
   await page.reload();await expect(page.locator('.notebook-card input').first()).toHaveValue('قصاصة مراجعة محفوظة');
   await page.locator('[data-note-action=tutor]').first().click();await expect(page.locator('#tutor-file-name')).toContainText('قصاصة جاهزة');
   await page.screenshot({path:`test-results/tutor-crop-${mobile?'touch':'mouse'}.png`,fullPage:true});
   expect(failures).toEqual([]);
  }finally{await context.close();}
 });
}

test('admin PDF upload reaches real backend, retains draft for review and imports only individually approved questions',async({page,app})=>{
 const original=globalThis.fetch;let uploaded=0,deleted=0;
 const question={text:'ما قيمة س إذا كان س + ٢ = ٥؟',options:['١','٢','٣','٤'],correct:2,explanation:'بطرح ٢ من الطرفين نحصل على س = ٣.',difficulty:'تأسيس',skill:'معادلات'};
 // Only the external paid provider is simulated. Browser and application API/SQLite are real.
 const settings=app.store.setting('ai');app.store.saveSetting('ai',{...settings,enabled:true},{apiKey:'fixture-only-provider-key'});
 globalThis.fetch=async(url,options)=>{
   if(String(url)==='https://api.openai.com/v1/files'){uploaded++;return Response.json({id:'file-fixture'});}
   if(String(url)==='https://api.openai.com/v1/files/file-fixture'){deleted++;return Response.json({deleted:true});}
   if(String(url)==='https://api.openai.com/v1/responses')return Response.json({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({questions:[question,{...question,text:'سؤال ثانٍ غير معتمد لا يضاف؟'}],sourceSummary:'ملف حسابي للاختبار',warnings:[]})}]}],usage:{input_tokens:12,output_tokens:30}});
   return original(url,options);
 };
 try{
  const before=app.store.getContent().questions.length;
  await login(page,app,'admin@example.test');await page.goto(app.url+'/#/admin');
  await page.locator('[data-admin-tab=content-studio]').first().click();
  await page.locator('#ai-pdf-file').setInputFiles({name:'lesson.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% Disposable educational fixture\n%%EOF')});
  await page.locator('#ai-generate-btn').click();await expect(page.locator('[data-ai-question]')).toHaveCount(2);
  expect(uploaded).toBe(1);expect(deleted).toBe(1);expect(app.store.getContent().questions.length).toBe(before);
  await page.locator('[data-ai-question="0"] [name=approved]').check();
  await page.locator('[data-ai-question="0"] [name=question]').fill('سؤال راجعه المالك: ما قيمة س إذا كان س + ٢ = ٥؟');
  await page.reload();await page.locator('[data-admin-tab=content-studio]').first().click();await expect(page.locator('[data-ai-question]')).toHaveCount(2);
  await expect(page.locator('#ai-pdf-name')).toContainText('مسودة مستعادة');
  await expect(page.locator('[data-ai-question="0"] [name=question]')).toHaveValue('سؤال راجعه المالك: ما قيمة س إذا كان س + ٢ = ٥؟');
  await expect(page.locator('[data-ai-question="0"] [name=approved]')).toBeChecked();
  await page.locator('[data-ai-save-draft]').click();await expect(page.locator('#toast')).toContainText('تمت إضافة 1');
  expect(app.store.getContent().questions.length).toBe(before+1);
  const draftTest=app.store.getContent().tests.at(-1);expect(draftTest.visible).toBe(false);expect(draftTest.questionIds).toHaveLength(1);
 }finally{globalThis.fetch=original;app.store.saveSetting('ai',settings,settings.secrets);}
});

test('admin schedules a real daily test; student completes it and sees retained result',async({page,app})=>{
 await login(page,app,'admin@example.test');await page.goto(app.url+'/#/admin');
 await page.locator('[data-admin-tab=leaks]').first().click();
 await page.locator('#day-date').fill('2026-11-29');await page.locator('#day-title').fill('اختبار المراجعة اليومي');await page.locator('#day-test').selectOption('foundation-check');await page.locator('#leak-day-form [name=published]').check();await page.locator('#leak-day-form button[type=submit]').click();await expect(page.locator('#toast')).toContainText('حُفظ يوم');
 await login(page,app,'student@example.test');await page.goto(app.url+'/#/leaks');
 await expect(page.locator('.leak-day')).toContainText('اختبار المراجعة اليومي');
 await page.locator('.leak-day a').click();
 await expect(page.locator('.study-leak-question')).toHaveCount(1);
 await page.locator('.study-leak-day [data-action=start-quiz]').click();
 await expect(page.locator('.quiz-header')).toContainText('السؤال 1 من');
 const count=app.store.getContent().tests.find(t=>t.id==='foundation-check').questionIds.length;
 for(let i=0;i<count;i++){await expect(page.locator('.quiz-header')).toContainText('السؤال '+(i+1)+' من');await Promise.all([page.waitForResponse(r=>r.url().endsWith('/answer')&&r.request().method()==='POST'),page.locator('[data-quiz-answer]').first().click()]);if(i<count-1)await page.locator('[data-action=quiz-next]').click();}
 await page.locator('[data-action=finish-quiz]').click();await expect(page.locator('.result-score')).toBeVisible();
 await page.goto(app.url+'/#/leaks');await page.locator('.leak-day a').click();await expect(page.locator('.study-leak-day')).toContainText('آخر نتيجة');
});

test('all student and admin workspaces fit a mobile viewport and load real data',async({page,app})=>{
 const failures=trackFailures(page);await page.setViewportSize({width:390,height:844});
 await login(page,app,'student@example.test');
 for(const route of ['dashboard','choose','journey','learning-settings','bank','tests','mistakes','scratch','tutor','leaks','notebook','plan','progress','subscription','lesson/quant-basics/ratios']){
  await page.goto(app.url+'/#/'+route);await expect(page.locator('#main')).toBeVisible();await expect(page.locator('#main')).not.toContainText('تعذر تحميل');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route).toBe(true);
 }
 await page.screenshot({path:'test-results/student-mobile.png',fullPage:true});
 await login(page,app,'admin@example.test');await page.goto(app.url+'/#/admin');
 const tabs=await page.locator('.admin-nav [data-admin-tab]').evaluateAll(nodes=>nodes.map(n=>n.dataset.adminTab));
 for(const tab of tabs){
  await page.locator('.admin-menu-button').click();await page.locator('.admin-nav [data-admin-tab="'+tab+'"]').click();
  await expect(page.locator('#admin-content')).not.toContainText('جارٍ تحميل البيانات');await expect(page.locator('#admin-content')).not.toContainText('تعذر تحميل');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab).toBe(true);
 }
 await page.screenshot({path:'test-results/admin-mobile.png',fullPage:true});expect(failures).toEqual([]);
});

test('authorized lesson PDF downloads, saves on device, opens offline and clears on logout',async({page,app})=>{
 await login(page,app,'admin@example.test');
 const csrf=await page.evaluate(()=>fetch('/api/session').then(r=>r.json()).then(s=>s.csrf)),headers={'X-CSRF-Token':csrf,Origin:app.url};
 const bytes=Buffer.from('%PDF-1.4\n% Educational file for offline test only\n%%EOF');
 const initialized=await page.request.post(app.url+'/api/admin/assets/init',{headers,data:{name:'lesson-offline.pdf',mime:'application/pdf',size:bytes.length,courseId:'quant-basics',lessonId:'ratios'}});
 expect(initialized.status()).toBe(200);const asset=await initialized.json();
 expect((await page.request.put(app.url+'/api/admin/assets/'+asset.id+'/bytes',{headers,data:bytes})).status()).toBe(200);
 expect((await page.request.post(app.url+'/api/admin/assets/'+asset.id+'/complete',{headers,data:{parts:[]}})).status()).toBe(200);
 expect((await page.request.post(app.url+'/api/admin/assets/'+asset.id+'/link',{headers,data:{courseId:'quant-basics',lessonId:'ratios'}})).status()).toBe(200);
 await login(page,app,'student@example.test');await page.goto(app.url+'/#/lesson/quant-basics/ratios');
 await page.locator('[data-offline-file="'+asset.id+'"]').click();await expect(page.locator('#toast')).toContainText('حُفظ الملف');
 await page.goto(app.url+'/#/notebook');await expect(page.locator('[data-file-title]').first()).toContainText('lesson-offline.pdf');
 await page.context().setOffline(true);
 const downloadPromise=page.waitForEvent('download');await page.locator('[data-file-open]').first().click();const download=await downloadPromise;expect(download.suggestedFilename()).toBe('lesson-offline.pdf');
 await page.context().setOffline(false);
 await page.locator('[data-action=logout]').click();await expect(page.locator('[data-action=logout]')).toHaveCount(0);
 expect(await page.evaluate(()=>caches.keys().then(keys=>keys.filter(k=>k.startsWith('ruzmah-files-'))))).toEqual([]);
});

test('student can download a lesson video, open the offline library and play it without a network connection',async({page,app})=>{
 const dir=await mkdtemp(join(tmpdir(),'ruzmah-offline-video-'));
 try{
  const videoPath=join(dir,'offline-lesson.mp4');
  await exec('ffmpeg',['-nostdin','-y','-f','lavfi','-i','color=c=purple:s=320x240:d=1','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',videoPath]);
  const bytes=await readFile(videoPath);
  await login(page,app,'admin@example.test');
  const csrf=await page.evaluate(()=>fetch('/api/session').then(r=>r.json()).then(s=>s.csrf));
  const headers={'X-CSRF-Token':csrf,Origin:app.url};
  const initialized=await page.request.post(app.url+'/api/admin/assets/init',{headers,data:{name:'offline-lesson.mp4',mime:'video/mp4',size:bytes.length,courseId:'quant-basics',lessonId:'ratios'}});
  expect(initialized.status()).toBe(200);
  const asset=await initialized.json();
  expect((await page.request.put(app.url+'/api/admin/assets/'+asset.id+'/bytes',{headers,data:bytes})).status()).toBe(200);
  expect((await page.request.post(app.url+'/api/admin/assets/'+asset.id+'/complete',{headers,data:{parts:[]}})).status()).toBe(200);
  await expect.poll(()=>app.store.db.prepare('SELECT status FROM assets WHERE id=?').get(asset.id)?.status,{timeout:20000}).toBe('ready');
  expect((await page.request.post(app.url+'/api/admin/assets/'+asset.id+'/link',{headers,data:{courseId:'quant-basics',lessonId:'ratios'}})).status()).toBe(200);

  await login(page,app,'student@example.test');
  await page.goto(app.url+'/#/lesson/quant-basics/ratios');
  await expect(page.locator('[data-offline-video="'+asset.id+'"]')).toBeVisible();
  await page.locator('[data-offline-video="'+asset.id+'"]').click();
  await expect(page.locator('#toast')).toContainText('اكتمل تنزيل الفيديو');
  const cachedVideo=await page.evaluate(async id=>{for(const name of await caches.keys()){if(!name.startsWith('ruzmah-files-'))continue;const cache=await caches.open(name);for(const request of await cache.keys())if(new URL(request.url).pathname==='/offline-video/'+id)return true;}return false;},asset.id);
  expect(cachedVideo).toBe(true);
  await page.goto(app.url+'/offline.html');
  await expect(page.locator('#video-list')).toContainText('النسب والتناسب — البداية.mp4');
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  await page.context().setOffline(true);
  await page.goto(app.url+'/platform.html');
  await expect(page.locator('#video-list')).toContainText('النسب والتناسب — البداية.mp4');
  await page.locator('[data-play]').click();
  await page.waitForFunction(()=>{const video=document.querySelector('#offline-player');return !!video?.currentSrc.startsWith('blob:')&&video.readyState>=1;});
  await page.context().setOffline(false);
  await page.goto(app.url+'/platform.html');
  await page.locator('[data-action=logout]').click();
  await expect(page.locator('[data-action=logout]')).toHaveCount(0);
  expect(await page.evaluate(()=>caches.keys().then(keys=>keys.filter(k=>k.startsWith('ruzmah-files-'))))).toEqual([]);
 }finally{
  await rm(dir,{recursive:true,force:true});
 }
});

test('student navigation and long Arabic course labels fit desktop, laptop, tablet and small phones', async ({ page, app }) => {
  test.setTimeout(60000);
  await login(page, app, 'student@example.test');
  for (const width of [1440, 1024, 820, 412, 360]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['dashboard', 'courses', 'plan', 'practice', 'notebook/downloads']) {
      await page.goto(app.url + '/#/' + route);
      await expect(page.locator('.rz-student-app')).toBeVisible();
      await expect(page.locator('main h1').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), route + ' @ ' + width).toBe(true);
      if (width <= 900) {
        await expect(page.locator('.rz-mobile-nav a, .rz-mobile-nav button')).toHaveCount(4);
        await expect(page.locator('.rz-menu-trigger')).toBeVisible();
        await page.locator('.rz-menu-trigger').click();
        await expect(page.locator('#app-side')).toBeVisible();
        await expect(page.locator('.rz-menu-trigger')).toHaveAttribute('aria-expanded', 'true');
        await page.locator('.rz-menu-trigger').click();
      } else {
        await expect(page.locator('#app-side')).toBeVisible();
        const toggle = page.locator('.rz-side-toggle');
        await toggle.click();
        await expect(page.locator('.rz-student-app')).toHaveClass(/sidebar-compact/);
        await toggle.click();
        expect(await page.locator('.rz-student-links').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
      if (['dashboard','courses','plan','notebook/downloads'].includes(route)) await expect(page.locator('.smart-launcher')).toHaveCount(0);
    }
  }
});

test('marketing home leads to student entry and keeps the trial inside the signed-in area', async ({ page, app }) => {
  await page.goto(app.url + "/");
  await expect(page.locator("main h1")).toHaveText("كل ما تحتاجه لتستعد لاختبارك، في مكان واحد.");
  await expect(page.locator("main")).not.toContainText("جرّب درسًا مجانيًا");
  await expect(page.locator("header a", { hasText: "إنشاء حساب مجاني" })).toHaveCount(0);
  await expect(page.locator("header").getByRole("link", { name: "ابدأ الآن" })).toHaveCount(0);
  const menu = page.locator("header [data-action=mobile-menu]");
  await menu.click();
  await expect(page.locator("#main-nav a")).toHaveCount(6);
  await page.locator("#main-nav").getByText("الرئيسية", { exact: true }).click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await page.locator("main").getByRole("link", { name: "ابدأ الآن" }).click();
  const form = page.locator("#auth-form");
  await form.locator("[name=name]").fill("طالب تجربة المتجر");
  await form.locator("[name=email]").fill(randomUUID() + "@example.test");
  await form.locator("[name=password]").fill(app.password);
  await form.locator("button[type=submit]").click();
  await expect(page).toHaveURL(/#\/dashboard$/);
  await expect(page.locator("main")).toContainText("المحتوى المتاح لحسابك");
  await page.getByRole("link", { name: "افتح المعاينة" }).first().click();
  await expect(page).toHaveURL(/#\/lesson\//);
});
