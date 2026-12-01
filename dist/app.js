import { storeConfig } from "./store-config.js";
import { libraryPage, mountLibrary, studyCoursePage } from "./student-library.js";
import { platformHome } from "./platform-home.js";
import { notebookPage, mountNotebook, clearOffline, saveOffline } from "./notebook.js";
import { mountSmartPen } from "./smart-pen.js";
import {
  storeTeachersPage,
  storeTrackPage,
  mountCatalog,
} from "./store-catalog.js";
import { afterAuthRoute, authLink, previewLessonId } from "./course-policy.js";
import { learningPage, mountLearning } from "./learning.js";
import { mountLessonStudy } from "./lesson-study.js";
import { updatesPage, mountStorefront } from "./storefront.js";
import {
  db,
  initialize,
  reloadContent,
  setStudent,
  student,
  saveStudent,
  visibleCourses,
  visibleQuestions,
  read,
  escape as e,
} from "./data.js";
import { header, footer, icon, btn, notice, empty, courseCard } from "./ui.js";
import { inStudentSpace, studentFrame, sidebarKey } from "./student-shell.js";
import * as pages from "./pages.js";
import { leaksPage, mountLeaks } from "./leaks.js";
import { mountDrawing } from "./drawing.js";
import { adminPage, mountAdmin } from "./admin.js";
import { policyPage, mountPolicyPage } from "./policies.js";
import { api, account, setSession } from "./api.js";
import {
  authLive,
  adminAuthLive,
  reviewOrder,
  paymentStatus,
  loadPaymentStatus,
  tutorLive,
  mountTutor,
  verifyEmailLive,
  forgotPasswordLive,
  resetPasswordLive,
} from "./live-pages.js";
const app = document.querySelector("#app");
if (
  "serviceWorker" in navigator &&
  (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))
) {
  navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
}
let trackedPage = null;
let unmountQuestionPen = null;
let cleanups = [],
  toastTimer,
  quiz = null,
  bankFilter = { search: "", section: "all", subject: "all" },
  subjectFilter = "all";
const route = () =>
  location.hash.split("?")[0].replace(/^#\/?/, "").split("/").filter(Boolean);
export function toast(message) {
  const t = document.querySelector("#toast");
  t.textContent = message;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
}
const persistStudent = async () => {
  try {
    await saveStudent();
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
};
const quizIndexKey = (id) => `ruzmah-quiz-index:${id}`;
function persistQuiz() {
  if (!quiz?.id || !Number.isInteger(quiz.index)) return;
  try {
    localStorage.setItem(quizIndexKey(quiz.id), String(quiz.index));
  } catch {}
}
function restoreQuizIndex() {
  if (!quiz?.id || !Array.isArray(quiz.questions)) return;
  try {
    const saved = localStorage.getItem(quizIndexKey(quiz.id));
    if (saved === null) return;
    const index = Number(saved);
    if (Number.isInteger(index) && index >= 0 && index < quiz.questions.length)
      quiz.index = index;
    else localStorage.removeItem(quizIndexKey(quiz.id));
  } catch {}
}
function clearQuizIndex(id) {
  if (!id) return;
  try {
    localStorage.removeItem(quizIndexKey(id));
  } catch {}
}
function quizMarkup() {
  if (!quiz)
    return empty(
      "نبدأ من أول خطوة",
      "ابدأ الاختبار التوضيحي لتشاهد الأسئلة والمؤقت.",
      "clock",
      btn("إلى الاختبارات", "#/tests"),
    );
  const q = quiz.questions[quiz.index];
  return pages.studentShell(
    `<div class="quiz-header"><div><span class="eyebrow">اختبار رُزمة</span><h2>السؤال ${quiz.index + 1} من ${quiz.questions.length}</h2></div><div class="timer" role="timer" aria-label="الوقت المتبقي">${icon("clock")}<span id="quiz-timer">${formatTime(quiz.deadline - Date.now())}</span></div></div><div class="progress-track"><span style="width:${((quiz.index + 1) / quiz.questions.length) * 100}%"></span></div><div class="spaced">${pages.questionCard(q, true)}</div><div class="admin-bar"><button class="btn btn-outline" data-action="quiz-prev" ${quiz.index === 0 ? "disabled" : ""}>السابق</button><span class="muted">${Object.keys(quiz.answers).length} إجابات محفوظة</span>${quiz.index === quiz.questions.length - 1 ? `<button class="btn btn-primary" data-action="finish-quiz">إنهاء وعرض النتيجة ${icon("check")}</button>` : `<button class="btn btn-primary" data-action="quiz-next">السؤال التالي ${icon("arrow")}</button>`}</div><p class="muted">يمكنك ترك السؤال دون إجابة. تُحفظ الإجابات والمؤقت عند العودة لهذه الصفحة.</p>`,
    "tests",
  );
}
function formatTime(ms) {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}
let finishing = false;
async function finishQuiz() {
  if (!quiz || finishing) return;
  finishing = true;
  try {
    const response = await api("/api/attempts/" + quiz.id + "/finish", {
      method: "POST",
      body: {},
    });
    clearQuizIndex(quiz.id);
    setStudent(response.student);
    quiz = null;
    location.hash = "#/results/" + response.result.id;
  } catch (err) {
    toast(err.message);
  } finally {
    finishing = false;
  }
}
export function render(scroll = true) {
  for (const dispose of cleanups) dispose();
  cleanups = [];
  let [r, id, lid] = route();
  r ||= "home";
  let content = "",
    wrapped = true;
  const titles = {
    home: "استعدادك للدرجة الأعلى",
    sections: "المسارات التعليمية",
    pricing: "الاشتراك الشامل",
    updates: "الجديد في رُزمة",
    dashboard: "مساحتي",
    bank: "بنك الأسئلة",
    tests: "الاختبارات",
    scratch: "ورقة المسودة",
    admin: "لوحة الإدارة",
    "admin-login": "دخول المالك",
    tutor: "المدرس الذكي",
    leaks: "التسريبات",
    login: "تسجيل الدخول",
    signup: "إنشاء حساب",
    "verify-email": "تأكيد البريد",
    "forgot-password": "استعادة كلمة المرور",
    "reset-password": "كلمة مرور جديدة",
  };
  const seoTitle = db.brand.seoTitle || "رُزمة | منصة القدرات والتحصيلي";
  const seoDescription = db.brand.seoDescription || db.brand.description || "استعد لاختبارات القدرات والتحصيلي مع رُزمة. شروحات وتدريبات واختبارات وخطة مذاكرة في منصة واحدة.";
  document.title = r === "home" ? seoTitle : `رُزمة — ${titles[r] || "مساحة لطموحك"}`;
  const updateMeta = (selector, key, value) => {
    let node = document.querySelector(selector);
    if (!node) {
      node = document.createElement("meta");
      node.setAttribute(key, selector.match(new RegExp(key + '="([^"]+)"'))[1]);
      document.head.appendChild(node);
    }
    node.setAttribute("content", value);
  };
  updateMeta('meta[name="description"]', "name", seoDescription);
  updateMeta('meta[property="og:title"]', "property", seoTitle);
  updateMeta('meta[property="og:description"]', "property", seoDescription);
  updateMeta('meta[name="twitter:title"]', "name", seoTitle);
  updateMeta('meta[name="twitter:description"]', "name", seoDescription);
  if (db.brand.seoImage) {
    updateMeta('meta[property="og:image"]', "property", db.brand.seoImage);
    updateMeta('meta[name="twitter:image"]', "name", db.brand.seoImage);
  }
  updateMeta('meta[name="robots"]', "name", db.brand.seoNoIndex ? "noindex,nofollow" : "index,follow,max-image-preview:large");
  const trackKey = route().join("/") || "home";
  if (trackedPage !== trackKey) {
    trackedPage = trackKey;
    void api("/api/events", { method: "POST", body: { page: r } }).catch(
      () => {},
    );
  }
  if (/^#[0-9a-f]{6}$/i.test(db.brand.color))
    document.documentElement.style.setProperty("--purple", db.brand.color);
  const privatePages = [
    "notebook",
    "scratch",
    "dashboard",
    "notifications",
    "welcome",
    "choose",
    "courses",
    "study-course",
    "practice",
    "journey",
    "learning-settings",
    "bank",
    "tests",
    "quiz",
    "results",
    "mistakes",
    "plan",
    "progress",
    "tutor",
    "leaks",
  ];
  if (r === "dashboard" && !account.user) {
    content = `<section class="panel rz-student-entry">
      <h1>منصة الطالب</h1><p>سجّل دخولك أو افتح حسابًا للوصول إلى محتوى رُزمة.</p>
      <div class="hero-actions">${btn("تسجيل الدخول", authLink(false, "/dashboard"))}
        ${btn("فتح حساب طالب", authLink(true, "/dashboard"), "outline")}</div></section>`;
  } else if (r === "dashboard" && !account.entitled && account.user?.role !== "admin") {
    const previews = visibleCourses().flatMap(course => {
      const preview = previewLessonId(course);
      const lesson = course.lessons.find(item => item.id === preview);
      return lesson ? [{ course, lesson }] : [];
    });
    content = `<section class="rz-student-entry"><h1>منصة الطالب</h1><p>المحتوى المتاح لحسابك.</p>
      <div class="rz-design-grid">${previews.map(({ course, lesson }) => `<article class="rz-preview-course">
        <h2>${e(lesson.title)}</h2><p>${e(course.title)}</p>
        ${btn("افتح المعاينة", "#/lesson/" + encodeURIComponent(course.id) + "/" + encodeURIComponent(lesson.id), "outline")}
      </article>`).join("") || "<p>ما فيه معاينات منشورة حاليًا.</p>"}</div>
      <div class="hero-actions spaced">${btn("حسابي", "#/subscription", "outline")} ${btn("استعرض الباقات", "#/pricing", "outline")}</div></section>`;
  } else if (privatePages.includes(r) && !account.user) {
    content = empty(
      "مساحتك تبدأ بحسابك.",
      "سجّل الدخول لحفظ تقدمك والوصول لأدوات المذاكرة.",
      "user",
      btn("تسجيل الدخول", "#/login"),
    );
  } else if (account.user && !account.entitled && privatePages.includes(r)) {
    content = empty(
      "منصة الطالب ضمن اشتراكك الشامل.",
      "حسابك المجاني جاهز لمعاينة المحتوى. اختر اشتراكك لبدء الدورات والخطة وأدوات المذاكرة.",
      "lock",
      btn("شاهد الباقات", "#/pricing") +
        btn("استعرض الدورات", "#/sections", "outline"),
    );
  } else
    try {
      switch (r) {
        case "home":
          content = platformHome();
          wrapped = false;
          break;
        case "pricing":
          content = pages
            .pricing()
            .replace('<h2 id="membership-title">', '<h1 id="membership-title">')
            .replace("</h2>", "</h1>");
          wrapped = false;
          break;
        case "updates":
          content = updatesPage();
          wrapped = false;
          break;
        case "sections":
          content = pages.sectionsPage();
          break;
        case "section":
          content = pages.sectionsPage(id);
          break;
        case "course":
          content = pages.coursePage(
            id,
            new URLSearchParams(location.hash.split("?")[1] || "").get(
              "preview",
            ),
          );
          break;
        case "lesson": {
          content = pages.lessonPage(id, lid);
          const c = visibleCourses().find((c) => c.id === id),
            l = c?.lessons.find((l) => l.id === lid);
          if (l && account.user && !l.locked) {
            if (student.lastLesson?.id !== lid || student.lastLesson?.course !== id) {
              student.lastLesson = { id: lid, course: id, title: l.title };
              persistStudent();
            }
          }
          break;
        }
        case "tools":
          content = `<div class="page-heading"><span class="eyebrow">كل أدواتك، في رُزمة</span><h1>مساحة مذاكرة متكاملة.</h1><p>جرّب الأدوات المتاحة دون حساب. تُحفظ بيانات المذاكرة في حسابك.</p></div><div class="panel">${pages.toolsGrid()}</div>`;
          break;
        case "notifications":
          content = pages.notificationsPage();
          break;
        case "dashboard":
          content = learningPage("journey");
          break;
        case "welcome":
          content = learningPage("welcome");
          break;
        case "choose":
          content = libraryPage();
          break;
        case "courses":
          content = libraryPage();
          break;
        case "study-course":
          content = studyCoursePage(id);
          break;
        case "journey":
          content = learningPage("journey");
          break;
        case "learning-settings":
          content = learningPage("settings");
          break;
        case "instructors":
          content = storeTeachersPage();
          break;
        case "instructor":
          content = storeTeachersPage(id);
          break;
        case "track":
          content = storeTrackPage(id);
          break;
        case "discover":
          content = learningPage("discover");
          break;
        case "practice":
        case "bank":
          content = pages.bankPage(r === "practice");
          break;
        case "plan":
          content = learningPage("plan");
          break;
        case "progress":
          content = learningPage("journey");
          break;
        case "mistakes":
          content = pages.mistakesPage();
          break;
        case "tests":
          content = pages.testsPage(id);
          break;
        case "quiz":
          content = quizMarkup();
          break;
        case "results":
          content = pages.resultsPage(id);
          break;
        case "notebook":
          content = notebookPage(id);
          break;
        case "scratch":
          content = pages.scratchPage();
          break;
        case "tutor":
          content = tutorLive();
          break;
        case "leaks":
          content = leaksPage();
          break;
        case "admin-login":
          content =
            account.user?.role === "admin"
              ? adminPage()
              : adminAuthLive();
          break;
        case "login":
          content = authLive();
          break;
        case "signup":
          content = authLive(true);
          break;
        case "verify-email":
          content = verifyEmailLive();
          break;
        case "forgot-password":
          content = forgotPasswordLive();
          break;
        case "reset-password":
          content = resetPasswordLive();
          break;
        case "subscription":
          content = reviewOrder(id);
          break;
        case "admin":
          content =
            account.user?.role === "admin"
              ? adminPage()
              : empty(
                  "دخول خاص بمالك المنصة",
                  "تحتاج تسجيل الدخول بحساب مدير. لا تمنح حسابات الطلاب صلاحية الإدارة.",
                  "lock",
                  btn("دخول المالك", "#/admin-login"),
                );
          break;
        case "payment":
          content = paymentStatus(id === "success");
          break;
        case "contact": {
          const email = storeConfig(db).supportEmail;
          content = `<section class="panel rz-student-entry"><h1>تواصل معنا</h1>${email ? `<a href="mailto:${e(email)}" dir="ltr">${e(email)}</a>` : "<p>بيانات التواصل غير متاحة حاليًا.</p>"}</section>`;
          break;
        }
        case "about":
          content = pages.aboutPage();
          break;
        case "terms":
        case "privacy":
        case "refund":
        case "cookies":
          content = policyPage(r);
          break;
        default:
          content = pages.notFound();
      }
    } catch (err) {
      console.error(err);
      content = empty(
        "تعذر عرض هذه الصفحة",
        "جرّب العودة للرئيسية أو استعادة بيانات النموذج من الإدارة.",
        "error",
        btn("الرئيسية", "#/"),
      );
    }
  const appSpace = inStudentSpace(r);
  document.body.classList.toggle("in-app", appSpace);
  document.body.classList.remove("app-menu-open");
  const adminSpace = ["admin", "admin-login"].includes(r) && account.user?.role === "admin";
  app.innerHTML = adminSpace ? `<div class="admin-page-frame"><header class="admin-topbar"><div><button class="btn btn-outline admin-menu-button" data-action="admin-menu" aria-expanded="false">${icon("menu")} الأقسام</button><a class="logo" href="#/admin">رُزمة</a><small>مركز إدارة المنصة</small></div><div><a class="btn btn-outline btn-sm" href="#/dashboard">مساحة الطالب</a><a class="btn btn-outline btn-sm" href="#/">الموقع</a><button class="btn btn-outline btn-sm" data-action="logout">خروج</button></div></header><main id="main" tabindex="-1">${content}</main></div>` : appSpace
    ? studentFrame(content, r)
    : `${header()}<main id="main" tabindex="-1" ${wrapped ? 'class="container page-content"' : ""}>${content}</main>${footer()}`;
  if (["admin","admin-login"].includes(r) && account.user?.role === "admin")
    cleanups.push(mountAdmin(toast, render));
  if (r === "tutor" && account.user) cleanups.push(mountTutor(toast));
  if (r === "leaks" && account.user) cleanups.push(mountLeaks(toast, id));
  if (r === "payment")
    void loadPaymentStatus(toast).then((cleanup) => cleanups.push(cleanup));
  if (["terms", "privacy", "refund", "cookies"].includes(r))
    cleanups.push(mountPolicyPage(r));
  void mountCustom(r);
  if (r === "scratch") cleanups.push(mountDrawing(toast));
  if (r === "notebook" && account.user) cleanups.push(mountNotebook(toast, id));
  if (appSpace && ["lesson","quiz","results"].includes(r)) cleanups.push(mountSmartPen(toast));
  const learningKinds = {
    dashboard: "journey",
    progress: "journey",
    journey: "journey",
    welcome: "welcome",
    plan: "plan",
    "learning-settings": "settings",
    instructors: "instructors",
    instructor: "instructor",
    track: "track",
    discover: "discover",
  };
  if (learningKinds[r] && document.querySelector("#learning-root"))
    cleanups.push(mountLearning(learningKinds[r], id, toast, render));

  if (["home", "updates"].includes(r)) cleanups.push(mountStorefront());
  if (
    [
      "sections",
      "section",
      "course",
      "track",
      "instructors",
      "instructor",
    ].includes(r)
  )
    cleanups.push(mountCatalog());
  if (["courses", "choose"].includes(r) && document.querySelector("#library-courses")) cleanups.push(mountLibrary());
  if (["bank", "practice"].includes(r) && document.querySelector("#question-list")) {
    const params = new URLSearchParams(location.hash.split("?")[1] || "");
    const selectedTrack = db.tracks?.find((t) => t.id === params.get("track"));
    if (selectedTrack) {
      bankFilter.section = selectedTrack.sectionId;
      bankFilter.subject = selectedTrack.subject;
    }
    bankFilter.topic = params.get("topic") || null;
    bankFilter.question = params.get("question") || null;
    bankFilter.questions =
      params.get("questions")?.split(",").filter(Boolean) || null;
    if (bankFilter.questions?.length) {
      bankFilter.section = "all";
      bankFilter.subject = "all";
      bankFilter.search = "";
    }
    document.querySelector("#question-search").value = bankFilter.search;
    document.querySelector("#question-section").value = bankFilter.section;
    document.querySelector("#question-subject").value = bankFilter.subject;
    filterBank();
    cleanups.push(() => { unmountQuestionPen?.(); unmountQuestionPen = null; });
  }
  if (r === "section") filterSection(id);
  if (r === "quiz" && quiz) {
    const selected = quiz.answers[quiz.questions[quiz.index].id];
    if (selected !== undefined)
      document
        .querySelector(`[data-quiz-answer][data-choice="${selected}"]`)
        ?.classList.add("selected");
    let expired = false;
    const update = () => {
      if (!quiz) return;
      const t = document.querySelector("#quiz-timer");
      if (t) t.textContent = formatTime(quiz.deadline - Date.now());
      if (Date.now() >= quiz.deadline && !expired) {
        expired = true;
        finishQuiz();
        toast("انتهى الوقت، تم حفظ نتيجتك");
      }
    };
    const timer = setInterval(update, 500);
    cleanups.push(() => clearInterval(timer));
    update();
  }
  if (r === "lesson") {
    if (account.user) { cleanups.push(mountLessonStudy(toast));  }
    const params = new URLSearchParams(location.hash.split("?")[1] || ""),
      start = Number(params.get("start") ?? student.lastLesson?.position);
    const video = document.querySelector(".lesson-video");
    if (video && account.user) {
      const checkpoint = () => {
        if (student.lastLesson?.id !== lid || student.lastLesson?.course !== id || !Number.isFinite(video.currentTime)) return;
        const position = Math.floor(video.currentTime);
        if (position <= 0 || position === student.lastLesson.position) return;
        student.lastLesson.position = position;
        void persistStudent();
      };
      const timer = setInterval(() => { if (!video.paused) checkpoint(); }, 10000);
      video.addEventListener("pause", checkpoint);
      video.addEventListener("seeked", checkpoint);
      cleanups.push(() => { clearInterval(timer); video.removeEventListener("pause", checkpoint); video.removeEventListener("seeked", checkpoint); checkpoint(); });
    }
    if (video && start > 0)
      video.addEventListener(
        "loadedmetadata",
        () => {
          if (Number.isFinite(video.duration))
            video.currentTime = Math.min(start, video.duration);
        },
        { once: true },
      );
  }
  if (scroll) {
    window.scrollTo(0, 0);
    if (location.hash)
      document.querySelector("#main")?.focus({ preventScroll: true });
    const anchor =
      r === "course" &&
      new URLSearchParams(location.hash.split("?")[1] || "").get("preview")
        ? "course-preview"
        : r === "home"
          ? new URLSearchParams(location.hash.split("?")[1] || "").get(
              "section",
            )
          : null;
    if (anchor && /^[a-z-]+$/.test(anchor))
      document.getElementById(anchor)?.scrollIntoView({ block: "start" });
  }
}
function filterSection(id) {
  const target = document.querySelector("#section-courses");
  if (!target) return;
  target.innerHTML =
    visibleCourses()
      .filter(
        (c) =>
          c.sectionId === id &&
          (subjectFilter === "all" || c.subject === subjectFilter),
      )
      .map(courseCard)
      .join("") ||
    empty("مساحة لمحتوى جديد", "لا توجد دورات منشورة تحت هذا التصنيف بعد.");
  document.querySelectorAll("[data-subject]").forEach((b) => {
    b.classList.toggle("active", b.dataset.subject === subjectFilter);
    b.setAttribute("aria-pressed", b.dataset.subject === subjectFilter);
  });
}
function filterBank() {
  const target = document.querySelector("#question-list");
  if (!target) return;
  unmountQuestionPen?.();
  unmountQuestionPen = null;
  const f = bankFilter;
  const qs = visibleQuestions().filter(
    (q) =>
      (f.section === "all" || q.sectionId === f.section) &&
      (f.subject === "all" || q.subject === f.subject) &&
      [q.text, q.subject].join(" ").includes(f.search) &&
      (!f.topic || q.topicId === f.topic) &&
      (!f.questions?.length || f.questions.includes(q.id)) &&
      (!f.question || q.id === f.question),
  );
  f.index = Math.max(0, Math.min(f.index || 0, qs.length - 1));
  target.innerHTML =
    (qs.length ? `<div class="study-question-nav"><div><span aria-live="polite">السؤال ${f.index + 1} من ${qs.length}</span><progress class="study-question-progress" value="${f.index + 1}" max="${qs.length}" aria-label="تقدم التدريب"></progress></div><div><button type="button" class="btn btn-outline btn-sm" data-bank-step="-1" ${!f.index ? "disabled" : ""}>السابق</button> <button type="button" class="btn btn-outline btn-sm" data-bank-step="1" ${f.index === qs.length - 1 ? "disabled" : ""}>التالي</button></div></div>${pages.questionCard(qs[f.index])}` : "") ||
    empty("جرّب كلمة أو مادة أخرى", "لا توجد أسئلة تطابق هذا البحث.", "search");
  const question = qs[f.index];
  if (question && inStudentSpace(route()[0])) {
    const scope = question.id === visibleQuestions()[0]?.id ? "bank" : "bank/" + question.id;
    unmountQuestionPen = mountSmartPen(toast, target.querySelector(".question-card"), scope);
  }
}
async function answer(id, choice) {
  try {
    const result = await api("/api/practice", {
      method: "POST",
      body: { id, choice },
    });
    setStudent(result.student);
    render(false);
    document
      .querySelector(`[data-question="${id}"] .explanation`)
      ?.focus({ preventScroll: true });
    toast(
      choice === result.correct
        ? "إجابة موفقة!"
        : "حُفظ السؤال في دفتر الأخطاء للمراجعة",
    );
  } catch (err) {
    toast(err.message);
  }
}
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.bankStep) {
    bankFilter.index = (bankFilter.index || 0) + Number(d.bankStep);
    filterBank();
    document.querySelector("#question-list h3")?.focus({preventScroll:true});
    return;
  }
  if (d.action === "theme") {
    const dark = document.documentElement.dataset.theme !== "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("ruzmah-theme", dark ? "dark" : "light");
    } catch {}
    b.innerHTML = icon(dark ? "sun" : "moon");
    b.setAttribute(
      "aria-label",
      dark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي",
    );
  }
  if (d.action === "admin-menu") {
    const open=document.querySelector('.admin-page-frame')?.classList.toggle('admin-menu-open');
    b.setAttribute('aria-expanded',String(!!open));
  }
  if (d.adminTab) document.querySelector('.admin-page-frame')?.classList.remove('admin-menu-open');
  if (d.action === "student-sidebar") {
    const compact = b.closest(".rz-student-app").classList.toggle("sidebar-compact");
    b.setAttribute("aria-expanded", String(!compact));
    b.setAttribute("aria-label", compact ? "توسيع القائمة" : "تصغير القائمة");
    try { localStorage.setItem(sidebarKey, compact ? "1" : "0"); } catch {}
  }
  if (d.action === "student-menu") {
    const root = document.querySelector(".rz-student-app");
    const opened = root?.classList.toggle("menu-open") || false;
    document.querySelector(".rz-menu-trigger")?.setAttribute("aria-expanded", opened);
    document.querySelector(".rz-menu-trigger")?.setAttribute("aria-label", opened ? "إغلاق القائمة" : "المزيد");
  }
  if (d.action === "mobile-menu") {
    const opened = document.querySelector("#main-nav").classList.toggle("open");
    b.setAttribute("aria-expanded", opened);
    b.setAttribute(
      "aria-label",
      opened ? "إغلاق قائمة التنقل" : "فتح قائمة التنقل",
    );
    b.innerHTML = icon(opened ? "close" : "menu");
  }
  if (d.subject) {
    subjectFilter = d.subject;
    filterSection(route()[1]);
  }
  if (d.answer) answer(d.answer, Number(d.choice));
  if (d.action === "retry") {
    delete student.answers[d.id];
    persistStudent();
    render(false);
  }
  if (d.action === "remove-mistake") {
    try {
      await api("/api/mistakes", { method: "DELETE", body: { id: d.id } });
    } catch (err) {
      toast(err.message);
      return;
    }
    student.mistakes = student.mistakes.filter((id) => id !== d.id);
    render(false);
    toast("تمت إزالة السؤال من دفتر الأخطاء");
  }
  if (d.action === "complete-lesson") {
    try {
      await api(`/api/learning/lessons/${d.course}/${d.id}/complete`, {
        method: "POST",
        body: {},
      });
    } catch (err) {
      toast(err.message);
      return;
    }
    if (!student.completed.includes(d.id)) student.completed.push(d.id);
    if (await persistStudent()) {
      render(false);
      toast("تم حفظ تقدمك. كل خطوة تفرق!");
    }
  }
  if (d.action === "delete-task") {
    student.tasks = student.tasks.filter((t) => t.id !== d.id);
    persistStudent();
    render(false);
  }
  if (d.offlineFile) {
    b.disabled = true;
    try { await saveOffline(d.offlineFile, d.fileName || 'ملف تعليمي'); toast('حُفظ الملف في تنزيلاتي على هذا الجهاز'); }
    catch (err) { toast(err.message); } finally { b.disabled = false; }
  }
  if (d.offlineVideo) {
    const wrap = b.closest("[data-offline-video-wrap]");
    const label = wrap?.querySelector("[data-offline-video-label]");
    const progress = wrap?.querySelector("[data-offline-video-progress]");
    const bar = progress?.querySelector(".offline-progress-track span");
    const status = progress?.querySelector("[data-offline-video-status]");
    b.disabled = true;
    if (label) label.textContent = "جارٍ تنزيل الفيديو…";
    if (progress) progress.hidden = false;
    if (bar) bar.style.width = "0%";
    try {
      const result = await saveOffline(d.offlineVideo, d.fileName || "فيديو الدرس.mp4", {
        kind: "video",
        onProgress: ({ loaded, total, percent }) => {
          if (bar && percent !== null) bar.style.width = percent + "%";
          if (status) {
            const mb = (loaded / (1024 * 1024)).toFixed(1);
            status.textContent = percent === null
              ? "تم تنزيل " + mb + " ميجابايت"
              : "تم تنزيل " + percent + "%";
          }
        },
      });
      if (bar) bar.style.width = "100%";
      if (status) status.textContent = "اكتمل التنزيل. يمكنك تشغيل الفيديو دون إنترنت.";
      if (label) label.textContent = "الفيديو محفوظ على هذا الجهاز";
      const savedLink = wrap?.querySelector(".rz-saved-link");
      if (savedLink) {
        savedLink.href = "/offline.html#video=" + encodeURIComponent(d.offlineVideo);
        savedLink.textContent = "شغّل النسخة المحفوظة";
      }
      toast(result.alreadySaved ? "الفيديو محفوظ بالفعل على هذا الجهاز" : "اكتمل تنزيل الفيديو للمشاهدة دون إنترنت");
    } catch (err) {
      if (label) label.textContent = "إعادة محاولة تنزيل الفيديو";
      if (progress) progress.hidden = true;
      toast(err.message);
    } finally {
      b.disabled = false;
    }
  }
  if (d.action === "logout") {
    try {
      await api("/api/auth/logout", { method: "POST", body: {} });
      await clearOffline();
      await initialize();
      location.hash = "#/";
      render();
    } catch (err) {
      toast(err.message);
    }
  }
  if (d.action === "start-quiz") {
    try {
      quiz = await api("/api/tests/start", {
        method: "POST",
        body: { id: d.test },
      });
      quiz.index = 0;
      persistQuiz();
      location.hash = "#/quiz";
    } catch (err) {
      toast(err.message);
      if (err.status === 403) location.hash = "#/pricing";
    }
  }
  if (d.quizAnswer && quiz) {
    try {
      await api("/api/attempts/" + quiz.id + "/answer", {
        method: "POST",
        body: { id: d.quizAnswer, choice: Number(d.choice) },
      });
      quiz.answers[d.quizAnswer] = Number(d.choice);
      document
        .querySelectorAll("[data-quiz-answer]")
        .forEach((o) => o.classList.toggle("selected", o === b));
    } catch (err) {
      toast(err.message);
    }
  }
  if (d.action === "quiz-prev" && quiz) {
    quiz.index = Math.max(0, quiz.index - 1);
    persistQuiz();
    render(false);
  }
  if (d.action === "quiz-next" && quiz) {
    quiz.index = Math.min(quiz.questions.length - 1, quiz.index + 1);
    persistQuiz();
    render(false);
  }
  if (d.action === "finish-quiz") finishQuiz();
});
document.addEventListener("input", (ev) => {
  if (ev.target.id === "question-search") {
    bankFilter.search = ev.target.value;
    bankFilter.index = 0;
    filterBank();
  }
});
document.addEventListener("change", (ev) => {
  if (ev.target.dataset.task) {
    const t = student.tasks.find((t) => t.id === ev.target.dataset.task);
    if (t) t.done = ev.target.checked;
    persistStudent();
    render(false);
  }
  if (ev.target.id === "question-section") {
    bankFilter.section = ev.target.value;
    bankFilter.index = 0;
    filterBank();
  }
  if (ev.target.id === "question-subject") {
    bankFilter.subject = ev.target.value;
    bankFilter.index = 0;
    filterBank();
  }
});
document.addEventListener("submit", async (ev) => {
  const form = ev.target;
  if (form.id === "task-form") {
    ev.preventDefault();
    const text = new FormData(form).get("task").trim();
    if (!text) return;
    student.tasks.push({ id: crypto.randomUUID(), text, done: false });
    persistStudent();
    render(false);
    toast("أُضيفت خطوتك القادمة");
  }
  if (form.id === "admin-auth-form") {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]"),
      values = Object.fromEntries(new FormData(form));
    button.disabled = true;
    try {
      const result = await api("/api/auth/admin-login", {
        method: "POST",
        body: values,
      });
      if (result.user?.role !== "admin")
        throw Error("هذا الحساب غير مخوّل لدخول لوحة الإدارة.");
      await initialize();
      if (account.user?.role !== "admin")
        throw Error("تعذر التحقق من صلاحية المالك. حاول مرة أخرى.");
      location.hash = "#/admin";
      render();
      toast("أهلًا بك في إدارة رُزمة");
    } catch (err) {
      const error = document.querySelector("#admin-form-error");
      if (error) error.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
  if (form.id === "auth-form") {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]"),
      values = Object.fromEntries(new FormData(form)),
      next = new URLSearchParams(location.hash.split("?")[1] || "").get("next");
    button.disabled = true;
    try {
      const result = await api(
        form.dataset.signup === "true"
          ? "/api/auth/register"
          : "/api/auth/login",
        { method: "POST", body: values },
      );
      if (result.verificationRequired) {
        const params = new URLSearchParams({ email: result.email });
        if (next) params.set("next", next);
        location.hash = "#/verify-email?" + params.toString();
        toast("أرسلنا رمز التحقق إلى بريدك الإلكتروني.");
        return;
      }
      await initialize();
      location.hash = afterAuthRoute(account, next);
      render();
      toast("أهلًا بك في رُزمة");
    } catch (err) {
      document.querySelector("#form-error").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
  if (form.id === "verify-email-form") {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]"),
      values = Object.fromEntries(new FormData(form)),
      next = new URLSearchParams(location.hash.split("?")[1] || "").get("next");
    button.disabled = true;
    try {
      await api("/api/auth/verify-email", { method: "POST", body: values });
      await initialize();
      location.hash = afterAuthRoute(account, next);
      render();
      toast("تم تأكيد بريدك. أهلًا بك في رُزمة.");
    } catch (err) {
      document.querySelector("#verify-error").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
  if (form.id === "verify-resend-form") {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]"),
      status = document.querySelector("#verify-resend-status"),
      values = Object.fromEntries(new FormData(form));
    values.email = document.querySelector("#verify-email")?.value || values.email;
    button.disabled = true;
    try {
      const result = await api("/api/auth/resend-verification", { method: "POST", body: values });
      status.textContent = result.message;
    } catch (err) {
      status.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
  if (form.id === "forgot-password-form") {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]"),
      values = Object.fromEntries(new FormData(form));
    button.disabled = true;
    try {
      const result = await api("/api/auth/forgot-password", { method: "POST", body: values });
      location.hash = "#/reset-password?email=" + encodeURIComponent(values.email);
      toast(result.message);
    } catch (err) {
      document.querySelector("#forgot-error").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
  if (form.id === "reset-password-form") {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]"),
      values = Object.fromEntries(new FormData(form));
    button.disabled = true;
    try {
      await api("/api/auth/reset-password", { method: "POST", body: values });
      location.hash = "#/login";
      toast("تم تغيير كلمة المرور. سجّل الدخول بكلمتك الجديدة.");
    } catch (err) {
      document.querySelector("#reset-error").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
  if (form.id === "subscription-form") {
    ev.preventDefault();
    if (!account.user) {
      toast("سجّل الدخول أولًا، ثم راجع اشتراكك.");
      location.hash = authLink(false, "/subscription/" + form.dataset.plan);
      return;
    }
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const result = await api("/api/checkout", {
        method: "POST",
        body: { planId: form.dataset.plan, consent: true },
      });
      if (result.external) {
        document.querySelector("#external-payment-note").innerHTML =
          notice(result.message) +
          `<a class="btn btn-primary" href="${e(result.url)}" target="_blank" rel="noopener noreferrer">فتح بوابة الدفع الخارجية</a>`;
      } else location.assign(result.url);
    } catch (err) {
      document.querySelector("#checkout-error").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }
});
window.addEventListener("hashchange", () => {
  bankFilter.index = 0;
  subjectFilter = "all";
  render();
});
document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".nav-dropdown"))
    document.querySelector(".nav-dropdown")?.removeAttribute("open");
});
try {
  await initialize();
  if (account.user) {
    try {
      quiz = await api("/api/attempts/current");
      restoreQuizIndex();
    } catch {}
  }
  render();
} catch (err) {
  app.innerHTML =
    header() +
    `<main class="container page-content">${empty("تعذر الاتصال بخادم رُزمة.", "هذه النسخة تحتاج تشغيل الخادم. افتحها عبر npm start أو الاستضافة المهيأة. " + e(err.message), "error")}</main>` +
    footer();
}
async function mountCustom(page) {
  if (["admin", "login", "signup"].includes(page)) return;
  try {
    const versions = await api("/api/custom");
    if ((route()[0] || "home") !== page) return;
    const matches = versions.filter(
      (v) =>
        v.scope === "all" ||
        v.scope === page ||
        (v.scope === "internal" && page !== "home"),
    );
    const main = document.querySelector("#main");
    for (const v of matches) {
      const frame = document.createElement("iframe");
      frame.src = "/custom/published/" + v.id;
      frame.sandbox = "allow-scripts";
      frame.title = "قسم مخصص من رُزمة";
      frame.className = "custom-frame";
      frame.height = v.height;
      frame.referrerPolicy = "no-referrer";
      main.append(frame);
    }
  } catch {}
}

document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  const nav = document.querySelector("#main-nav"),
    toggle = document.querySelector('[data-action="mobile-menu"]');
  if (nav?.classList.contains("open")) {
    nav.classList.remove("open");
    toggle?.setAttribute("aria-expanded", "false");
    if (toggle) {
      toggle.innerHTML = icon("menu");
      toggle.setAttribute("aria-label", "فتح قائمة التنقل");
      toggle.focus();
    }
  }
  const shell = document.querySelector(".rz-student-app.menu-open");
  if (shell) {
    shell.classList.remove("menu-open");
    const menu = shell.querySelector(".rz-menu-trigger");
    menu.setAttribute("aria-expanded", "false");
    menu.setAttribute("aria-label", "المزيد");
    menu.focus();
  }
  document.querySelector(".nav-dropdown")?.removeAttribute("open");
});
document.addEventListener("click", (ev) => {
  const nav = document.querySelector("#main-nav.open");
  if (!nav || ev.composedPath().some(node => node.dataset?.action === "mobile-menu") || (nav.contains(ev.target) && !ev.target.closest("#main-nav a"))) return;
  document.querySelector("#main-nav")?.classList.remove("open");
  const toggle = document.querySelector('[data-action="mobile-menu"]');
  toggle?.setAttribute("aria-expanded", "false");
  if (toggle) { toggle.innerHTML = icon("menu"); toggle.setAttribute("aria-label", "فتح قائمة التنقل"); }
});
document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".skip")) return;
  ev.preventDefault();
  const main = document.querySelector("#main");
  main?.focus({ preventScroll: true });
  main?.scrollIntoView({ block: "start" });
});
