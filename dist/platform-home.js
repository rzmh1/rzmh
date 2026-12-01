import { db, escape as e, visibleCourses } from "./data.js";
import { btn, courseArt, icon } from "./ui.js";
import { publicTeacherCard } from "./store-catalog.js";
import { storeConfig, storeSections } from "./store-config.js";

const features = [
  ["calendar", "الخطط الذكية", "رتّب مذاكرتك حسب موعد اختبارك والوقت اللي تقدر تخصصه."],
  ["spark", "المدرّس الذكي", "اسأل عن فكرة أو أرفق صورة سؤال للحصول على شرح."],
  ["clock", "الاختبارات", "اختبر فهمك وراجع نتائجك والأسئلة اللي تحتاج تراجعها."],
  ["target", "التدريب", "حل أسئلة مرتبة حسب المادة وتابع تصحيح إجاباتك."],
  ["download", "التنزيل دون إنترنت", "احفظ فيديوهات الدروس المؤهلة وشاهدها على نفس الجهاز."],
];
const featured = (items, ids) => items.slice().sort((a, b) =>
  Number(ids.includes(b.id)) - Number(ids.includes(a.id)),
).slice(0, 4);
const realCourse = course => !course.demo && !/نموذج|توضيح|تجريبي/.test(course.status || "");

export function platformHome() {
  const config = storeConfig(db);
  const courses = visibleCourses().filter(realCourse);
  const teachers = (db.instructors || []).filter(teacher =>
    teacher.published && !teacher.deleted && !teacher.demo && teacher.kind !== "source");
  const counts = db.publicStats;
  const format = new Intl.NumberFormat("ar-SA");
  const statLabels = { courses: "دورة", teachers: "مدرّس", lessons: "درس", questions: "سؤال" };
  const settings = id => config.sections.find(section => section.id === id);
  const title = (id, fallback) => {
    const custom = settings(id)?.title;
    return e(custom && custom !== storeSections.find(section => section.id === id)?.title ? custom : fallback);
  };
  const band = (id, heading, body, entry = "") => `<section class="rz-intro-band" id="${id}">
    <div class="rz-intro-heading"><h2>${title(id, heading)}</h2>${entry}</div>${body}</section>`;
  const link = (label, path) => `<a class="rz-intro-link" href="#/${path}">${label} ${icon("arrow")}</a>`;

  return `<div class="rz-home rz-intro">
    <section class="rz-intro-hero">
      <div class="container rz-intro-hero-inner">
        <div class="rz-intro-copy">
          <h1>كل ما تحتاجه لتستعد لاختبارك، في مكان واحد.</h1>
          <p>تعلّم مع أفضل الدورات، واستفد من المدرسين، وتدرّب بذكاء مع أدوات تعليمية تساعدك على تحقيق هدفك.</p>
          <div class="hero-actions">${btn("ابدأ الآن", "#/signup?next=%2Fdashboard")} ${btn("استكشف الدورات", "#/sections", "outline")}</div>
        </div>
        <div class="rz-intro-art" aria-hidden="true"><div class="rz-intro-paper"></div><div class="rz-intro-paper"></div><div class="rz-intro-paper"><span>${icon("book")}</span><i></i><i></i><i></i></div><span class="rz-intro-art-spark">${icon("spark")}</span></div>
      </div>
    </section>
    <div class="container rz-intro-body">
      ${counts ? band("stats", "رُزمة بالأرقام", `<dl class="rz-intro-stats">${Object.entries(statLabels).map(([key, label]) =>
        `<div><dt>${label}</dt><dd>${format.format(counts[key])}</dd></div>`).join("")}</dl>`) : ""}
      ${settings("catalog")?.visible ? band("catalog", "الدورات التعليمية",
        courses.length ? `<div class="rz-intro-course-grid">${featured(courses, config.featuredCourseIds).map(course => `
          <a class="rz-intro-course" href="#/course/${encodeURIComponent(course.id)}">${courseArt(course)}
            <div><small>${e(course.subject || "")}</small><h3>${e(course.title)}</h3><p>${e(course.description || "")}</p></div></a>`).join("")}</div>`
          : "<p>تظهر الدورات هنا بعد نشرها.</p>", link("عرض جميع الدورات", "sections")) : ""}
      ${band("teachers", "المدرّسون", teachers.length
        ? `<div class="rz-intro-teacher-grid">${featured(teachers, config.featuredInstructorIds).map(teacher => publicTeacherCard(teacher)).join("")}</div>`
        : "<p>تظهر ملفات المدرّسين هنا بعد نشرها.</p>", link("عرض جميع المدرسين", "instructors"))}
      ${settings("features")?.visible ? band("features", "مميزات رُزمة", `<dl class="rz-intro-features">${features.map(([ico, label, description]) =>
        `<div><dt>${icon(ico)}<span>${label}</span></dt><dd>${description}</dd></div>`).join("")}</dl>`) : ""}
      ${settings("pricing")?.visible ? band("pricing", "الباقات والأسعار", `<div class="rz-intro-plans">${(db.plans || []).map(plan =>
        `<div><strong>${e(plan.title)}</strong><span>${format.format(plan.price)} ريال</span></div>`).join("")}</div>`, link("تفاصيل الباقات", "pricing")) : ""}
      ${settings("faq")?.visible ? band("faq", "الأسئلة الشائعة", `<div class="rz-intro-faq">${config.faq.map(([question, answer]) =>
        `<details><summary>${e(question)}${icon("plus")}</summary><p>${e(answer)}</p></details>`).join("")}</div>`) : ""}
    </div>
  </div>`;
}
