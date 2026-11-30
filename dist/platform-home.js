import { db, escape as e, visibleSections, visibleCourses } from "./data.js";
import { icon, btn } from "./ui.js";
import { paymentNotice, subscriptionSection, storefrontSection } from "./storefront.js";
import { storeConfig, storeSections } from "./store-config.js";

export function platformHome() {
  const sections = visibleSections();
  const courses = visibleCourses();
  const config = storeConfig(db);
  const available = sections.filter(s => s.status !== "coming" && courses.some(c => c.sectionId === s.id));
  const featured = config.featuredCourseIds.length
    ? courses.filter(c => config.featuredCourseIds.includes(c.id))
    : courses;
  const courseList = featured.map(c => {
    const section = sections.find(s => s.id === c.sectionId);
    return `<a class="rz-preview-course" href="#/course/${encodeURIComponent(c.id)}">
      <span>${e(section?.title || c.subject || "دورة")}${c.subject && c.subject !== section?.title ? " · " + e(c.subject) : ""}</span>
      <strong>${e(c.title)}</strong><p>${e(c.description || "")}</p>
      <span class="rz-design-link">عن الدورة ${icon("arrow")}</span></a>`;
  }).join("");
  const heading = (section, fallback) => e(section.title === storeSections.find(item => item.id === section.id)?.title ? fallback : section.title);
  const benefits = [
    ["book", "دروس ودورات", "شروحات في القدرات والتحصيلي مرتّبة حسب المادة والمستوى."],
    ["target", "تدريب واختبارات", "بنك أسئلة واختبارات مع تصحيح ومراجعة للأخطاء."],
    ["calendar", "خطة مذاكرة", "مهام يومية موزّعة بحسب موعد اختبارك والوقت المتاح لك."],
    ["spark", "أدوات دراسة", "مدرّس ذكي، ودفتر قصاصات، وتنزيل للفيديوهات المرفوعة داخل رُزمة."],
  ];
  const sectionsMarkup = {
    exams: c => `<section class="container rz-design-section" id="exams"><h2>${heading(c, "المسارات التعليمية")}</h2><div class="rz-design-grid">${available.map(s => {
      const count = courses.filter(c => c.sectionId === s.id).length;
      return `<a class="rz-preview-course" href="#/section/${encodeURIComponent(s.id)}"><strong>${e(s.title)}</strong><p>${e(s.description)}</p><span class="rz-design-link">الدورات المتاحة (${count}) ${icon("arrow")}</span></a>`;
    }).join("")}</div></section>`,
    catalog: c => `<section class="container rz-design-section" id="catalog"><h2>${heading(c, "الدورات المنشورة")}</h2><div class="rz-design-grid">${courseList || "<p>تظهر الدورات هنا عند نشرها.</p>"}</div></section>`,
    features: c => `<section class="container rz-design-section" id="features"><h2>${heading(c, "وش توفر لك رُزمة؟")}</h2><div class="rz-marketing-benefits">${benefits.map(([ico, title, description]) => `<article class="rz-preview-course"><span class="rz-sample-icon">${icon(ico)}</span><h3>${title}</h3><p>${description}</p></article>`).join("")}</div></section>`,
    pricing: () => `<div class="storefront">${subscriptionSection({ marketing: true })}</div>`,
    start: c => `<section class="container rz-design-section" id="start"><h2>${heading(c, "الوصول إلى منصة الطالب")}</h2><p>منصة الطالب تجمع الدروس والتدريب والخطة في مساحة واحدة.</p></section>`,
  };
  return `<div class="rz-home rz-journey-home">
    <section class="container rz-design-hero"><div class="rz-design-copy">
      <h1>منصة رُزمة للقدرات والتحصيلي</h1>
      <p>دورات تأسيس، وتدريب واختبارات، وخطة مذاكرة تجمع استعدادك في مكان واحد.</p>
      <div class="hero-actions">${btn("منصة الطالب", "#/dashboard")} ${btn("استكشف المسارات", "#/sections", "outline")}</div>
    </div>
    <div class="rz-marketing-overview"><ul>${benefits.map(([ico, title]) => `<li><span aria-hidden="true">${icon(ico)}</span><strong>${title}</strong></li>`).join("")}</ul></div>
    </section>
    ${config.sections.filter(c => c.visible).map(c => sectionsMarkup[c.id] ? sectionsMarkup[c.id](c) : storefrontSection(c)).join("")}
    ${config.sections.some(c => c.id === "pricing" && c.visible) ? "" : `<div class="container">${paymentNotice({ marketing: true })}</div>`}
  </div>`;
}
