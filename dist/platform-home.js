import { db, escape as e, visibleSections, visibleCourses } from "./data.js";
import { icon, btn } from "./ui.js";
import { account } from "./api.js";
import { previewLessonId } from "./course-policy.js";
import { paymentNotice, subscriptionSection, storefrontSection } from "./storefront.js";
import { storeConfig, storeSections } from "./store-config.js";

export function platformHome() {
  const sections = visibleSections();
  const courses = visibleCourses();
  const config = storeConfig(db);
  const available = sections.filter(s => s.status !== "coming" && courses.some(c => c.sectionId === s.id));
  const samples = courses.flatMap(course => {
    const lesson = course.lessons.find(l => l.id === previewLessonId(course));
    return lesson ? [{course, lesson}] : [];
  });
  const sample = samples.find(({lesson}) => (lesson.video || lesson.videoAssetId || lesson.videoUrl) && (!lesson.videoStatus || lesson.videoStatus === "ready")) || samples[0];
  const samplePath = sample ? `#/course/${encodeURIComponent(sample.course.id)}?preview=${encodeURIComponent(sample.lesson.id)}` : "#/sections";
  const featured = config.featuredCourseIds.length
    ? courses.filter(c => config.featuredCourseIds.includes(c.id))
    : courses;
  const courseList = featured.map(c => {
    const section = sections.find(s => s.id === c.sectionId);
    return `<a class="rz-preview-course" href="#/course/${encodeURIComponent(c.id)}">
      <span>${e(section?.title || c.subject || "دورة")}${c.subject && c.subject !== section?.title ? " · " + e(c.subject) : ""}</span>
      <strong>${e(c.title)}</strong><p>${e(c.description || "")}</p>
      <span class="rz-design-link">عرض الدروس ${icon("arrow")}</span></a>`;
  }).join("");
  const heading = (section, fallback) => e(section.title === storeSections.find(item => item.id === section.id)?.title ? fallback : section.title);
  const sectionsMarkup = {
    exams: c => `<section class="container rz-design-section" id="exams"><h2>${heading(c, "اختر اختبارك")}</h2><div class="rz-design-grid">${available.map(s => {
      const count = courses.filter(c => c.sectionId === s.id).length;
      return `<a class="rz-preview-course" href="#/section/${encodeURIComponent(s.id)}"><strong>${e(s.title)}</strong><p>${e(s.description)}</p><span class="rz-design-link">الدورات المتاحة (${count}) ${icon("arrow")}</span></a>`;
    }).join("")}</div></section>`,
    catalog: c => `<section class="container rz-design-section" id="catalog"><h2>${heading(c, "الدورات المنشورة")}</h2><div class="rz-design-grid">${courseList || "<p>تظهر الدورات هنا عند نشرها.</p>"}</div></section>`,
    features: c => `<section class="container rz-design-section" id="features"><div class="rz-feature-strip"><div><h2>${heading(c, "راجع اللي تعلّمته")}</h2><p>طبّق على أسئلة تدريبية وتابع تقدمك من مساحة الطالب.</p></div>${btn("أدوات التعلّم", "#/tools", "outline")}</div></section>`,
    pricing: () => `<div class="storefront">${subscriptionSection()}</div>`,
  };
  return `<div class="rz-home rz-journey-home">
    <div data-page-slot="home:top"></div><section class="container rz-design-hero" data-page-slot="home:hero"><div class="rz-design-copy">
      <h1>استعد للقدرات والتحصيلي</h1>
      <p>ابدأ بدرس مجاني، ثم اختر المسار اللي يناسب اختبارك.</p>
      <div class="hero-actions">${btn(sample ? "جرّب درسًا مجانيًا" : "تصفّح الدورات", samplePath)}
        ${account.user ? btn("إلى مساحة الطالب", "#/dashboard", "outline") : ""}</div>
      ${available.length ? `<nav class="rz-design-topics" aria-label="الاختبارات المتاحة">${available.map(s => `<a href="#/section/${encodeURIComponent(s.id)}">${e(s.title)} ${icon("arrow")}</a>`).join("")}</nav>` : ""}
    </div>
    ${sample ? `<a class="rz-sample-card" href="${samplePath}">
      <span class="rz-sample-icon">${icon(sample.lesson.video || sample.lesson.videoAssetId || sample.lesson.videoUrl ? "play" : "book")}</span>
      <div><span>معاينة مجانية</span><strong>${e(sample.lesson.title)}</strong><small>${e(sample.course.subject || sample.course.title)}</small></div>
      ${icon("arrow")}</a>` : ""}
    </section>
    ${config.sections.filter(c => c.visible).map(c => `<div data-page-slot="home:${e(c.id)}">${sectionsMarkup[c.id] ? sectionsMarkup[c.id](c) : storefrontSection(c)}</div>`).join("")}
    ${config.sections.some(c => c.id === "pricing" && c.visible) ? "" : `<div class="container">${paymentNotice()}</div>`}
    <div data-page-slot="home:bottom"></div>\n  </div>`;\n}
