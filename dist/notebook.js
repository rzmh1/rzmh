import { api, account } from './api.js';
import { escape as e } from './data.js';
import { empty, icon } from './ui.js';

export const notebookPage = () => `<div class="page-heading"><span class="eyebrow">أفكارك محفوظة</span><h1>دفتري وتنزيلاتي</h1><p>قصاصات محفوظة في حسابك، وملفات اخترت الاحتفاظ بها على هذا الجهاز.</p></div><div class="notebook-tabs"><a class="btn btn-outline" href="#/scratch">${icon('pen')} افتح ورقة المسودة</a></div><div id="notebook-root" aria-live="polite">جارٍ فتح الدفتر…</div>`;
export const cacheName = () => 'ruzmah-files-' + account.user.id;
export async function saveOffline(id, name) {
  const response = await fetch('/api/media/'+encodeURIComponent(id),{credentials:'same-origin'});
  if (!response.ok) throw Error('تعذر تنزيل الملف أو انتهت صلاحية الوصول');
  const blob=await response.blob();
  if(blob.size>30*1024*1024) throw Error('الحفظ على الجهاز يدعم ملفات حتى ٣٠ ميجابايت');
  const cache=await caches.open(cacheName());
  await cache.put('/offline-file/'+encodeURIComponent(id),new Response(blob,{headers:{'Content-Type':blob.type,'X-Ruzmah-Name':encodeURIComponent(name)}}));
}
export async function clearOffline() {
  if ('caches' in window) await Promise.all((await caches.keys()).filter(k=>k.startsWith('ruzmah-files-')).map(k=>caches.delete(k)));
  sessionStorage.removeItem('ruzmah-pending-tutor-image');
  localStorage.removeItem('ruzmah-pending-tutor-image');
}
export function mountNotebook(toast) {
  const root=document.querySelector('#notebook-root');
  let disposed=false;
  async function load(){
    try {
      const items=await api('/api/notebook');
      const cache='caches' in window?await caches.open(cacheName()):null;
      const files=cache?await cache.keys():[];
      if(disposed)return;
      root.innerHTML=`<div class="section-heading"><h2>قصاصاتي</h2><span>${items.length} / ١٠٠ قصاصة</span></div><div class="notebook-grid">${items.map(i=>`<article class="panel notebook-card" data-note="${e(i.id)}"><img data-note-image="${e(i.id)}" alt="${e(i.title)}" loading="lazy"><input aria-label="عنوان القصاصة" value="${e(i.title)}" maxlength="120"><time>${new Date(i.created_at).toLocaleDateString('ar-SA')}</time><div class="table-actions"><button class="btn btn-outline btn-sm" data-note-action="rename">حفظ العنوان</button><button class="btn btn-primary btn-sm" data-note-action="tutor">للـمدرس</button><button class="btn btn-outline btn-sm" data-note-action="download">تنزيل</button><button class="btn btn-outline btn-sm danger" data-note-action="delete">حذف</button></div></article>`).join('')}</div>${!items.length?empty('دفترك ينتظر أول فكرة','استخدم أداة القص أثناء المذاكرة ثم اختر الحفظ في الدفتر.','book'):''}<div class="section-heading spaced"><h2>الملفات على هذا الجهاز</h2></div><p class="muted">تُحفظ نسخة المتصفح حسب المساحة المتاحة وتُمسح عند الخروج. نزّل الملف للاستخدام دون اتصال بالكامل.</p>${files.map((f,i)=>`<div class="panel list-row"><span data-file-title="${i}"></span><div class="table-actions"><button class="btn btn-outline" data-file-open="${i}">تنزيل الملف</button><button class="btn btn-outline danger" data-file-delete="${i}">حذف النسخة</button></div></div>`).join('')||'<p>لم تحفظ ملفات على هذا الجهاز بعد.</p>'}`;
      for(const i of items){const note=await api('/api/notebook/'+i.id);if(disposed)return;const img=root.querySelector(`[data-note-image="${i.id}"]`);if(img)img.src=note.image;}
      for(let i=0;i<files.length;i++){
        const response=await cache.match(files[i]), name=decodeURIComponent(response.headers.get('X-Ruzmah-Name')||'ملف تعليمي');
        if(disposed)return;
        root.querySelector(`[data-file-title="${i}"]`).textContent=name;
        root.querySelector(`[data-file-open="${i}"]`).onclick=async()=>{const a=document.createElement('a'),url=URL.createObjectURL(await response.blob());a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
        root.querySelector(`[data-file-delete="${i}"]`).onclick=async()=>{await cache.delete(files[i]);await load();};
      }
    } catch(err){if(!disposed){root.textContent=err.message;toast(err.message);}}
  }
  async function click(ev){
    const b=ev.target.closest('[data-note-action]');if(!b)return;
    const card=b.closest('[data-note]'),id=card.dataset.note;b.disabled=true;
    try{
      if(b.dataset.noteAction==='delete'){await api('/api/notebook/'+id,{method:'DELETE',body:{}});await load();}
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
