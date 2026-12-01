import { account, api } from "./api.js";
import { db, escape as e, student, visibleCourses } from "./data.js";
import { isPreview } from "./course-policy.js";
import { btn, courseArt, empty, icon } from "./ui.js";

const courseLink = id => "#/study-course/" + encodeURIComponent(id);
const lessonLink = (id, lesson) => "#/lesson/" + encodeURIComponent(id) + "/" + encodeURIComponent(lesson);
const lessonsFor = course => course.lessons.filter(lesson => lesson.visible !== false);
const accessible = course => account.entitled || account.user?.role === "admin" || course.access === "free";

export const libraryPage = () => `<section class="rz-library">
  <header class="study-heading"><h1>دوراتي</h1><p>افتح دورة وتابع دروسها.</p></header>
  <div class="study-library-filters"><label class="study-filter">ابحث عن دورة <input id="course-search" type="search" placeholder="اسم الدورة أو المدرّس"></label><label class="study-filter">حالة الدورة <select id="course-status">
    <option value="all">جميع الدورات</option><option value="active">قيد الدراسة</option>
    <option value="new">لم تبدأ</option><option value="done">مكتملة</option>
  </select></label></div><div id="library-courses" aria-live="polite">جارٍ تحميل الدورات…</div></section>`;

export function mountLibrary() {
  const root = document.querySelector("#library-courses");
  const filter = document.querySelector("#course-status");
  const search = document.querySelector("#course-search");
  let progress = new Map();
  let disposed = false;

  function card(course, previewOnly = false) {
    const lessons = lessonsFor(course);
    const recorded = progress.get(course.id);
    const complete = lessons.filter(lesson => student.completed.includes(lesson.id)).length;
    const percent = recorded?.percent ?? (lessons.length ? Math.round(complete * 100 / lessons.length) : null);
    const started = (percent ?? 0) > 0 || student.lastLesson?.course === course.id;
    const state = percent === 100 ? "done" : started ? "active" : "new";
    if (!previewOnly && filter.value !== "all" && filter.value !== state) return "";
    const teacher = db.instructors?.find(item => item.id === course.instructorId);
    const query = search.value.trim().toLocaleLowerCase("ar");
    if (query && ![course.title, course.subject, teacher?.name].some(value => String(value || "").toLocaleLowerCase("ar").includes(query))) return "";
    return `<article class="panel study-course-card">${courseArt(course)}
      <div class="study-course-body"><span class="study-meta">${e(course.subject || "")}${teacher ? " · " + e(teacher.name) : ""}</span>
      <h3>${e(course.title)}</h3><p>${e(course.description || "")}</p>
      <small>${lessons.length} درس · ${previewOnly ? "معاينة مجانية" : ({new:"لم تبدأ",active:"قيد الدراسة",done:"مكتملة"})[state]}</small>
      ${!previewOnly && percent !== null ? `<div class="study-course-progress"><progress value="${percent}" max="100" aria-label="إنجاز الدورة"></progress><span>${percent}٪</span></div>` : ""}
      ${btn(previewOnly ? "افتح المعاينة" : "افتح الدورة", courseLink(course.id))}</div></article>`;
  }
  function draw() {
    const courses = visibleCourses();
    const groups = (db.sections || []).map(section => {
      const cards = courses.filter(course => course.sectionId === section.id && accessible(course)).map(course => card(course)).join("");
      return cards ? `<section class="study-library-group"><h2>${e(section.title)}</h2><div class="study-course-grid">${cards}</div></section>` : "";
    }).join("");
    const previews = filter.value === "all" && courses.filter(course => !accessible(course) && lessonsFor(course).some(lesson => isPreview(course, lesson))).map(course => card(course, true)).join("");
    root.innerHTML = groups + (previews ? `<section class="study-library-group"><h2>معاينات مجانية</h2><div class="study-course-grid">${previews}</div></section>` : "") || empty("ما فيه دورات بهذه الحالة", "غيّر التصفية لعرض دورات أخرى.", "book");
  }
  filter.addEventListener("change", draw);
  search.addEventListener("input", draw);
  draw();
  void api("/api/learning/progress").then(result => {
    if (disposed) return;
    progress = new Map(result.courses.map(course => [course.id, course]));
    draw();
  }).catch(() => {});
  return () => { disposed = true; filter.removeEventListener("change", draw); search.removeEventListener("input", draw); };
}

export function studyCoursePage(id) {
  const course = visibleCourses().find(item => item.id === id);
  if (!course) return empty("الدورة غير متاحة", "", "book", btn("دوراتي", "#/courses"));
  const teacher = db.instructors?.find(item => item.id === course.instructorId);
  const rows = lessonsFor(course).map(lesson => {
    const allowed = !lesson.locked && (accessible(course) || isPreview(course, lesson));
    return `<li><div><strong>${e(lesson.title)}</strong><small>${lesson.durationSeconds ? Math.ceil(lesson.durationSeconds / 60) + " د" : ""}${student.completed.includes(lesson.id) ? " · مكتمل" : ""}</small></div>
      ${allowed ? btn("افتح الدرس", lessonLink(course.id, lesson.id), "outline") : '<span class="study-meta">ضمن الاشتراك</span>'}</li>`;
  }).join("");
  return `<section class="study-course-detail"><a class="text-link" href="#/courses">${icon("back")} دوراتي</a>
    <header class="study-heading"><h1>${e(course.title)}</h1><p>${e(course.description || "")}</p>${teacher ? `<p>${e(teacher.name)}</p>` : ""}</header>
    <h2>دروس الدورة</h2>${rows ? `<ol class="panel study-lesson-list">${rows}</ol>` : empty("لا توجد دروس منشورة", "", "book")}</section>`;
}
