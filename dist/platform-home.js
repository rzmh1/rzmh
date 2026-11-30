import { db, escape as e, visibleSections } from "./data.js";
import { btn, icon } from "./ui.js";
import { storeConfig, storeSections } from "./store-config.js";

const features = [
  ["book", "دورات وشروحات", "محتوى مرتب حسب المسار والمادة، من التأسيس إلى المراجعة."],
  ["target", "تدريب واختبارات", "بنك أسئلة واختبارات تساعدك تعرف وين تحسّن مستواك."],
  ["calendar", "خطة مذاكرة", "توزيع للمذاكرة بحسب موعد اختبارك والوقت اللي تقدر تخصصه."],
  ["spark", "أدوات دراسة", "مدرّس ذكي، دفتر قصاصات، وتنزيل فيديوهات الدروس المتاحة."],
];

export function platformHome() {
  const config = storeConfig(db);
  const sections = visibleSections();
  const heading = (section, fallback) => e(
    section.title === storeSections.find(item => item.id === section.id)?.title
      ? fallback : section.title,
  );
  const band = (section, title, body) => `<section class="rz-intro-band" id="${section.id}">
    <h2>${heading(section, title)}</h2>${body}
  </section>`;
  const sectionsMarkup = {
    exams: section => band(section, "مسارات الاستعداد", `<div class="rz-intro-paths">${sections.map(path => `
      <article><span class="rz-intro-path-icon">${icon(path.icon || "book")}</span>
        <h3>${e(path.title)}</h3>
        ${path.status === "coming" ? '<p class="rz-intro-coming">قريبًا</p>' : ""}
        <p>${e(path.description || "")}</p>
      </article>`).join("")}</div>`),
    features: section => band(section, "وش توفر لك رُزمة؟", `<dl class="rz-intro-features">${features.map(([ico, title, description]) => `
      <div><dt>${icon(ico)}<span>${title}</span></dt><dd>${description}</dd></div>`).join("")}</dl>`),
    catalog: section => band(section, "الدورات ومصادر التعلّم", `<p>تعرّف على المواد المشروحة والمدرسين والمصادر المنشورة لكل مسار.</p>
      <a class="rz-intro-link" href="#/sections">دليل المسارات والدورات ${icon("arrow")}</a>`),
    pricing: section => band(section, "الباقات والأسعار", `<p>قارن مدد الاشتراك والمزايا المتاحة لكل باقة.</p>
      <a class="rz-intro-link" href="#/pricing">عرض الباقات والأسعار ${icon("arrow")}</a>`),
    qudrat: section => band(section, "الكمي واللفظي", "<p>يغطي مسار القدرات القسمين الكمي واللفظي، مع شروحات وتدريب لكل قسم.</p>"),
    stages: section => band(section, "التأسيس والتدريب", "<p>تبدأ الدورات بشرح المفاهيم، ثم تنتقل إلى تطبيقها على أسئلة واختبارات.</p>"),
    updates: section => band(section, "تحديثات المنصة", `<p>تابع المحتوى الجديد المنشور في رُزمة.</p><a class="rz-intro-link" href="#/updates">عرض التحديثات ${icon("arrow")}</a>`),
    start: section => band(section, "الوصول إلى منصة الطالب", "<p>تسجيل الدخول وإدارة الحساب من خلال منصة الطالب.</p>"),
    faq: section => band(section, "الأسئلة الشائعة", `<div class="rz-intro-faq">${config.faq.map(([question, answer]) => `
      <details><summary>${e(question)}${icon("plus")}</summary><p>${e(answer)}</p></details>`).join("")}</div>`),
  };

  return `<div class="rz-home rz-intro">
    <section class="rz-intro-hero">
      <div class="container rz-intro-hero-inner">
        <div class="rz-intro-copy">
          <h1>منصة رُزمة للقدرات والتحصيلي</h1>
          <p>منصة تعليمية تجمع شرح المواد، والتدريب على الأسئلة، وخطة المذاكرة في مكان واحد.</p>
          ${btn("منصة الطالب", "#/dashboard")}
        </div>
        <div class="rz-intro-art" aria-hidden="true"><div class="rz-intro-paper"></div><div class="rz-intro-paper"></div><div class="rz-intro-paper"><span>رُزمة</span><i></i><i></i><i></i></div></div>
      </div>
    </section>
    <div class="container rz-intro-body">${config.sections.filter(section => section.visible)
      .map(section => sectionsMarkup[section.id]?.(section) || "").join("")}</div>
  </div>`;
}
