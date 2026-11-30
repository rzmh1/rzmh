import { api } from "./api.js";
import { escape as e } from "./data.js";
import { btn, empty, icon } from "./ui.js";

export const leaksPage = () => `<section class="leaks-page">
  <header class="study-heading"><h1>التسريبات اليومية</h1><p>اختر التاريخ اللي تبي تتدرّب عليه.</p></header>
  <div id="leaks-root" aria-live="polite">جارٍ تحميل الأيام…</div></section>`;
const date = value => new Date(value + "T12:00Z").toLocaleDateString("ar-SA", {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
});

export function mountLeaks(toast, id) {
  const root = document.querySelector("#leaks-root");
  if (!root) return () => {};
  let disposed = false;
  let index = 0;
  let day;

  function drawDay() {
    const question = day.questions[index];
    root.innerHTML = `<section class="panel study-leak-day">
      <a class="text-link" href="#/leaks">كل الأيام</a>
      <h2>${e(day.title)}</h2><time datetime="${e(day.day)}">${date(day.day)}</time>
      <div class="study-leak-actions"><button class="btn btn-primary" data-action="start-quiz" data-test="${e(day.test_id)}">${icon("clock")} ابدأ اختبار التسريبات</button>
      ${day.result ? btn("آخر نتيجة · " + day.result.correct + "/" + day.result.total, "#/results/" + encodeURIComponent(day.result.id), "outline") : ""}</div>
      ${question ? `<article class="study-leak-question"><div class="study-question-nav">
        <span>السؤال ${index + 1} من ${day.questions.length}</span>
        <div><button class="btn btn-outline btn-sm" data-leak-step="-1" ${index === 0 ? "disabled" : ""}>السابق</button>
        <button class="btn btn-outline btn-sm" data-leak-step="1" ${index === day.questions.length - 1 ? "disabled" : ""}>التالي</button></div></div>
      <h3 tabindex="-1">${e(question.text)}</h3><ol>${question.options.map(option => `<li>${e(option)}</li>`).join("")}</ol></article>` : ""}</section>`;
  }
  function navigate(event) {
    const button = event.target.closest("[data-leak-step]");
    if (!button || !day) return;
    index = Math.max(0, Math.min(day.questions.length - 1, index + Number(button.dataset.leakStep)));
    drawDay();
    root.querySelector("h3")?.focus({ preventScroll: true });
  }
  root.addEventListener("click", navigate);
  void api("/api/leak-days" + (id ? "?id=" + encodeURIComponent(id) : "")).then(result => {
    if (disposed) return;
    if (id) {
      day = result;
      drawDay();
      return;
    }
    root.innerHTML = result.length ? `<div class="leak-days-grid">${result.map(item => `<article class="panel leak-day">
      <time datetime="${e(item.day)}">${date(item.day)}</time><h2>${e(item.title)}</h2><p>${item.count} سؤال</p>
      ${btn("افتح اليوم", "#/leaks/" + encodeURIComponent(item.id), "outline")}</article>`).join("")}</div>`
      : empty("ما فيه أيام منشورة", "تظهر هنا بعد نشرها من فريق رُزمة.", "calendar");
  }).catch(err => {
    if (disposed) return;
    root.innerHTML = empty("تعذّر عرض التسريبات", e(err.message), "error", btn("كل الأيام", "#/leaks"));
    toast(err.message);
  });
  return () => { disposed = true; root.removeEventListener("click", navigate); };
}
