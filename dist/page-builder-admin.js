import { api } from "./api.js";
import { escape as e } from "./data.js";
import { icon, notice } from "./ui.js";
import { createEditor } from "./assets/editor.bundle.js";

const pages = [
  ["home", "الواجهة الرئيسية للزوار"],
  ["student", "واجهة الطالب بالكامل"],
  ["dashboard", "لوحة الطالب / الرئيسية"],
  ["choose", "دوراتي واختيار المسارات"],
  ["sections", "المواد والأقسام"],
  ["section", "صفحة القسم"],
  ["course", "صفحة الدورة"],
  ["lesson", "صفحة الدرس"],
  ["tutor", "المدرس الذكي"],
  ["bank", "بنك الأسئلة"],
  ["tests", "قائمة الاختبارات"],
  ["quiz", "صفحة أداء الاختبار"],
  ["results", "نتائج الاختبار"],
  ["mistakes", "دفتر الأخطاء"],
  ["plan", "خطة المذاكرة"],
  ["progress", "الإنجازات والتقدم"],
  ["notebook", "دفتري والتنزيلات"],
  ["tools", "الأدوات"],
  ["subscription", "الاشتراك والحساب"],
  ["updates", "التحديثات"],
  ["about", "من نحن"],
];
const placements = {
  home: [["shell","تخصيص الواجهة كاملة (CSS)"],["top","بداية الصفحة"],["hero","بعد الواجهة الترحيبية"],["exams","بعد قسم الاختبارات"],["catalog","بعد الدورات"],["features","بعد المميزات"],["pricing","بعد الأسعار"],["faq","بعد الأسئلة الشائعة"],["bottom","نهاية الصفحة"]],
  student: [["shell","تخصيص مساحة الطالب كاملة (CSS)"],["top","بداية مساحة الطالب"],["bottom","نهاية مساحة الطالب"]],
  dashboard: [["shell","تخصيص لوحة الطالب كاملة (CSS)"],["top","بداية لوحة الطالب"],["hero","بعد بطاقة الترحيب والاختبار القادم"],["today","بعد مهام اليوم"],["extras","بعد المهام الإضافية"],["upcoming","بعد الأيام القادمة"],["timer","بعد مؤقت المذاكرة"],["courses","بعد دوراتي"],["accuracy","بعد دقة الإجابات"],["bottom","نهاية لوحة الطالب"]],
};
const pageLabel = value => pages.find(x=>x[0]===value)?.[1] || value;
let customHomeSections=[];
const slotLabel = (page,slot) => customHomeSections.find(x=>x.id===slot)?.title || (placements[page] || [["top","بداية الصفحة"],["bottom","نهاية الصفحة"]]).find(x=>x[0]===slot)?.[1] || slot;
const pageOptions = () => pages.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join("");
const slotOptions = page => [...(placements[page] || [["top","بداية الصفحة"],["bottom","نهاية الصفحة"]]), ...(page==="home"?customHomeSections.map(x=>[x.id,"بعد القسم: "+x.title]):[])].map(([id,label])=>'<option value="'+e(id)+'">'+e(label)+'</option>').join("");
const field = (name,label,value,type="text",extra="") => '<label class="field"><span>'+label+'</span><input name="'+name+'" type="'+type+'" value="'+e(value??"")+'" '+extra+'></label>';

export function mountPageBuilderAdmin(root, toast) {
  let disposed=false, editors={}, blocks=[], versions=[], activeLanguage="html", previewTimer=null, previewSeq=0, currentId=null;
  const destroyEditors=()=>{for(const editor of Object.values(editors))editor.destroy();editors={};};
  const newId=()=>crypto.randomUUID().replace(/-/g,"").slice(0,10);
  const read=()=>{
    const form=root.querySelector("#page-builder-form");
    return {
      page:form.elements.page.value,
      placement:form.elements.placement.value,
      blockId:form.elements.blockId.value,
      title:form.elements.title.value.trim() || "قسم مخصص",
      order:Number(form.elements.order.value)||100,
      visible:form.elements.visible.checked,
      height:Number(form.elements.height.value)||400,
      ...Object.fromEntries(Object.entries(editors).map(([k,v])=>[k,v.value()])),
    };
  };
  const setForm=value=>{
    const form=root.querySelector("#page-builder-form");
    if(!form)return;
    currentId=value.blockId||null;
    for(const key of ["page","placement","blockId","title","order","height"])
      if(value[key]!==undefined && form.elements[key]) form.elements[key].value=value[key];
    form.elements.placement.innerHTML=slotOptions(form.elements.page.value);
    form.elements.placement.value=value.placement||"bottom";
    form.elements.visible.checked=value.visible===undefined?true:Boolean(value.visible);
    for(const [lang,editor] of Object.entries(editors)) editor.set(value[lang]||"");
    root.querySelector("#page-builder-current").textContent=currentId?"تعديل قسم محفوظ":"قسم جديد";
    void preview();
  };
  const renderList=()=>{
    const host=root.querySelector("#page-builder-list");
    if(!host)return;
    host.innerHTML=blocks.length?blocks.map((b,i)=>{
      const status=b.activeVersionId?(b.visible?"منشور":"مخفي"):(b.latestStatus==="draft"?"مسودة":"غير منشور");
      return '<article class="page-builder-item"><div class="page-builder-item-main"><strong>'+e(b.title)+'</strong><span>'+e(pageLabel(b.page))+' · '+e(slotLabel(b.page,b.slot))+' · ترتيب '+b.sort_order+'</span><small>'+(status==="منشور"?"منشور على الموقع":status==="مخفي"?"مخفي عن الزوار":"لم يُنشر بعد")+'</small></div><div class="page-builder-item-actions"><button class="btn btn-outline btn-sm" data-pb-load="'+e(b.id)+'">تعديل</button><button class="btn btn-outline btn-sm" data-pb-toggle="'+e(b.id)+'">'+(b.visible?"إخفاء":"إظهار")+'</button><button class="btn btn-outline btn-sm" data-pb-move="up" data-id="'+e(b.id)+'" '+(i===0?"disabled":"")+'>↑</button><button class="btn btn-outline btn-sm" data-pb-move="down" data-id="'+e(b.id)+'" '+(i===blocks.length-1?"disabled":"")+'>↓</button><button class="btn btn-outline btn-sm danger" data-pb-delete="'+e(b.id)+'">حذف</button></div></article>';
    }).join(""):'<p class="muted">لا توجد أقسام مخصصة بعد. أنشئ أول قسم من المحرر.</p>';
  };
  const renderHistory=()=>{
    const host=root.querySelector("#page-builder-history");
    if(!host)return;
    host.innerHTML=versions.length?versions.map(v=>{
      const title=blocks.find(b=>b.id===v.blockId)?.title || v.blockId;
      return '<tr><td>'+e(title)+'</td><td>'+e(pageLabel(v.page))+' · '+e(slotLabel(v.page,v.placement))+'</td><td>'+e(new Date(v.created_at).toLocaleString("ar-SA"))+'</td><td>'+e(v.status)+'</td><td><button class="btn btn-outline btn-sm" data-pb-restore="'+e(v.id)+'">استعادة</button></td></tr>';
    }).join(""):'<tr><td colspan="5">لا توجد إصدارات محفوظة بعد.</td></tr>';
  };
  const loadList=async()=>{
    const [data,content]=await Promise.all([api("/api/admin/page-blocks"),api("/api/admin/content")]);
    blocks=data.blocks||[];
    versions=data.versions||[];
    customHomeSections=content.storefront?.customSections||[];
    const page=root.querySelector('[name="page"]'),placement=root.querySelector('[name="placement"]');
    if(page?.value==="home"&&placement){
      const current=placement.value;
      placement.innerHTML=slotOptions("home");
      placement.value=[...placement.options].some(o=>o.value===current)?current:"bottom";
    }
    renderList();
    renderHistory();
  };
  const preview=async()=>{
    if(disposed||!editors.html)return;
    const seq=++previewSeq;
    try{
      const result=await api("/api/admin/custom/preview",{method:"POST",body:read()});
      if(disposed||seq!==previewSeq)return;
      const frame=root.querySelector("#page-builder-preview");
      if(frame){frame.src=result.url;frame.height=read().height;}
      const status=root.querySelector("#page-builder-status");
      if(status)status.textContent="المعاينة محدثة. الكود يعمل في إطار معزول عن بيانات المنصة.";
    }catch(err){const status=root.querySelector("#page-builder-status");if(status)status.textContent=err.message;}
  };
  const schedulePreview=()=>{
    clearTimeout(previewTimer);
    previewTimer=setTimeout(()=>void preview(),800);
  };
  const reset=()=>{
    const form=root.querySelector("#page-builder-form");
    if(!form)return;
    const id=newId();
    form.elements.page.value="home";
    form.elements.placement.innerHTML=slotOptions("home");
    form.elements.placement.value="bottom";
    form.elements.blockId.value=id;
    form.elements.title.value="قسم جديد";
    form.elements.order.value=String(Math.max(0,...blocks.map(b=>b.sort_order||0))+10);
    form.elements.height.value="400";
    form.elements.visible.checked=true;
    for(const editor of Object.values(editors))editor.set("");
    currentId=null;
    root.querySelector("#page-builder-current").textContent="قسم جديد";
    root.querySelector("#page-builder-status").textContent="أنشئ القسم واكتب محتواه، ثم عاينه قبل النشر.";
    const frame=root.querySelector("#page-builder-preview");if(frame)frame.removeAttribute("src");
  };
  const loadBlock=async id=>{
    const value=await api("/api/admin/page-blocks/"+encodeURIComponent(id));
    setForm(value);
    root.querySelector("#page-builder-status").textContent="تم تحميل القسم. احفظ كمسودة أو انشر بعد المعاينة.";
  };
  const click=async ev=>{
    const button=ev.target.closest("button");
    if(!button)return;
    try{
      if(button.hasAttribute("data-pb-new")){reset();return;}
      if(button.hasAttribute("data-pb-preview")){await preview();return;}
      if(button.dataset.pbSave){
        const values=read();
        if(!values.title)throw Error("اكتب اسمًا للقسم.");
        button.disabled=true;
        await api("/api/admin/page-blocks",{method:"POST",body:{...values,publish:button.dataset.pbSave==="publish"}});
        toast(button.dataset.pbSave==="publish"?"تم نشر القسم في المكان المحدد.":"حُفظ القسم كمسودة.");
        await loadList();
        if(button.dataset.pbSave==="publish")root.querySelector("#page-builder-status").textContent="تم النشر. يظهر القسم في الصفحة والموضع المحددين.";
        else root.querySelector("#page-builder-status").textContent="حُفظت المسودة ولم تظهر للزوار.";
        return;
      }
      if(button.dataset.pbLoad){await loadBlock(button.dataset.pbLoad);return;}
      if(button.dataset.pbDelete){
        if(!confirm("حذف هذا القسم من الواجهة؟ ستبقى نسخه السابقة في سجل الإصدارات."))return;
        await api("/api/admin/page-blocks/"+encodeURIComponent(button.dataset.pbDelete),{method:"DELETE"});
        if(currentId===button.dataset.pbDelete)reset();
        await loadList();toast("تم حذف القسم من الواجهة مع الاحتفاظ بسجل نسخه.");return;
      }
      if(button.dataset.pbToggle){
        const item=blocks.find(x=>x.id===button.dataset.pbToggle);
        if(!item)return;
        await api("/api/admin/page-blocks/"+encodeURIComponent(item.id),{method:"PATCH",body:{visible:!item.visible}});
        await loadList();toast(item.visible?"تم إخفاء القسم.":"تم إظهار القسم.");return;
      }
      if(button.dataset.pbMove){
        const item=blocks.find(x=>x.id===button.dataset.id);
        if(!item)return;
        const siblings=blocks.filter(x=>x.page===item.page&&x.slot===item.slot).sort((a,b)=>a.sort_order-b.sort_order);
        const index=siblings.findIndex(x=>x.id===item.id),other=siblings[index+(button.dataset.pbMove==="up"?-1:1)];
        if(!other)return;
        await api("/api/admin/page-blocks/"+encodeURIComponent(item.id),{method:"PATCH",body:{order:other.sort_order}});
        await api("/api/admin/page-blocks/"+encodeURIComponent(other.id),{method:"PATCH",body:{order:item.sort_order}});
        await loadList();return;
      }
      if(button.dataset.pbRestore){
        if(!confirm("استعادة هذا الإصدار ونشره في مكانه؟"))return;
        await api("/api/admin/custom/"+encodeURIComponent(button.dataset.pbRestore),{method:"POST",body:{}});
        await loadList();toast("تم استعادة الإصدار ونشره.");return;
      }
      if(button.dataset.pbCodeTab){
        activeLanguage=button.dataset.pbCodeTab;
        for(const lang of ["html","css","js"])root.querySelector("#pb-editor-"+lang).classList.toggle("hidden",lang!==activeLanguage);
        root.querySelectorAll("[data-pb-code-tab]").forEach(x=>x.classList.toggle("active",x===button));
      }
    }catch(err){toast(err.message||"تعذر تنفيذ التعديل.");}
    finally{button.disabled=false;}
  };
  const change=ev=>{
    if(ev.target.name==="page"){
      const select=root.querySelector('[name="placement"]');
      const previous=select.value;
      select.innerHTML=slotOptions(ev.target.value);
      select.value=[...select.options].some(o=>o.value===previous)?previous:(select.options[0]?.value||"bottom");
      schedulePreview();
    }else if(["placement","height","title","order","visible"].includes(ev.target.name))schedulePreview();
  };
  const render=()=>{
    root.innerHTML='<div class="admin-bar"><div><h2>محرر الصفحات والأقسام</h2><p class="muted">أضف أقسامًا إلى الواجهة الرئيسية أو مساحة الطالب أو أي صفحة محددة، وتحكم في ترتيبها وظهورها.</p></div><span class="badge badge-purple">Page Builder</span></div>'+
      notice("يمكنك إضافة HTML كقسم جديد، أو ترك HTML فارغًا وكتابة CSS لتعديل الموضع الذي اخترته فقط. تنسيق CSS الأساسي يُحصر في القسم المستهدف، بينما HTML وJavaScript يعملان داخل إطار معزول لا يصل إلى جلسات الطلاب أو بيانات الحسابات أو شبكة المنصة.", "lock")+
      '<div class="page-builder-layout"><section class="panel page-builder-editor-panel"><div class="admin-bar"><h3>محرر القسم</h3><span id="page-builder-current" class="badge">قسم جديد</span></div>'+
      '<form id="page-builder-form"><div class="form-grid">'+
      '<label class="field"><span>أين تريد الإضافة؟</span><select name="page">'+pageOptions()+'</select></label>'+
      '<label class="field"><span>موضع القسم داخل الصفحة</span><select name="placement">'+slotOptions("home")+'</select></label>'+
      field("title","اسم القسم","قسم جديد")+
      field("blockId","معرّف القسم",newId(),"text",'readonly dir="ltr"')+
      field("order","ترتيب الظهور","100","number",'min="0" max="1000"')+
      field("height","ارتفاع المعاينة بالبكسل","400","number",'min="180" max="1600"')+
      '<label class="checkbox field"><input name="visible" type="checkbox" checked><span>إظهار القسم بعد النشر</span></label></div>'+
      '<div class="editor-toolbar"><div class="editor-tabs">'+["html","css","js"].map(lang=>'<button type="button" class="tab '+(lang==="html"?"active":"")+'" data-pb-code-tab="'+lang+'">'+(lang==="js"?"JavaScript":lang.toUpperCase())+'</button>').join("")+'</div></div>'+
      '<div id="pb-editor-html" class="code-editor" dir="ltr"></div><div id="pb-editor-css" class="code-editor hidden" dir="ltr"></div><div id="pb-editor-js" class="code-editor hidden" dir="ltr"></div>'+
      '<div class="modal-actions"><button type="button" class="btn btn-outline" data-pb-new>قسم جديد</button><button type="button" class="btn btn-light" data-pb-preview>تحديث المعاينة</button><button type="button" class="btn btn-outline" data-pb-save="draft">حفظ مسودة</button><button type="button" class="btn btn-primary" data-pb-save="publish">نشر القسم</button></div></form>'+
      '<p id="page-builder-status" class="muted spaced" role="status">المعاينة تتحدث أثناء الكتابة. احفظ كمسودة أو انشر بعد التأكد.</p><iframe id="page-builder-preview" class="custom-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" title="معاينة القسم المخصص" height="400"></iframe></section>'+
      '<section class="panel page-builder-list-panel"><div class="admin-bar"><h3>الأقسام المضافة</h3><span class="badge">'+blocks.length+'</span></div><div id="page-builder-list"></div></section></div>'+
      '<section class="panel spaced"><div class="admin-bar"><h3>سجل الإصدارات والاستعادة</h3><span class="muted">آخر ١٠٠ إصدار</span></div><div class="admin-table-wrap"><table><thead><tr><th>القسم</th><th>الموضع</th><th>التاريخ</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody id="page-builder-history"></tbody></table></div></section>';
    for(const lang of ["html","css","js"])editors[lang]=createEditor(root.querySelector("#pb-editor-"+lang),lang,"",schedulePreview);
    renderList();renderHistory();
  };
  const onChange=ev=>change(ev);
  const onClick=ev=>void click(ev);
  const onSubmit=ev=>{if(ev.target.id==="page-builder-form")ev.preventDefault();};
  render();
  root.addEventListener("click",onClick);
  root.addEventListener("change",onChange);
  root.addEventListener("input",onChange);
  root.addEventListener("submit",onSubmit);
  void loadList().then(()=>{if(!disposed)reset();}).catch(err=>toast(err.message));
  return ()=>{
    disposed=true;clearTimeout(previewTimer);destroyEditors();
    root.removeEventListener("click",onClick);
    root.removeEventListener("change",onChange);
    root.removeEventListener("input",onChange);
    root.removeEventListener("submit",onSubmit);
  };
}
