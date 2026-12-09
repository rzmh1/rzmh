import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import { studentTabbar } from "../dist/student-shell.js";
import { teacherBoardMarkup } from "../dist/live-pages.js";
import { bankPage } from "../dist/pages.js";
import { subscriptionSection } from "../dist/storefront.js";
import { db, defaults, student } from "../dist/data.js";
import { normalizeContent } from "../server/learning-model.mjs";

function restoreDb(original) {
  for (const key of Object.keys(db)) delete db[key];
  Object.assign(db, original);
}

test("annual subscription markup is valid and disabled payment has no checkout action", () => {
  const original = structuredClone(db);
  try {
    Object.assign(db, normalizeContent(defaults));
    db.plans = [
      { id: "monthly", title: "شهري", months: 1, price: 20 },
      { id: "yearly", title: "سنوي", months: 12, price: 150 },
    ];
    db.services = { ...(db.services || {}), payment: false, paymentMode: "disabled" };
    const html = subscriptionSection();
    assert.ok(html.includes('<article class="membership-annual">'));
    assert.ok(!html.includes('<article> class='));
    assert.ok(html.includes("الدفع غير متاح حاليًا"));
    assert.ok(!html.includes('class="duration-cta"'));
  } finally {
    restoreDb(original);
  }
});

test("student mobile navigation keeps the five agreed destinations and highlights learning during a quiz", () => {
  const html = studentTabbar("quiz");
  assert.equal((html.match(/<a href=/g) || []).length, 5);
  for (const label of ["الرئيسية", "تعلّمي", "المدرّس", "التسريبات", "حسابي"])
    assert.ok(html.includes("<span>" + label + "</span>"));
  assert.ok(html.includes('href="#/choose" class="is-active"'));
});

test("teacher board exposes previous, next, show-all and a live step counter", () => {
  const html = teacherBoardMarkup("الخطوة الأولى\nالخطوة الثانية");
  assert.ok(html.includes("data-board-prev"));
  assert.ok(html.includes("data-board-next"));
  assert.ok(html.includes("data-board-all"));
  assert.ok(html.includes("data-board-progress"));
  assert.ok(html.includes("الخطوة الأولى"));
});

test("question bank presents real visible subjects as category cards and deep-links to their filters", () => {
  const original = structuredClone(db);
  const oldAnswers = structuredClone(student.answers || {});
  try {
    Object.assign(db, normalizeContent(defaults));
    db.sections = [{ id: "qudrat", title: "القدرات", visible: true, status: "active" }];
    db.questions = [
      { id: "q-algebra-1", sectionId: "qudrat", subject: "الجبر", text: "سؤال جبري", options: ["أ", "ب", "ج", "د"], correct: 0, explanation: "شرح الجبر" },
      { id: "q-algebra-2", sectionId: "qudrat", subject: "الجبر", text: "سؤال جبري آخر", options: ["أ", "ب", "ج", "د"], correct: 1, explanation: "شرح الجبر" },
      { id: "q-geometry-1", sectionId: "qudrat", subject: "الهندسة", text: "سؤال هندسي", options: ["أ", "ب", "ج", "د"], correct: 2, explanation: "شرح الهندسة" },
    ];
    student.answers = {};
    const html = bankPage();
    assert.ok(html.includes("practice-category-grid"));
    assert.ok(html.includes("practice-category-all"));
    assert.ok(html.includes("الجبر"));
    assert.ok(html.includes("الهندسة"));
    assert.ok(html.includes('href="#/bank?section=qudrat&amp;subject='));
    assert.ok(html.includes("rz-question-paper"));
  } finally {
    restoreDb(original);
    student.answers = oldAnswers;
  }
});

test("experience stylesheet parses and quiz route mounts the smart pen with tutor prompt controls", async () => {
  const css = await readFile(new URL("../dist/experience-redesign.css", import.meta.url), "utf8");
  const app = await readFile(new URL("../dist/app.js", import.meta.url), "utf8");
  const tutor = await readFile(new URL("../dist/live-pages.js", import.meta.url), "utf8");
  await transform(css, { loader: "css" });
  assert.ok(app.includes('["lesson","bank","tests","quiz","results"].includes(r)'));
  assert.ok(tutor.includes("data-tutor-prompt"));
});
