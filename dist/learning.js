import { api, account } from "./api.js";
import { db, student, escape as e, safeUrl, visibleCourses } from "./data.js";
import { icon, btn, notice, empty, pageHeading } from "./ui.js";
import { studentShell } from "./pages.js";
export const stageName = (s) =>
  ({ foundation: "التأسيس", training: "التدريب", review: "المراجعة" })[s] || s;
export const courseGroupName = (course) =>
  String(course?.groupTitle || "").trim() || stageName(course?.stage);
const minutes = (n) => Math.ceil((n || 0) / 60),
  dayLabel = (d) =>
    new Date(d + "T12:00Z").toLocaleDateString("ar-SA", {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
const weekdays = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];
export function learningPage(kind) {
  const title =
    {
      welcome: "خطة تبدأ بمعرفتك.",
      choose: "مدرّسك لكل مرحلة، باختيارك.",
      instructors: "خبرات متعددة. وخيار يناسبك.",
      instructor: "تعرّف على المصدر",
      track: "مسارك، من الفهم إلى التطبيق.",
      discover: "اكتشف نقطة بدايتك.",
      settings: "وقتي ومذاكرتي",
    }[kind] || "رحلتك في رُزمة";
  const loading = `<div id="learning-root" aria-live="polite"><div class="dash-skeleton"><span></span><span></span><span></span></div></div>`;
  if (["journey", "plan"].includes(kind)) return studentShell(loading, kind);
  const body = `${pageHeading(kind === "settings" ? "إعدادات" : "رحلة مذاكرة على مقاسك", title)}${loading}`;
  return ["settings"].includes(kind) ? studentShell(body, "journey") : body;
}
export function teacherCard(t, trackId = "") {
  const image = t.imageAssetId
    ? "/api/media/" + e(t.imageAssetId)
    : safeUrl(t.imageUrl);
  return `<a href="#/instructor/${e(t.id)}${trackId ? "?track=" + encodeURIComponent(trackId) : ""}" class="teacher-card"><div class="teacher-portrait">${image ? `<img src="${image}" alt="${e(t.name)}" loading="lazy">` : `<span aria-hidden="true">${e(t.name.slice(0, 1))}</span>`}</div><div><span class="badge">${t.kind === "source" ? "مصدر تعليمي" : "مدرّس"}</span><h3>${e(t.name)}</h3><p>${e(t.specialty)}</p><small>${t.courseIds.length} دورات منشورة · ${t.videoCount} مقاطع${t.videoSeconds ? ` · ${minutes(t.videoSeconds)} دقيقة فيديو معروفة` : ""}</small></div>${icon("arrow")}</a>`;
}
const field = (name, label, value = "", type = "text", extra = "") =>
  `<div class="field"><label for="l-${name}">${label}</label><input id="l-${name}" name="${name}" type="${type}" value="${e(value ?? "")}" ${extra}></div>`;
const daysInputs = (days) =>
  `<div class="study-days">${weekdays.map((d, i) => `<label><input name="studyDays" value="${i}" type="checkbox" ${days?.includes(i) ? "checked" : ""}><span>${d}</span></label>`).join("")}</div>`;
const consent = (p) =>
  `<label class="checkbox learning-consent"><input name="aiContextConsent" type="checkbox" ${p.aiContextConsent ? "checked" : ""}><span>أسمح للمدرس الذكي بالاطلاع على اختياراتي التعليمية وخطتي وأخطائي ونتائج اختباراتي المسجلة لمساعدتي. يمكن تغيير ذلك لاحقًا.</span></label>`;
export function mountLearning(kind, id, toast, rerender) {
  let disposed = false,
    catalog,
    me,
    progress,
    step = 0,
    chosen = new Set(),
    extraLimit = 6,
    dayLimit = 14,
    sessionId = null,
    timer = null,
    ping = null,
    started = 0;
  const target = document.querySelector("#learning-root");
  const error = (err) => {
    if (!disposed) toast(err.message);
  };
  async function load() {
    try {
      catalog = await api("/api/learning/catalog");
      if (disposed) return;
      if (account.user) {
        me = await api("/api/learning/me");
        if (disposed) return;
        chosen = new Set(me.selectedCourseIds);
      }
      if (kind === "welcome") startWizard();
      if (kind === "choose") drawChoices();
      if (kind === "journey" || kind === "plan") {
        progress = await api("/api/learning/progress");
        if (!disposed) drawStudyPage();
      }
      if (kind === "settings") drawSettings();
      if (kind === "instructors") await listTeachers();
      if (kind === "instructor") await drawTeacher();
      if (kind === "track") drawTrack();
      if (kind === "discover") drawDiscover();
    } catch (err) {
      if (!disposed)
        target.innerHTML = empty(
          "تعذر تحميل هذا الجزء",
          e(err.message),
          "error",
        );
      error(err);
    }
  }
  function option(name, value, label, checked) {
    return `<label class="welcome-choice"><input type="radio" name="${name}" value="${e(value)}" ${checked ? "checked" : ""}><span>${label}</span>${icon("check")}</label>`;
  }
  const levels = [["beginner", "مبتدئ"], ["intermediate", "متوسط"], ["advanced", "متقدم"]];
  const steps = [
    ["sectionId", "ما الاختبار اللي تستعد له؟"],
    ["examDate", "متى موعد اختبارك؟"],
    ["selfLevel", "كيف تقيّم مستواك؟"],
    ["dailyMinutes", "كم ساعة تذاكر يوميًا؟"],
    ["foundation", "اختر مدرس التأسيس"],
    ["training", "اختر مدرس التدريب"],
    ["summary", "راجع خطتك"],
  ];
  let draft, saving = false;

  function sources(stage) {
    const stages = new Map();
    for (const course of catalog.courses) {
      if (course.sectionId !== draft.sectionId || course.stage !== stage) continue;
      const teacher = catalog.instructors.find(item => item.id === course.instructorId);
      if (!teacher && course.instructorId) continue;
      const id = teacher?.id || "independent";
      if (!stages.has(id)) stages.set(id, { id, name: teacher?.name || "دورات رُزمة", courses: [] });
      stages.get(id).courses.push(course.id);
    }
    return [...stages.values()];
  }

  function startWizard() {
    const p = me.profile;
    draft = { sectionId: p.sectionId, examDate: p.examDate, selfLevel: p.selfLevel, dailyMinutes: p.dailyMinutes };
    for (const stage of ["foundation", "training"]) {
      draft[stage] = sources(stage).find(source => source.courses.some(id => chosen.has(id)))?.id;
    }
    step = 0;
    drawWizard();
  }

  function drawWizard() {
    const [key, title] = steps[step];
    const radios = (items) => items.map(([id, name]) => option(key, id, e(name), String(draft[key]) === String(id))).join("");
    let body = "";
    if (key === "sectionId") {
      body = radios(catalog.sections.filter(s => s.status !== "coming").map(s => [s.id, s.title]));
    } else if (key === "examDate") {
      body = field(key, "موعد الاختبار", draft.examDate, "date", "required");
    } else if (key === "selfLevel") {
      body = radios(levels);
    } else if (key === "dailyMinutes") {
      body = radios([1, 2, 3, 4, 5, 6].map(h => [h * 60, h === 1 ? "ساعة واحدة" : h === 2 ? "ساعتان" : h + " ساعات"]))
        + field("customHours", "أو اختر مدة مخصصة بالساعات", draft.dailyMinutes ? draft.dailyMinutes / 60 : "", "number", 'min="0.25" max="12" step="0.25" inputmode="decimal"');
    } else if (key === "summary") {
      const summary = [
        ["الاختبار", catalog.sections.find(s => s.id === draft.sectionId)?.title],
        ["الموعد", draft.examDate ? dayLabel(draft.examDate) : ""],
        ["المستوى", levels.find(([id]) => id === draft.selfLevel)?.[1]],
        ["وقت المذاكرة اليومي", draft.dailyMinutes ? draft.dailyMinutes + " دقيقة" : ""],
        ...["foundation", "training"].map(stage => [stageName(stage), sources(stage).find(s => s.id === draft[stage])?.name || "تم التخطي"]),
      ];
      body = `<dl class="study-plan-summary">${summary.map(([label, value]) => `<div><dt>${label}</dt><dd>${e(value || "لم يُحدد")}</dd></div>`).join("")}</dl>`;
    } else {
      const options = sources(key);
      body = options.length ? radios(options.map(source => [source.id, source.name])) : "<p>ما فيه مدرس منشور لهذه المرحلة حاليًا. تقدر تتخطاها.</p>";
    }
    const auto = ["sectionId", "selfLevel", "foundation", "training"].includes(key);
    target.innerHTML = `<section class="study-wizard panel">
      <div class="study-wizard-top"><span>الخطوة ${step + 1} من ${steps.length}</span><button type="button" class="btn btn-ghost" data-welcome-skip-all>أكمل لاحقًا</button></div>
      <progress max="${steps.length}" value="${step + 1}" aria-label="تقدم إعداد الخطة"></progress>
      <form id="welcome-form" data-key="${key}"><h2 tabindex="-1">${title}</h2>
      <div class="welcome-answers">${body}</div><p id="learning-form-error" class="form-error" role="alert"></p>
      <div class="welcome-actions"><button type="button" class="btn btn-outline" data-welcome-back ${step === 0 ? "disabled" : ""}>رجوع</button>
        ${key === "foundation" || key === "training" ? '<button type="button" class="btn btn-ghost" data-welcome-skip>تخطّي</button>' : ""}
        ${auto && !draft[key] ? "" : `<button type="submit" class="btn btn-primary">${key === "summary" ? "اعتمد الخطة" : "التالي"}</button>`}
      </div></form></section>`;
    target.querySelector("h2").focus({ preventScroll: true });
  }

  async function advance(skip = false, selection = null) {
    if (saving) return;
    const form = document.querySelector("#welcome-form");
    const key = form.dataset.key;
    const data = new FormData(form);
    if (key === "summary") {
      saving = true;
      try {
        const nextCourses = new Set(chosen);
        for (const stage of ["foundation", "training"]) {
          if (draft[stage] === undefined) continue;
          const options = sources(stage);
          for (const source of options) for (const id of source.courses) nextCourses.delete(id);
          for (const id of options.find(source => source.id === draft[stage])?.courses || []) nextCourses.add(id);
        }
        await api("/api/learning/profile", { method: "PUT", body: {
          sectionId: draft.sectionId, examDate: draft.examDate, selfLevel: draft.selfLevel,
          dailyMinutes: draft.dailyMinutes,
        } });
        await api("/api/learning/selections", { method: "PUT", body: { courseIds: [...nextCourses] } });
        await api("/api/learning/profile", { method: "PUT", body: { onboardingCompleted: true, onboardingStep: 7 } });
        if (!disposed) {
          toast("حُفظت خطتك");
          location.hash = "#/plan";
        }
      } finally { saving = false; }
      return;
    }
    if (!skip && !form.reportValidity()) return;
    const value = skip ? null : selection ?? data.get(key);
    if (key === "dailyMinutes") {
      const count = selection === null ? Number(data.get("customHours")) * 60 : Number(selection);
      if (!Number.isFinite(count) || count < 15 || count > 720) {
        form.querySelector("#learning-form-error").textContent = "اختر عدد الساعات أو أدخل مدة مخصصة.";
        return;
      }
      draft[key] = Math.round(count);
    } else {
      if (key === "sectionId" && value !== draft.sectionId) {
        draft.foundation = undefined;
        draft.training = undefined;
      }
      draft[key] = value;
    }
    step++;
    drawWizard();
  }
  function courseChoice(c) {
    const teacher = catalog.instructors.find((t) => t.id === c.instructorId),
      m = c.metrics;
    return `<label class="course-choice"><input type="checkbox" name="courseId" value="${e(c.id)}" ${chosen.has(c.id) ? "checked" : ""}><span class="course-choice-body"><small>${teacher ? e(teacher.name) : c.instructorId ? "مصدر مؤرشف، والاختيار السابق محفوظ" : "دورة مستقلة — المصدر غير محدد"}</small><b>${e(c.title)}</b><p>${e(c.description)}</p><span class="choice-metrics">${m.videoCount} مقاطع فيديو · ${m.lessonCount - m.videoCount} دروس نصية${m.videoSeconds ? ` · ${minutes(m.videoSeconds)} دقيقة فيديو معروفة` : ""}${m.estimatedSeconds ? ` · ${minutes(m.estimatedSeconds)} دقيقة تقديرية للمحتوى` : ""}</span>${m.unknownVideoCount ? `<em>${m.unknownVideoCount} مقاطع لم تُستخرج مدتها بعد</em>` : ""}<span class="choice-links"><a href="#/course/${c.id}">عرض المحتوى ${icon("arrow")}</a>${teacher ? `<a href="#/instructor/${teacher.id}">عن المدرّس</a>` : ""}</span></span>${icon("check")}</label>`;
  }
  function drawChoices() {
    const section = me.profile.sectionId,
      teacher = document.querySelector("#choice-teacher")?.value || "all";
    const tracks = catalog.tracks.filter(
      (t) => t.visible && (!section || t.sectionId === section),
    );
    target.innerHTML = `${notice("اختر مدرسًا أو مصدرًا مستقلًا لكل مرحلة. يمكنك اختيار أكثر من دورة، أو ترك أي مسار لتكمله لاحقًا. اختيار الدورة لا يتجاوز صلاحيات الاشتراك.")}<div class="choice-toolbar"><div><h2>المحتوى الذي تختاره، هو أساس خطتك.</h2><p>مدد الفيديو معروفة من ملفاتها، وأوقات الحل والمراجعة تقديرات قابلة للتعديل.</p></div><label>تصفية حسب المصدر<select id="choice-teacher"><option value="all">جميع المدرسين والمصادر</option>${catalog.instructors.map((t) => `<option value="${t.id}" ${teacher === t.id ? "selected" : ""}>${e(t.name)}</option>`).join("")}<option value="independent" ${teacher === "independent" ? "selected" : ""}>الدورات المستقلة</option></select></label></div><section class="panel plan-confirmation spaced"><h2>راجع خطتك قبل اعتمادها</h2><div class="form-grid"><p>الاختبار: <b>${e(catalog.sections.find(s=>s.id===me.profile.sectionId)?.title||'لم يحدد')}</b></p><p>الموعد: <b>${e(me.profile.examDate||'لم يحدد')}</b></p><p>الوقت اليومي: <b>${(me.profile.dailyMinutes||0)/60} ساعات</b></p><p>أيام المذاكرة أسبوعيًا: <b>${me.profile.studyDays.length}</b></p></div><a class="text-link" href="#/learning-settings">تعديل إعدادات الوقت</a></section><form id="choices-form">${(me.unavailableCourseChoices || []).length ? `<fieldset class="choice-lane"><legend>اختيارات سابقة غير متاحة حاليًا</legend><p class="muted">تبقى اختياراتك وتقدمك محفوظة عند إخفاء المحتوى. يمكنك إلغاء الاختيار أو الاحتفاظ به حتى يعود.</p>${me.unavailableCourseChoices.map((c) => `<label class="checkbox"><input type="checkbox" name="courseId" value="${e(c.id)}" ${chosen.has(c.id) ? "checked" : ""}><span>${e(c.title)}</span></label>`).join("")}</fieldset>` : ""}${tracks
      .map(
        (t) =>
          `<section class="choice-track"><div class="admin-bar"><h2>${e(t.title)}</h2><a class="text-link" href="#/track/${t.id}">عن المسار ${icon("arrow")}</a></div>${
            t.coming
              ? empty(
                  "المحتوى قادم",
                  "تقدر تختار مسارًا آخر الآن وتعود عند إطلاقه.",
                  "language",
                )
              : ["foundation", "training", "review"]
                  .map((stage) => {
                    const courses = catalog.courses.filter(
                      (c) =>
                        c.trackId === t.id &&
                        c.stage === stage &&
                        (!c.instructorId ||
                          catalog.instructors.some(
                            (t) => t.id === c.instructorId,
                          ) ||
                          chosen.has(c.id)) &&
                        (teacher === "all" ||
                          (teacher === "independent" && !c.instructorId) ||
                          c.instructorId === teacher),
                    );
                    if (stage === "review" && !courses.length) return "";
                    return `<fieldset class="choice-lane"><legend>${stageName(stage)}</legend><div class="course-choices">${courses.map(courseChoice).join("") || '<p class="muted">لم تُنشر دورات في هذه المرحلة أو لهذا المصدر بعد. يمكنك تخطيها.</p>'}</div></fieldset>`;
                  })
                  .join("")
          }</section>`,
      )
      .join(
        "",
      )}<div id="learning-form-error" role="alert" class="form-error"></div><div class="choice-save-bar"><span id="selection-count">${chosen.size} دورات مختارة</span><a class="btn btn-outline" href="#/journey">أكمل الاختيار لاحقًا</a><button type="submit" class="btn btn-primary">اعتمد خطتي وابدأ المذاكرة ${icon("calendar")}</button></div></form>`;
  }
  function taskLink(t) {
    const s = t.source || {};
    if (t.kind === "watch" || t.kind === "read")
      return `#/lesson/${t.course_id}/${t.lesson_id}?start=${Math.floor(s.start || 0)}&task=${t.id}`;
    if (t.kind === "test") return "#/tests/" + s.testId;
    if (t.kind === "practice")
      return (
        "#/bank?track=" +
        encodeURIComponent(t.track_id || "") +
        (s.questionIds?.[0]
          ? "&questions=" + encodeURIComponent(s.questionIds.join(","))
          : "")
      );
    if (t.kind === "review")
      return s.review === "mistakes" ? "#/mistakes" : "#/practice";
    return null;
  }
  function taskCard(t) {
    const done = t.status === "completed",
      labels = {
        watch: "مشاهدة",
        read: "قراءة",
        practice: t.source.offline ? "تدريب ذاتي" : "أسئلة",
        test: "اختبار",
        review: "مراجعة",
        break: "راحة",
      },
      link = taskLink(t),
      track =
        t.track_id && t.track_id !== "review" && t.track_id !== "break"
          ? catalog.tracks.find((x) => x.id === t.track_id)?.title
          : "";
    const canComplete =
      !done && !t.source.unknown && t.kind !== "test" && t.kind !== "break";
    return `<article class="task-item ${done ? "is-done" : ""} kind-${t.kind}"><span class="task-ico">${icon(done ? "check" : t.kind === "watch" ? "play" : t.kind === "test" ? "clock" : t.kind === "break" ? "sun" : t.kind === "practice" ? "target" : "book")}</span><div class="task-body"><h3>${e(t.title)}</h3><small class="study-task-state">${done ? "مكتملة" : t.status === "in_progress" || t.kind === "watch" && student.lastLesson?.id === t.lesson_id && student.lastLesson?.position > 0 ? "قيد التنفيذ" : "لم تبدأ"}</small><small>${labels[t.kind]}${track ? " · " + e(track) : ""}${t.source.unknown ? "" : " · " + minutes(t.seconds) + " دقيقة" + (t.source.estimated ? " تقديرية" : "")}</small>${t.source.segmented ? `<small class="task-note">من الدقيقة ${minutes(t.source.start)} إلى ${minutes(t.source.end)}</small>` : ""}${t.source.unknown ? '<small class="task-note">تظهر المدة بعد استخراجها من الفيديو</small>' : ""}</div><div class="task-actions">${link ? `<a class="task-open" href="${link}" aria-label="${done ? "مراجعة" : "افتح"}: ${e(t.title)}">${done ? "مراجعة" : "افتح"}</a>` : ""}${canComplete ? `<button class="task-check" data-journey-complete="${t.id}" aria-label="تم: ${e(t.title)}" title="${t.kind === "watch" ? "أكملت هذا الجزء" : t.kind === "read" ? "أنهيت القراءة" : "أنجزت المهمة"}">${icon("check")}</button>` : t.kind === "test" && !done ? '<small class="task-note">تُحتسب بعد إنهاء الاختبار</small>' : ""}</div></article>`;
  }
  function drawStudyPage() {
    if (kind !== "plan") return drawJourney();
    const p = progress;
    const current = p.plan.tasks.filter(task => !task.course_id || p.selection.includes(task.course_id));
    const week = Array.from({length: 7}, (_, index) => {
      const date = new Date(p.week.start + "T12:00Z");
      date.setUTCDate(date.getUTCDate() + index);
      return date.toISOString().slice(0, 10);
    });
    const focusDate = new URLSearchParams(location.hash.split("?")[1] || "").get("day");
    const dates = [...new Set(current.map(task => task.scheduled_date).filter(Boolean).concat(week.includes(focusDate) ? [focusDate] : []))].sort();
    const delayed = current.filter(task => task.kind !== "break" && task.status === "pending" && task.scheduled_date && task.scheduled_date < p.today.date).length;
    const overview = `<dl class="study-plan-overview"><div><dt>موعد الاختبار</dt><dd>${p.profile.examDate ? dayLabel(p.profile.examDate) : "غير محدد"}</dd></div>
      <div><dt>وقت المذاكرة يوميًا</dt><dd>${p.profile.dailyMinutes ? p.profile.dailyMinutes / 60 + " ساعة" : "غير محدد"}</dd></div>
      <div><dt>إنجاز هذا الأسبوع</dt><dd>${p.week.percent == null ? "لا مهام محسوبة" : p.week.percent + "٪"}</dd></div>
      <div><dt>مهام متأخرة</dt><dd>${delayed}</dd></div></dl>`;
    target.innerHTML = `<section class="study-plan"><header class="study-heading"><h1>خطتي</h1><p>جدول مذاكرتك والمهام القادمة.</p></header>${p.plan.summary && p.selection.length
      ? `<div class="panel">${overview}</div><section class="spaced"><h2>تقويم هذا الأسبوع</h2><div class="study-week">${week.map(date =>
          `<a href="#/plan?day=${date}" ${date === (focusDate || p.today.date) ? 'aria-current="date"' : ""}><strong>${dayLabel(date)}</strong><small>${current.filter(task => task.scheduled_date === date && task.kind !== "break").length} مهام</small></a>`).join("")}</div></section>
        <div class="study-plan-actions spaced">${btn("عدّل الخطة", "#/welcome", "outline")} <button type="button" class="btn btn-outline" data-replan>أعد توزيع المتبقي</button></div>
        <section class="dash-card"><h2>جدول الخطة</h2>${dates.map(date => `<details ${date === (focusDate || p.today.date) ? "open" : ""}><summary>${dayLabel(date)}</summary>${current.filter(task => task.scheduled_date === date).map(taskCard).join("") || "<p>لا توجد مهام لهذا اليوم.</p>"}</details>`).join("") || "<p>لا توجد مهام مجدولة.</p>"}</section>`
      : empty("ابدأ خطتك", "حدّد اختبارك ووقت مذاكرتك ومصادرك.", "calendar", btn("اضبط خطتي", "#/welcome") + btn("لاحقًا", "#/dashboard", "outline"))}</section>`;
  }
  function drawJourney() {
    const p = progress,
      plan = p.plan,
      day = p.today.date,
      all = plan.tasks.filter(
        (t) => !t.course_id || p.selection.includes(t.course_id),
      ),
      dayTasks = all.filter((t) => t.scheduled_date === day),
      extra = all.filter(
        (t) =>
          t.status === "pending" &&
          t.kind !== "break" &&
          !t.source.unknown &&
          t.scheduled_date !== day &&
          t.source.level !== "weekly",
      ),
      dates = [
        ...new Set(
          all.filter((t) => t.scheduled_date).map((t) => t.scheduled_date),
        ),
      ].sort(),
      pendingToday = dayTasks.filter(
        (t) => t.status !== "completed" && t.kind !== "break",
      ),
      ring = (v) =>
        `<span class="ring" style="--p:${Number(v) || 0}"><b>${v === null || v === undefined ? "—" : v}</b></span>`;
    const upcoming = dates.filter(d => d > day);
    const lastCourse = visibleCourses().find(course => course.id === student.lastLesson?.course);
    const lastLesson = lastCourse?.lessons.find(lesson => lesson.id === student.lastLesson?.id && lesson.visible !== false && !lesson.locked);
    const position = Number(student.lastLesson?.position) || 0;
    const resume = lastLesson
      ? "#/lesson/" + encodeURIComponent(lastCourse.id) + "/" + encodeURIComponent(lastLesson.id) + (position > 0 ? "?start=" + Math.floor(position) : "")
      : "";
    target.innerHTML = `<div class="dash rz-today">
<header class="study-heading"><h1>اليوم</h1><p>أهلًا ${e(account.user.name)}</p></header><section class="panel study-exam"><h2>موعد اختبارك</h2>
  ${p.profile.examDate ? `<span>${dayLabel(p.profile.examDate)}</span><strong>${p.daysToExam === 0 ? "موعد الاختبار اليوم أو مرّ" : "باقي " + p.daysToExam + " يوم"}</strong>` : btn("حدّد موعد اختبارك", "#/learning-settings", "outline")}
</section>
<section class="panel study-resume"><div><h2>واصل من حيث توقفت</h2>${resume ? `<p>${e(lastCourse.title)}</p><strong>${e(lastLesson.title)}</strong>${position > 0 ? `<small>موضع المشاهدة · ${Math.floor(position / 60)}:${String(Math.floor(position % 60)).padStart(2, "0")}</small>` : ""}` : "<p>آخر درس تفتحه يظهر هنا.</p>"}</div>
  ${resume ? btn("تابع التعلّم", resume) : btn("افتح دوراتي", "#/courses", "outline")}</section>
<div class="dash-cols"><div class="dash-col-main">
<section class="dash-card"><div class="dash-card-head"><h2>مهام اليوم</h2><button class="dash-link" data-replan>${icon("calendar")} أعد التوزيع</button></div>${plan.summary && !plan.summary.feasible ? `<div class="dash-warn">${icon("error")}<span>الخطة تحتاج مراجعة: لم يتّسع جزء من المحتوى لوقتك. <a href="#/learning-settings">عدّل وقتك</a></span></div>` : ""}${!plan.summary ? empty("لا توجد خطة بعد", "اختر دوراتك وحدد وقتك لتظهر مهامك هنا.", "calendar", `<a class="btn btn-primary btn-sm" href="#/welcome">اضبط خطتي ${icon("arrow")}</a>`) : ""}${plan.summary ? dayTasks.map(taskCard).join("") || empty("مساحة ليومك", "لا مهام مجدولة اليوم. خذ مهمة إضافية أو استرح.", "sun") : ""}${p.today.extraTasks ? `<p class="extra-achieved">${icon("spark")} أنجزت ${p.today.extraTasks} مهام إضافية اليوم</p>` : ""}</section>
${extra.length ? `<details class="dash-card dash-fold"><summary><h2>تقدر تكمل أكثر</h2><span>${extra.length} مهمة ${icon("down")}</span></summary>${extra.slice(0, extraLimit).map(taskCard).join("")}${extra.length > extraLimit ? '<button class="btn btn-outline btn-sm" data-extra-more>عرض المزيد</button>' : ""}</details>` : ""}
${upcoming.length ? `<section class="dash-card"><div class="dash-card-head"><h2>الأيام القادمة</h2></div><div class="week-plan">${upcoming
      .slice(0, dayLimit)
      .map(
        (d) =>
          `<details><summary><strong>${dayLabel(d)}</strong><span>${minutes(all.filter((t) => t.scheduled_date === d).reduce((n, t) => n + t.seconds, 0))} دقيقة</span>${icon("down")}</summary>${all.filter((t) => t.scheduled_date === d).map(taskCard).join("")}</details>`,
      )
      .join("")}</div>${upcoming.length > dayLimit ? '<button class="btn btn-outline btn-sm" data-days-more>عرض بقية الأيام</button>' : ""}</section>` : ""}
</div><aside class="dash-col-side">
<section class="dash-card dash-timer"><div class="timer-top"><span>${icon("clock")} جلسة مذاكرة</span><b id="study-clock">00:00</b></div><button class="btn btn-primary btn-sm" data-study-toggle>${icon("play")} ابدأ التوقيت</button></section>
<section class="dash-card"><div class="dash-card-head"><h2>دوراتي</h2><a class="dash-link" href="#/courses">عرض الكل</a></div>${p.courses.map((c) => `<a class="course-row" href="#/study-course/${c.id}"><span class="course-row-title">${e(c.title)}</span><small>${c.watchedLessons}/${c.lessons} دروس</small><div class="progress-track"><span style="width:${c.percent || 0}%"></span></div></a>`).join("") || `<p class="dash-empty">لم تختر دورات بعد.</p>`}</section>

</aside></div>

<section class="dash-stats">${[
      ["مهام اليوم", ring(p.today.percent)],
      ["إنجاز الأسبوع", ring(p.week.percent)],
      ["وقت المذاكرة", `<b class="stat-num">${minutes(p.today.sessionSeconds)}</b><em>دقيقة اليوم</em>`],
    ]
      .map(([t, v]) => `<div class="dash-stat"><span>${t}</span><div>${v}</div></div>`)
      .join("")}</section>
<section class="dash-card study-review"><div class="dash-card-head"><h2>موضوعات تحتاج مراجعة</h2><a class="dash-link" href="#/tests">اختبار</a></div>${p.mastery.filter(m => m.accuracy < 70).map((m) => `<div class="mastery-row"><div><strong>${e(catalog.tracks.find((t) => t.id === m.trackId)?.title || m.trackId)}</strong><small>${m.correct} من ${m.total} سؤال${m.limited ? " · بيانات قليلة" : ""}</small></div><b class="${m.accuracy < 70 ? "low" : ""}">${m.accuracy}٪</b>${m.accuracy < 70 ? `<a href="#/track/${m.trackId}" class="dash-link">راجع الدروس ${icon("arrow")}</a>` : ""}</div>`).join("") || `<p class="dash-empty">تظهر المواضيع هنا إذا أشارت نتائجك إلى حاجتها للمراجعة.</p>`}</section>
<section class="dash-shortcuts" aria-label="وصول سريع"><h2>وصول سريع</h2><div class="dash-shortcut-grid"><a href="#/bank">${icon("book")}<span>بنك الأسئلة</span>${icon("arrow")}</a><a href="#/tests">${icon("check")}<span>الاختبارات</span>${icon("arrow")}</a><a href="#/mistakes">${icon("error")}<span>دفتر الأخطاء</span>${icon("arrow")}</a><a href="#/plan">${icon("calendar")}<span>خطة المذاكرة</span>${icon("arrow")}</a><a href="#/tutor">${icon("spark")}<span>المدرّس الذكي</span>${icon("arrow")}</a></div></section>
</div>`;
  }
  function drawSettings() {
    const p = me.profile;
    target.innerHTML = `<form id="learning-settings" class="panel"><div class="form-grid">${field("hours", "ساعات المذاكرة يوميًا", p.dailyMinutes ? p.dailyMinutes / 60 : "", "number", 'min="0.25" max="12" step="0.25" required')}${field("examDate", "موعد الاختبار", p.examDate, "date")}</div><label>أيام المذاكرة</label>${daysInputs(p.studyDays)}${consent(p)}<p class="muted spaced">سيعاد توزيع المتبقي من اليوم وفق وقتك الجديد. ما أنجزته يبقى محفوظًا.</p><button class="btn btn-primary spaced" type="submit">احفظ وأعد حساب خطتي ${icon("calendar")}</button><div id="learning-form-error" class="form-error" role="alert"></div></form>`;
  }
  async function listTeachers() {
    const q = document.querySelector("#instructor-query")?.value || "",
      result = await api(
        "/api/instructors?q=" + encodeURIComponent(q) + "&limit=50",
      );
    if (disposed) return;
    if (!document.querySelector("#teacher-directory"))
      target.innerHTML = `<form id="instructor-search" class="inline-form"><input id="instructor-query" name="q" type="search" placeholder="ابحث باسم المدرس أو التخصص" aria-label="البحث عن مدرس"><button class="btn btn-primary" type="submit">بحث</button></form><div id="teacher-directory" class="teacher-grid spaced"></div><div id="teacher-more" class="spaced"></div>`;
    document.querySelector("#teacher-directory").innerHTML =
      result.items.map(teacherCard).join("") ||
      empty(
        "المدرسون والمصادر قيد الإضافة.",
        "ستظهر هنا الملفات المنشورة من الإدارة، دون أسماء أو صور افتراضية مختلقة.",
        "user",
      );
    document.querySelector("#teacher-more").innerHTML =
      result.total > result.items.length
        ? `<button class="btn btn-outline" data-teachers-more="${result.items.length}">عرض المزيد من المصادر</button>`
        : "";
  }
  async function drawTeacher() {
    const t = await api("/api/instructors/" + encodeURIComponent(id));
    if (disposed) return;
    const trackId = new URLSearchParams(location.hash.split("?")[1] || "").get("track") || "";
    const courses = t.courses.filter((course) => !trackId || course.trackId === trackId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    const courseIds = new Set(courses.map((course) => course.id));
    const groups = new Map();
    for (const course of courses) {
      const name = courseGroupName(course);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(course);
    }
    const tests = catalog.tests.filter((test) => courseIds.has(test.courseId));
    const linkedFiles = courses.flatMap((course) => {
      const source = db.courses.find((item) => item.id === course.id);
      return (source?.lessons || []).flatMap((lesson) =>
        (lesson.fileAssetIds || []).map((assetId, index) => ({
          id: assetId, course: course.title, lesson: lesson.title, index: index + 1,
        })),
      );
    });
    target.innerHTML = `<div class="teacher-profile">${teacherCard(t, trackId)}<div class="panel"><h2>عن ${e(t.name)}</h2><p>${e(t.bio || "لم تُضف نبذة بعد.")}</p>${t.unknownVideoCount ? notice("بعض المقاطع لم تُستخرج مدتها بعد؛ لا نعرض مدة إجمالية مكتملة قبل توفرها.") : ""}</div></div>
      <nav class="teacher-resource-nav" aria-label="محتوى المصدر">
        <button type="button" data-teacher-jump="teacher-lessons">${icon("play-circle")} الدروس والشروحات</button>
        <button type="button" data-teacher-jump="teacher-files">${icon("files")} الملفات <span>${linkedFiles.length}</span></button>
        <button type="button" data-teacher-jump="teacher-tests">${icon("clipboard-check")} الاختبارات <span>${tests.length}</span></button>
        <a href="#/tutor">${icon("bot")} اسأل مدرس رُزمة</a>
      </nav>
      <section id="teacher-lessons" class="spaced"><h2>الدروس والشروحات</h2>
        ${[...groups.entries()].map(([name, items]) => `<section class="journey-section"><h3>${e(name)}</h3><div class="teacher-courses">${items.map((course) => `<article class="panel"><span class="badge">${e(catalog.tracks.find((track) => track.id === course.trackId)?.title || course.subject)}</span><h3 class="spaced">${e(course.title)}</h3><p>${e(course.description)}</p><p>${course.metrics.videoCount} مقاطع · ${course.metrics.lessonCount} دروس · ${course.metrics.attachments} مرفقات</p><div class="stack spaced">${course.lessons.map((lesson) => `<a class="list-row" href="#/lesson/${course.id}/${lesson.id}"><span>${icon(lesson.video ? "play-circle" : "book-open")} ${e(lesson.title)}</span>${icon("arrow")}</a>`).join("")}</div><div class="spaced">${btn("فتح الدورة كاملة", "#/course/" + course.id, "outline")}</div></article>`).join("")}</div></section>`).join("") || empty("لا توجد دروس منشورة لهذا المصدر في هذا المسار.", "يمكن للإدارة إضافة الدورات وربطها بهذا المصدر من لوحة المالك.") }
      </section>
      <section id="teacher-files" class="panel spaced"><h2>الملفات التعليمية</h2>
        ${linkedFiles.map((file) => `<a class="list-row" href="/api/media/${e(file.id)}" target="_blank" rel="noopener noreferrer"><span>${icon("file-pdf")} ملف ${file.index} · ${e(file.lesson)}<br><small>${e(file.course)}</small></span>${icon("external-link")}</a>`).join("") || "<p>لا توجد ملفات مرتبطة بدروس هذا المصدر بعد.</p>"}
      </section>
      <section id="teacher-tests" class="panel spaced"><h2>الاختبارات</h2>
        ${tests.map((test) => `<a class="list-row" href="#/tests/${test.id}"><span>${e(test.title)}<br><small>${test.count} أسئلة · ${minutes(test.duration)} دقائق</small></span>${icon("arrow")}</a>`).join("") || "<p>لم تُنشر اختبارات مرتبطة بهذا المصدر بعد.</p>"}
      </section>`;
  }
  function drawTrack() {
    const track = catalog.tracks.find((item) => item.id === id);
    if (!track) {
      target.innerHTML = empty("المسار غير متاح.", "قد يكون مخفيًا أو غير منشور.");
      return;
    }
    const courses = catalog.courses.filter((course) => course.trackId === id);
    const sourceIds = new Set(courses.map((course) => course.instructorId).filter(Boolean));
    const sources = catalog.instructors.filter((source) => sourceIds.has(source.id));
    const independent = courses.filter((course) => !course.instructorId);
    target.innerHTML = `<div class="track-welcome"><span class="eyebrow">${e(catalog.sections.find((item) => item.id === track.sectionId)?.title || "")}</span><h2>${e(track.title)}</h2><p>اختر المدرس أو المصدر التعليمي الذي تريد الدراسة معه.</p></div>
      <section class="spaced"><div class="admin-bar"><h2>المدرسون والمصادر</h2><span class="muted">${sources.length} مصادر منشورة</span></div>
        <div class="teacher-grid">${sources.map((source) => teacherCard(source, id)).join("") || empty("لا توجد مصادر منشورة لهذا المسار بعد.", "يمكن للإدارة إضافة مدرس وربطه بدورات هذا المسار.")}</div>
      </section>
      ${independent.length ? `<section class="spaced"><h2>دورات مستقلة</h2><div class="teacher-courses">${independent.map((course) => `<article class="panel"><span class="badge">${e(courseGroupName(course))}</span><h3>${e(course.title)}</h3><p>${e(course.description)}</p>${btn("عرض الدروس والملفات والاختبارات", "#/course/" + course.id, "outline")}</article>`).join("")}</div></section>` : ""}
      <div class="track-shortcuts spaced"><a href="#/bank?track=${encodeURIComponent(id)}">بنك أسئلة المسار ${icon("arrow")}</a><a href="#/tests">الاختبارات العامة ${icon("arrow")}</a><a href="#/mistakes">دفتر الأخطاء ${icon("arrow")}</a>${id === "qudrat-verbal" ? `<a href="#/bank?track=${id}&topic=vocabulary">المفردات ${icon("book")}</a><a href="#/bank?track=${id}&topic=reading">استيعاب المقروء ${icon("book")}</a>` : ""}</div>`;
  }
  function drawDiscover() {
    const tests = catalog.tests.filter(
      (t) => t.level === "diagnostic" && t.visible,
    );
    target.innerHTML = `${notice("نقطة البداية تأتي من إجابات فعلية أو من تقييمك الذاتي، ونميّز بين الاثنين. لا نحكم على فهمك من مشاهدة الفيديو.")}<div class="grid-two"><section class="panel"><span class="eyebrow">تعرف على عاداتك وهدفك</span><h2>رحلة قصيرة، ثم تختار.</h2><p>اختبارك، أساسك، وقتك، وموعدك. نستخدمها لبناء خطة قابلة للتعديل.</p><div class="spaced">${btn("عرّفنا عليك", "#/welcome")}</div></section><section class="panel"><span class="eyebrow">قياس بالإجابات</span><h2>اختبارات اكتشاف المستوى</h2>${tests.map((t) => `<a class="list-row" href="#/tests/${t.id}"><span>${e(t.title)}<br><small>${t.count} أسئلة · ${minutes(t.duration)} دقائق</small></span>${icon("arrow")}</a>`).join("") || "<p>لم يُنشر اختبار تشخيصي بعد. يمكنك البدء بأسئلة البنك؛ لن نسمي التقييم الذاتي نتيجة اختبار.</p>"}<div class="spaced">${btn("ابدأ من بنك الأسئلة", "#/bank", "outline")}</div></section></div>`;
  }
  async function stopTimer() {
    clearInterval(timer);
    clearInterval(ping);
    timer = null;
    ping = null;
    if (sessionId) {
      const current = sessionId;
      sessionId = null;
      try {
        await api("/api/learning/study/" + current + "/stop", {
          method: "POST",
          body: {},
          keepalive: true,
        });
      } catch (err) {
        error(err);
      }
    }
  }
  const click = async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    try {
      if (b.hasAttribute("data-welcome-skip-all")) {
        b.disabled = true;
        const result = await api("/api/learning/profile", {
          method: "PUT",
          body: { onboardingCompleted: true, onboardingStep: 7 },
        });
        me.profile = result.profile;
        location.hash = "#/dashboard";
        return;
      }
      if (b.hasAttribute("data-welcome-back")) {
        step = Math.max(0, step - 1);
        drawWizard();
      }
      if (b.dataset.teacherJump)
        document.getElementById(b.dataset.teacherJump)?.scrollIntoView({ behavior: "smooth", block: "start" });
      if (b.dataset.trackJump)
        document.getElementById(b.dataset.trackJump)?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
          block: "start",
        });
      if (b.hasAttribute("data-welcome-skip")) await advance(true);
      if (b.dataset.journeyComplete) {
        b.disabled = true;
        await api(
          "/api/learning/tasks/" + b.dataset.journeyComplete + "/complete",
          { method: "POST", body: {} },
        );
        progress = await api("/api/learning/progress");
        await stopTimer();
        if (!disposed) drawStudyPage();
        toast("حُفظ الإنجاز. الإتقان يُقاس بالأسئلة، لا بالمشاهدة.");
      }
      if (b.hasAttribute("data-replan")) {
        await stopTimer();
        await api("/api/learning/plan", { method: "POST", body: {} });
        await load();
        toast("أُعيد توزيع المتبقي مع الحفاظ على إنجازك.");
      }
      if (b.hasAttribute("data-extra-more")) {
        extraLimit += 6;
        await stopTimer();
        drawStudyPage();
      }
      if (b.hasAttribute("data-days-more")) {
        dayLimit += 14;
        await stopTimer();
        drawJourney();
      }
      if (b.dataset.teachersMore) {
        const q = document.querySelector("#instructor-query")?.value || "",
          r = await api(
            "/api/instructors?limit=50&offset=" +
              b.dataset.teachersMore +
              "&q=" +
              encodeURIComponent(q),
          );
        document
          .querySelector("#teacher-directory")
          .insertAdjacentHTML("beforeend", r.items.map(teacherCard).join(""));
        const offset = Number(b.dataset.teachersMore) + r.items.length;
        if (offset >= r.total) b.remove();
        else b.dataset.teachersMore = String(offset);
      }
      if (b.hasAttribute("data-study-toggle")) {
        if (sessionId) {
          await stopTimer();
          progress = await api("/api/learning/progress");
          if (!disposed) drawStudyPage();
        } else {
          const s = await api("/api/learning/study/start", {
            method: "POST",
            body: {},
          });
          sessionId = s.id;
          started = Date.now();
          b.textContent = "أنهِ الجلسة واحفظ الوقت";
          timer = setInterval(() => {
            const n = Math.floor((Date.now() - started) / 1000),
              clock = document.querySelector("#study-clock");
            if (clock)
              clock.textContent =
                String(Math.floor(n / 60)).padStart(2, "0") +
                ":" +
                String(n % 60).padStart(2, "0");
          }, 1000);
          ping = setInterval(() => {
            if (sessionId)
              void api("/api/learning/study/" + sessionId + "/ping", {
                method: "POST",
                body: {},
              }).catch(error);
          }, 20000);
        }
      }
    } catch (err) {
      error(err);
      b.disabled = false;
    }
  };
  const change = (ev) => {
    if (ev.target.matches?.("#welcome-form input[type=radio]")) {
      void advance(false, ev.target.value).catch(error);
      return;
    }
    if (ev.target.name === "courseId") {
      ev.target.checked
        ? chosen.add(ev.target.value)
        : chosen.delete(ev.target.value);
      const count = document.querySelector("#selection-count");
      if (count) count.textContent = chosen.size + " دورات مختارة";
    }
    if (ev.target.id === "choice-teacher") drawChoices();
  };
  const submit = async (ev) => {
    const form = ev.target;
    if (
      ![
        "welcome-form",
        "choices-form",
        "learning-settings",
        "instructor-search",
      ].includes(form.id)
    )
      return;
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]");
    if (button) button.disabled = true;
    try {
      if (form.id === "welcome-form") await advance(false);
      if (form.id === "choices-form") {
        await api("/api/learning/selections", {
          method: "PUT",
          body: { courseIds: [...chosen] },
        });
        location.hash = "#/journey";
      }
      if (form.id === "learning-settings") {
        const fd = new FormData(form);
        await api("/api/learning/profile", {
          method: "PUT",
          body: {
            dailyMinutes: Math.round(Number(fd.get("hours")) * 60),
            examDate: fd.get("examDate") || null,
            targetScore: fd.get("targetScore")
              ? Number(fd.get("targetScore"))
              : null,
            studyDays: fd.getAll("studyDays").map(Number),
            aiContextConsent: fd.has("aiContextConsent"),
          },
        });
        await api("/api/learning/plan", { method: "POST", body: {} });
        location.hash = "#/journey";
        toast("حُفظ وقتك وأعيد حساب المتبقي.");
      }
      if (form.id === "instructor-search") await listTeachers();
    } catch (err) {
      const alert = document.querySelector("#learning-form-error");
      if (alert) alert.textContent = err.message;
      error(err);
    } finally {
      if (button) button.disabled = false;
    }
  };
  const visibility = () => {
    if (document.hidden && sessionId) void stopTimer();
  };
  document.addEventListener("click", click);
  document.addEventListener("change", change);
  document.addEventListener("submit", submit);
  document.addEventListener("visibilitychange", visibility);
  void load();
  return () => {
    disposed = true;
    void stopTimer();
    document.removeEventListener("click", click);
    document.removeEventListener("change", change);
    document.removeEventListener("submit", submit);
    document.removeEventListener("visibilitychange", visibility);
  };
}
