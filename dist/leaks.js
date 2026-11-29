import { api } from './api.js';
import { escape as e } from './data.js';
import { icon, empty } from './ui.js';
export const leaksPage=()=>`<section class="leaks-page"><div class="page-heading"><span class="eyebrow">تدرّب يومًا بيوم</span><h1>التسريبات اليومية</h1><p>اختبارات ومراجعات يرتبها فريق رُزمة حسب التاريخ. اختر يومًا، ثم راجع إجاباتك والحلول بعد الاختبار.</p></div><div id="leaks-root" aria-live="polite">جارٍ تحميل الأيام…</div></section>`;
export function mountLeaks(toast){
  const root=document.querySelector('#leaks-root');if(!root)return()=>{};
  let disposed=false;
  void api('/api/leak-days').then(days=>{if(disposed)return;
    root.innerHTML=`<div class="leak-days-grid">${days.map(d=>`<article class="panel leak-day"><div class="leak-date"><span>${new Date(d.day+'T12:00Z').toLocaleDateString('ar-SA',{weekday:'long'})}</span><time datetime="${e(d.day)}">${new Date(d.day+'T12:00Z').toLocaleDateString('ar-SA',{year:'numeric',month:'long',day:'numeric'})}</time></div><h2>${e(d.title)}</h2><p>${d.count} سؤال مع مراجعة الحلول</p>${d.result?`<div class="notice">آخر نتيجة لك: ${d.result.correct} / ${d.result.total}</div><a class="btn btn-outline" href="#/results/${e(d.result.id)}">الإجابات والحلول</a>`:''}<button class="btn btn-primary" data-action="start-quiz" data-test="${e(d.test_id)}">${icon('clock')} ${d.result?'إعادة التدريب':'ابدأ اختبار اليوم'}</button></article>`).join('')}</div>${days.length?'':empty('الأيام الجديدة تظهر هنا','ستجد اختبار كل يوم بعد اعتماده ونشره من الإدارة.','calendar')}`;
  }).catch(err=>{if(!disposed){root.textContent=err.message;toast(err.message);}});
  return()=>{disposed=true;};
}
