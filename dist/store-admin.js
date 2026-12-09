import { db, reloadContent, saveDb, escape as e } from "./data.js";
import { storeConfig } from "./store-config.js";
import { icon, notice } from "./ui.js";

export function mountStoreAdmin(toast) {
  const root = document.querySelector("#live-admin-root");
  if (!root) return () => {};
  let disposed = false;
  const field = (name, label, value = "", type = "text") =>
    `<div class="field"><label>${label}${type === "textarea" ? `<textarea name="${name}">${e(value)}</textarea>` : `<input name="${name}" type="${type}" value="${e(value)}">`}</label></div>`;
  const customField = (name,label,value="",type="text") =>
    `<label class="field"><span>${label}</span>${type==="textarea"?`<textarea data-custom-field="${name}">${e(value)}</textarea>`:`<input data-custom-field="${name}" type="${type}" value="${e(value)}">`}</label>`;
  const customSectionRow = (s={}) => {
    const id=s.id || "section-"+crypto.randomUUID().replace(/-/g,"").slice(0,8);
    return `<details class="store-admin-section store-admin-custom-section" data-custom-store-section data-id="${e(id)}" open>
      <summary>${e(s.label||"قسم مخصص جديد")} ${icon("down")}</summary>
      <div class="form-grid">
        ${customField("label","اسم القسم في الإدارة",s.label||"قسم جديد")}
        ${customField("eyebrow","العبارة التمهيدية",s.eyebrow||"")}
        ${customField("title","عنوان القسم",s.title||"عنوان جديد","text")}
        ${customField("description","وصف القسم",s.description||"","textarea")}
        ${customField("content","محتوى إضافي",s.content||"","textarea")}
        ${customField("order","ترتيب القسم",s.order||100,"number")}
        <label class="checkbox field"><input data-custom-field="visible" type="checkbox" ${s.visible===false?"":"checked"}><span>إظهار القسم</span></label>
      </div>
      <button type="button" class="btn btn-outline danger btn-sm spaced" data-remove-store-section>حذف هذا القسم</button>
    </details>`;
  };
  const faqRow = (q = "", a = "") =>
    `<div class="store-admin-faq-row">${field("faqQuestion", "السؤال", q)}${field("faqAnswer", "الإجابة", a, "textarea")}<button class="btn btn-outline btn-sm" type="button" data-remove-store-faq>حذف السؤال</button></div>`;
  async function load() {
    try {
      await reloadContent();
      if (disposed) return;
      const v = storeConfig(db);
      root.innerHTML = `<div class="admin-bar"><h2>إدارة واجهة المتجر</h2><a class="btn btn-outline btn-sm" href="#/">عرض المتجر ${icon("arrow")}</a></div>${notice("تحكم في أقسام الصفحة الرئيسية للزوار: أضف قسمًا جديدًا، غيّر محتواه وترتيبه، أخفه أو احذفه. استخدم «محرر الصفحات والأقسام» لإضافة HTML وCSS وJavaScript إلى موضع محدد داخل الواجهة أو مساحة الطالب.")}<form id="store-content-form">
      <section class="panel"><h3>الأقسام الأساسية</h3><p>يمكنك تعديل العناوين والوصف والترتيب وإخفاء أي قسم أساسي. تبقى الأقسام الأصلية محفوظة حتى لو أخفيتها.</p><div class="stack spaced">${v.sections.filter(s=>!s.custom).map(s => `<details class="store-admin-section"><summary>${e(s.label)} ${icon("down")}</summary><div class="form-grid">${field(s.id + "-title", "العنوان", s.title, "textarea")}${field(s.id + "-eyebrow", "العبارة التمهيدية", s.eyebrow)}${field(s.id + "-description", "الوصف", s.description, "textarea")}${field(s.id + "-order", "الترتيب", s.order, "number")}<label class="checkbox"><input type="checkbox" name="${s.id}-visible" ${s.visible ? "checked" : ""}><span>إظهار القسم</span></label></div></details>`).join("")}</div></section>
      <section class="panel spaced"><div class="admin-bar"><h3>أقسام جديدة من تصميمك</h3><button type="button" class="btn btn-outline btn-sm" data-add-store-section>${icon("plus")} إضافة قسم</button></div><p class="muted">أنشئ أقسامًا إضافية للصفحة الرئيسية، واكتب عنوانها ووصفها ومحتواها، ثم رتّبها مع بقية الأقسام.</p><div id="store-admin-custom-sections" class="stack spaced">${v.customSections.map(customSectionRow).join("")}</div></section>
      <section class="panel spaced"><h3>بطاقتا التأسيس والتدريب</h3><div class="form-grid">${field("foundation", "وصف التأسيس", v.foundation, "textarea")}${field("training", "وصف التدريب", v.training, "textarea")}</div></section>
      <section class="panel spaced"><h3>البطاقات المختارة للرئيسية</h3><p>اترك الاختيارات فارغة لعرض المحتوى المنشور تلقائيًا. عرض الرئيسية مختصر؛ جميع العناصر متاحة في الكتالوج.</p><div class="grid-two"><fieldset><legend>الدورات</legend>${db.courses.map((c) => `<label class="checkbox"><input type="checkbox" name="featuredCourseIds" value="${c.id}" ${v.featuredCourseIds.includes(c.id) ? "checked" : ""}><span>${e(c.title)}${c.visible ? "" : " — مخفية"}</span></label>`).join("")}</fieldset><fieldset><legend>المدرسون والمصادر</legend>${(db.instructors || []).map((t) => `<label class="checkbox"><input type="checkbox" name="featuredInstructorIds" value="${t.id}" ${v.featuredInstructorIds.includes(t.id) ? "checked" : ""}><span>${e(t.name)}</span></label>`).join("") || "<p>أضف المصادر من قسم المدرسين أولًا.</p>"}</fieldset></div></section>
      <section class="panel spaced"><h3>الأسئلة الشائعة</h3><div id="store-admin-faq">${v.faq.map(([q, a]) => faqRow(q, a)).join("")}</div><button type="button" class="btn btn-outline spaced" data-add-store-faq>إضافة سؤال ${icon("plus")}</button></section>
      <section class="panel spaced"><h3>البريد الرسمي للتواصل</h3>${field("supportEmail", "بريد التواصل (يظهر في التذييل عند إدخاله)", v.supportEmail, "email")}</section>
      <div id="store-save-error" class="form-error" role="alert"></div><button class="btn btn-primary spaced" type="submit">حفظ ونشر محتوى المتجر ${icon("check")}</button></form>`;
    } catch (err) {
      if (!disposed) root.textContent = err.message;
    }
  }
  const click = (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-add-store-faq")) {
      if (root.querySelectorAll(".store-admin-faq-row").length >= 12) {
        toast("الحد الأقصى ١٢ سؤالًا.");
        return;
      }
      root.querySelector("#store-admin-faq").insertAdjacentHTML("beforeend", faqRow());
    }
    if (b.hasAttribute("data-remove-store-faq"))
      b.closest(".store-admin-faq-row").remove();
    if (b.hasAttribute("data-add-store-section")) {
      if (root.querySelectorAll("[data-custom-store-section]").length >= 20) {
        toast("الحد الأقصى ٢٠ قسمًا مخصصًا.");
        return;
      }
      root.querySelector("#store-admin-custom-sections").insertAdjacentHTML("beforeend",customSectionRow());
    }
    if (b.hasAttribute("data-remove-store-section"))
      b.closest("[data-custom-store-section]").remove();
  };
  const submit = async (ev) => {
    if (ev.target.id !== "store-content-form") return;
    ev.preventDefault();
    const f = ev.target, b = f.querySelector("button[type=submit]");
    b.disabled = true;
    try {
      const fd = new FormData(f), old = storeConfig(db);
      const customSections = [...f.querySelectorAll("[data-custom-store-section]")].map(row => {
        const value = name => row.querySelector('[data-custom-field="'+name+'"]');
        return {
          id:row.dataset.id,
          custom:true,
          label:value("label")?.value.trim() || "قسم مخصص",
          eyebrow:value("eyebrow")?.value.trim() || "",
          title:value("title")?.value.trim() || "عنوان القسم",
          description:value("description")?.value.trim() || "",
          content:value("content")?.value || "",
          order:Number(value("order")?.value)||100,
          visible:!!value("visible")?.checked,
        };
      });
      db.storefront = {
        sections: old.sections.filter(s=>!s.custom).map((s) => ({
          ...s,
          title: fd.get(s.id + "-title"),
          eyebrow: fd.get(s.id + "-eyebrow"),
          description: fd.get(s.id + "-description"),
          order: Number(fd.get(s.id + "-order")),
          visible: fd.has(s.id + "-visible"),
        })),
        customSections,
        foundation: fd.get("foundation"),
        training: fd.get("training"),
        featuredCourseIds: fd.getAll("featuredCourseIds"),
        featuredInstructorIds: fd.getAll("featuredInstructorIds"),
        supportEmail: fd.get("supportEmail").trim(),
        faq: fd.getAll("faqQuestion").map((q, i) => [q, fd.getAll("faqAnswer")[i]]),
      };
      await saveDb();
      toast("حُفظت أقسام المتجر ومحتواه ونُشرت للزوار.");
      await load();
    } catch (err) {
      root.querySelector("#store-save-error").textContent = err.message;
      toast(err.message);
    } finally {
      b.disabled = false;
    }
  };
  document.addEventListener("click", click);
  document.addEventListener("submit", submit);
  void load();
  return () => {
    disposed = true;
    document.removeEventListener("click", click);
    document.removeEventListener("submit", submit);
  };
}
