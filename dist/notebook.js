import { api, account } from './api.js';
import { escape as e } from './data.js';
import { empty, icon } from './ui.js';

export const notebookPage = (view = "") => {
  const clips = view === "clips", downloads = view === "downloads";
  return `<header class="study-heading"><h1>${clips ? "دفتر القصاصات" : downloads ? "تنزيلاتي" : "دفتري وتنزيلاتي"}</h1></header>
    <nav class="notebook-tabs" aria-label="دفتر الطالب"><a class="btn btn-outline" href="#/notebook/clips" ${clips ? 'aria-current="page"' : ""}>دفتر القصاصات</a>
    <a class="btn btn-outline" href="#/notebook/downloads" ${downloads ? 'aria-current="page"' : ""}>تنزيلاتي</a>
    ${downloads ? "" : '<a class="btn btn-outline" href="#/scratch">افتح ورقة المسودة</a>'}
    ${clips ? "" : '<a class="btn btn-outline" href="/offline.html">مشغّل دون إنترنت</a>'}</nav>
    <div id="notebook-root" aria-live="polite">جارٍ التحميل…</div>`;
};
export const cacheName = () => 'ruzmah-files-' + account.user.id;
const cacheUrl = (kind,id) => new URL('/offline-'+kind+'/'+encodeURIComponent(id),location.origin).href;

export async function saveOffline(id, name, { kind = 'file', onProgress = () => {} } = {}) {
  if (!('caches' in window)) throw Error('ميزة الحفظ دون إنترنت غير مدعومة في هذا المتصفح');
  const cache = await caches.open(cacheName());
  const key = cacheUrl(kind === 'video' ? 'video' : 'file', id);
  if (await cache.match(key)) return { alreadySaved: true };
  if (kind === 'video' && navigator.storage?.persist) {
    try { await navigator.storage.persist(); } catch {}
  }
  const safeName = String(name || (kind === 'video' ? 'فيديو الدرس.mp4' : 'ملف تعليمي'))
    .replace(/[\\/:*?"<>|]/g, '-').slice(0, 140);
  const response = await fetch('/api/media/'+encodeURIComponent(id)+(kind === 'video' ? '?offline=1' : ''), {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw Error(response.status === 403 ? 'لا تملك صلاحية تنزيل هذا الفيديو' : 'تعذر تنزيل الملف أو انتهت صلاحية الوصول');
  const mime = response.headers.get('Content-Type') || '';
  if (kind === 'video' && !mime.startsWith('video/')) throw Error('الملف المرتبط بالدرس ليس فيديو صالحًا للتنزيل');
  const total = Number(response.headers.get('Content-Length')) || 0;
  if (kind !== 'video' && total > 30 * 1024 * 1024) throw Error('حفظ الملفات يدعم ملفات حتى ٣٠ ميجابايت');
  if (kind === 'video' && total && navigator.storage?.estimate) {
    const estimate = await navigator.storage.estimate().catch(() => null);
    const available = estimate?.quota && Number.isFinite(estimate.usage)
      ? estimate.quota - estimate.usage
      : 0;
    if (available && total > available * 0.9)
      throw Error('المساحة المتاحة على جهازك لا تكفي لحفظ هذا الفيديو');
  }
  const headers = new Headers(response.headers);
  headers.set('X-Ruzmah-Name', encodeURIComponent(safeName));
  headers.set('X-Ruzmah-Offline-Type', kind);
  headers.set('X-Ruzmah-Asset', id);
  let loaded = 0;
  if (response.body?.tee) {
    const [cacheStream, progressStream] = response.body.tee();
    const cacheWrite = cache.put(key, new Response(cacheStream, { status: 200, headers }));
    const reader = progressStream.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        onProgress({ loaded, total, percent: total ? Math.min(100, Math.round(loaded / total * 100)) : null });
      }
    } finally {
      reader.releaseLock();
    }
    await cacheWrite;
  } else {
    const blob = await response.blob();
    if (kind !== 'video' && blob.size > 30 * 1024 * 1024) throw Error('حفظ الملفات يدعم ملفات حتى ٣٠ ميجابايت');
    await cache.put(key, new Response(blob, { status: 200, headers }));
    loaded = blob.size;
    onProgress({ loaded, total: loaded, percent: 100 });
  }
  return { alreadySaved: false, size: loaded };
}

export async function clearOffline() {
  if ('caches' in window) await Promise.all((await caches.keys()).filter(k=>k.startsWith('ruzmah-files-')).map(k=>caches.delete(k)));
  sessionStorage.removeItem('ruzmah-pending-tutor-image');
  localStorage.removeItem('ruzmah-pending-tutor-image');
}

export function mountNotebook(toast, view = "") {
  const root=document.querySelector('#notebook-root');
  let disposed=false;
  async function load(){
    try {
      const items=view === 'downloads' ? [] : await api('/api/notebook');
      const cache=view !== 'clips' && 'caches' in window?await caches.open(cacheName()):null;
      const keys=cache?await cache.keys():[];
      const videos=keys.filter(k=>new URL(k.url).pathname.startsWith('/offline-video/'));
      const files=keys.filter(k=>new URL(k.url).pathname.startsWith('/offline-file/'));
      if(disposed)return;
      root.innerHTML=`<section ${view === "downloads" ? "hidden" : ""}><div class="section-heading"><h2>قصاصاتي</h2><span>${items.length} / ١٠٠ قصاصة</span></div><div class="notebook-grid">${items.map(i=>`<article class="panel notebook-card" data-note="${e(i.id)}"><img data-note-image="${e(i.id)}" alt="${e(i.title)}" loading="lazy"><input aria-label="عنوان القصاصة" value="${e(i.title)}" maxlength="120"><time>${new Date(i.created_at).toLocaleDateString('ar-SA')}</time><div class="table-actions"><button class="btn btn-outline btn-sm" data-note-action="rename">حفظ العنوان</button><button class="btn btn-primary btn-sm" data-note-action="tutor">للـمدرس</button><button class="btn btn-outline btn-sm" data-note-action="download">تنزيل</button><button class="btn btn-outline btn-sm danger" data-note-action="delete">حذف</button></div></article>`).join('')}</div>${!items.length?empty('دفترك ينتظر أول فكرة','استخدم أداة القص أثناء المذاكرة ثم اختر الحفظ في الدفتر.','book'):''}
      </section><section ${view === "clips" ? "hidden" : ""}><div class="section-heading spaced"><h2>الفيديوهات المحفوظة دون إنترنت</h2><span>${videos.length} فيديو</span></div>
      ${videos.map((key,i)=>{const id=decodeURIComponent(new URL(key.url).pathname.split('/').pop());return `<div class="panel list-row"><span data-video-title="${i}">فيديو محفوظ</span><div class="table-actions"><a class="btn btn-primary btn-sm" href="/offline.html#video=${encodeURIComponent(id)}">تشغيل دون إنترنت</a><button class="btn btn-outline danger btn-sm" data-offline-video-delete="${e(id)}">حذف</button></div></div>`;}).join('')||'<p class="muted">لم تحفظ فيديوهات على هذا الجهاز بعد.</p>'}
      <div class="section-heading spaced"><h2>الملفات على هذا الجهاز</h2></div><p class="muted">ملفات الدروس المحفوظة على هذا الجهاز.</p>${files.map((f,i)=>`<div class="panel list-row"><span data-file-title="${i}"></span><div class="table-actions"><button class="btn btn-outline" data-file-open="${i}">تنزيل الملف</button><button class="btn btn-outline danger" data-file-delete="${i}">حذف النسخة</button></div></div>`).join('')||'<p>لم تحفظ ملفات على هذا الجهاز بعد.</p>'}</section>`;
      for(const i of items){const note=await api('/api/notebook/'+i.id);if(disposed)return;const img=root.querySelector(`[data-note-image="${i.id}"]`);if(img)img.src=note.image;}
      for(let i=0;i<videos.length;i++){
        const response=await cache.match(videos[i]);
        if(disposed) return;
        const title=root.querySelector(`[data-video-title="${i}"]`);
        if(title) title.textContent=decodeURIComponent(response?.headers.get('X-Ruzmah-Name')||'فيديو محفوظ');
      }
      for(let i=0;i<files.length;i++){
        const response=await cache.match(files[i]), name=decodeURIComponent(response.headers.get('X-Ruzmah-Name')||'ملف تعليمي');
        if(disposed)return;
        root.querySelector(`[data-file-title="${i}"]`).textContent=name;
        root.querySelector(`[data-file-open="${i}"]`).onclick=async()=>{const a=document.createElement('a'),url=URL.createObjectURL(await response.blob());a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
        root.querySelector(`[data-file-delete="${i}"]`).onclick=async()=>{if(confirm('تحذف النسخة المحلية من الملف؟')){await cache.delete(files[i]);await load();}};
      }
    } catch(err){if(!disposed){root.textContent=err.message;toast(err.message);}}
  }
  async function click(ev){
    const videoDelete=ev.target.closest('[data-offline-video-delete]');
    if(videoDelete){
      if (!confirm('تحذف نسخة الفيديو من هذا الجهاز؟')) return;
      videoDelete.disabled=true;
      try{
        const cache=await caches.open(cacheName());
        await cache.delete(cacheUrl('video',videoDelete.dataset.offlineVideoDelete));
        await load();toast('حُذف الفيديو من هذا الجهاز');
      }catch(err){toast(err.message);}finally{videoDelete.disabled=false;}
      return;
    }
    const b=ev.target.closest('[data-note-action]');if(!b)return;
    const card=b.closest('[data-note]'),id=card.dataset.note;b.disabled=true;
    try{
      if(b.dataset.noteAction==='delete' && confirm('تحذف القصاصة من حسابك؟')){await api('/api/notebook/'+id,{method:'DELETE',body:{}});await load();}
      if(b.dataset.noteAction==='rename'){await api('/api/notebook/'+id,{method:'PATCH',body:{title:card.querySelector('input').value}});toast('حُفظ العنوان');}
      if(['tutor','download'].includes(b.dataset.noteAction)){
        const note=await api('/api/notebook/'+id);
        if(b.dataset.noteAction==='tutor'){sessionStorage.setItem('ruzmah-pending-tutor-image',note.image);location.hash='#/tutor';}
        else {const a=document.createElement('a');a.href=note.image;a.download=note.title+'.png';a.click();}
      }
    }catch(err){toast(err.message);}finally{b.disabled=false;}
  }
  root.addEventListener('click',click);void load();
  return()=>{disposed=true;root.removeEventListener('click',click);};
}
