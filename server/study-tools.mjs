import { randomUUID } from 'node:crypto';
import { fail, cleanText, jsonBody } from './security.mjs';
import { testVisible, questionVisible } from './learning-model.mjs';

// Additive tables only. Existing accounts, content and subscriptions are untouched.
export function studyTools(store) {
  const { db } = store;
  db.exec(`CREATE TABLE IF NOT EXISTS notebook_items(
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,image TEXT NOT NULL,source TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS notebook_owner ON notebook_items(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS study_ink(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scope TEXT NOT NULL,json TEXT NOT NULL,PRIMARY KEY(user_id,scope));
    CREATE TABLE IF NOT EXISTS leak_days(id TEXT PRIMARY KEY,day TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,test_id TEXT NOT NULL,published INTEGER NOT NULL DEFAULT 0,
    created_by TEXT REFERENCES users(id),updated_at TEXT NOT NULL);`);
  function access(user) {
    if (!user) fail(401,'سجّل الدخول للمتابعة');
  }
  function owner(user) { access(user); if (user.role !== 'admin') fail(403,'هذه العملية خاصة بالإدارة'); }
  return async ({ path, method, req, url, user, send }) => {
    if (path === '/api/notebook') {
      access(user);
      if (method === 'GET') {
        return send(db.prepare('SELECT id,title,source,created_at FROM notebook_items WHERE user_id=? ORDER BY created_at DESC').all(user.id)), true;
      }
      if (method === 'POST') {
        const b = await jsonBody(req, 6 * 1024 * 1024);
        const title = cleanText(b.title || 'قصاصة من رُزمة',120);
        const source = cleanText(b.source || '',300);
        if (!/^#\/[\w/?=&%.-]*$/.test(source) && source !== '') fail(400,'مصدر القصاصة غير صالح');
        if (typeof b.image !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.image)) fail(400,'احفظ صورة PNG صالحة');
        const encoded = b.image.split(',')[1], bytes = Buffer.from(encoded,'base64');
        if (bytes.length > 4 * 1024 * 1024 || bytes.length < 24 || bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' || bytes.toString('base64') !== encoded || bytes.readUInt32BE(16) > 6000 || bytes.readUInt32BE(20) > 6000) fail(400,'الصورة غير صالحة أو تجاوزت ٤ ميجابايت / ٦٠٠٠ بكسل');
        const usage = db.prepare('SELECT count(*) n,coalesce(sum(length(image)),0) size FROM notebook_items WHERE user_id=?').get(user.id);
        if (usage.n >= 100 || usage.size + b.image.length > 40 * 1024 * 1024) fail(409,'امتلأ الدفتر. احذف بعض القصاصات أولًا');
        const id = randomUUID();
        db.prepare('INSERT INTO notebook_items VALUES(?,?,?,?,?,?)').run(id,user.id,title,b.image,source,new Date().toISOString());
        return send({id},201), true;
      }
    }
    const item = /^\/api\/notebook\/([\w-]+)$/.exec(path);
    if (item) {
      access(user);
      const row = db.prepare('SELECT * FROM notebook_items WHERE id=? AND user_id=?').get(item[1],user.id);
      if (!row) fail(404,'القصاصة غير موجودة');
      if (method === 'GET') return send({id:row.id,title:row.title,image:row.image,source:row.source,created_at:row.created_at}), true;
      if (method === 'DELETE') { db.prepare('DELETE FROM notebook_items WHERE id=? AND user_id=?').run(row.id,user.id); return send({ok:true}), true; }
      if (method === 'PATCH') {
        const b = await jsonBody(req,1000), title = cleanText(b.title,120);
        if (!title) fail(400,'اكتب عنوانًا للقصاصة');
        db.prepare('UPDATE notebook_items SET title=? WHERE id=? AND user_id=?').run(title,row.id,user.id);
        return send({ok:true}), true;
      }
    }
    if (path === '/api/student/ink') {
      access(user);
      const scope = url.searchParams.get('scope') || '';
      if (!/^[\w/-]{1,200}$/.test(scope)) fail(400,'صفحة الرسم غير صالحة');
      if (method === 'GET') return send(JSON.parse(db.prepare('SELECT json FROM study_ink WHERE user_id=? AND scope=?').get(user.id,scope)?.json || '[]')), true;
      if (method === 'PUT') {
        const b = await jsonBody(req,1024*1024);
        if (!Array.isArray(b.strokes) || b.strokes.length>500 || b.strokes.some(s=>!['pen','marker','eraser'].includes(s.kind) || !/^#[0-9a-f]{6}$/i.test(s.color) || !Number.isFinite(s.size) || s.size<1 || s.size>40 || !Array.isArray(s.points) || s.points.length>10000 || s.points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1))) fail(400,'بيانات القلم غير صالحة');
        if (!db.prepare('SELECT 1 FROM study_ink WHERE user_id=? AND scope=?').get(user.id,scope) && db.prepare('SELECT count(*) n FROM study_ink WHERE user_id=?').get(user.id).n>=200) fail(409,'وصلت إلى حد صفحات الرسم المحفوظة');
        db.prepare('INSERT INTO study_ink VALUES(?,?,?) ON CONFLICT(user_id,scope) DO UPDATE SET json=excluded.json').run(user.id,scope,JSON.stringify(b.strokes));
        return send({ok:true}), true;
      }
    }
    if (path === '/api/leak-days' || path === '/api/admin/leak-days') {
      access(user);
      const administrative = path.includes('/admin/');
      if (administrative) owner(user);
      else if (!store.entitled(user)) fail(403,'اختبارات التسريبات ضمن اشتراكك');
      const content = store.getContent();
      if (method === 'GET') {
        const rows = db.prepare('SELECT id,day,title,test_id,published,updated_at FROM leak_days ORDER BY day DESC').all();
        const days = rows.filter(r=>administrative || (r.published && content.tests.some(t=>t.id===r.test_id && testVisible(content,t)))).map(r=>{
          const test=content.tests.find(t=>t.id===r.test_id);
          const result=db.prepare('SELECT id,result FROM attempts WHERE user_id=? AND test_id=? AND result IS NOT NULL ORDER BY started DESC LIMIT 1').get(user.id,r.test_id);
          return {...r,count:test?.questionIds.length||0,result:result?{id:result.id,correct:JSON.parse(result.result).correct,total:JSON.parse(result.result).total}:null};
        });
        const id = administrative ? null : url.searchParams.get("id");
        if (id) {
          const day = days.find(item => item.id === id);
          if (!day) fail(404, "هذا اليوم غير متاح");
          const test = content.tests.find(item => item.id === day.test_id);
          const questions = test.questionIds.flatMap(id => {
            const question = content.questions.find(item => item.id === id && questionVisible(content, item));
            return question ? [{ text: question.text, options: question.options }] : [];
          });
          return send({ ...day, questions }), true;
        }
        return send(days), true;
      }
      owner(user);
      if (method === 'POST') {
        const b=await jsonBody(req,3000), title=cleanText(b.title,120), day=cleanText(b.day,10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day || !title) fail(400,'أدخل عنوانًا وتاريخًا صحيحين');
        const test=content.tests.find(t=>t.id===b.testId);
        if (!test || !test.questionIds.length) fail(400,'اختر اختبارًا يحتوي أسئلة');
        if (b.published && (!testVisible(content,test)||test.questionIds.some(id=>!content.questions.some(q=>q.id===id&&questionVisible(content,q))))) fail(400,'اعتمد أسئلة الاختبار وانشره أولًا');
        if (db.prepare('SELECT id FROM leak_days WHERE test_id=? AND day<>?').get(test.id,day)) fail(409,'هذا الاختبار مرتبط بيوم آخر؛ أنشئ اختبارًا مستقلًا لهذا اليوم');
        const existing=db.prepare('SELECT id FROM leak_days WHERE day=?').get(day), id=existing?.id||randomUUID();
        db.prepare('INSERT INTO leak_days VALUES(?,?,?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET title=excluded.title,test_id=excluded.test_id,published=excluded.published,updated_at=excluded.updated_at').run(id,day,title,test.id,b.published===true?1:0,user.id,new Date().toISOString());
        store.audit(user.id,'leak.day.save',id,{day,testId:test.id,published:b.published===true});
        return send({id},existing?200:201), true;
      }
    }
    const dayMatch=/^\/api\/admin\/leak-days\/([\w-]+)$/.exec(path);
    if (dayMatch && method==='DELETE') { owner(user); db.prepare('DELETE FROM leak_days WHERE id=?').run(dayMatch[1]); store.audit(user.id,'leak.day.delete',dayMatch[1]); return send({ok:true}),true; }
    return false;
  };
}
