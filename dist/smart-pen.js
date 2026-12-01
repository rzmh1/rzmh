import { api } from "./api.js";
import { icon } from "./ui.js";

const tools = [
  ["pen", "pen", "القلم"],
  ["marker", "layers", "التمييز"],
  ["eraser", "close", "الممحاة"],
  ["crop", "file", "القص"],
];

export function mountSmartPen(toast, surface = null, scoped = null) {
  const root = surface || document.querySelector(".lesson-content") || document.querySelector(".question-card") || document.querySelector("#main");
  if (!root) return () => {};
  const scope = scoped || location.hash.split("?")[0].replace(/^#\//, "");
  const endpoint = "/api/student/ink?scope=" + encodeURIComponent(scope);
  const canvas = document.createElement("canvas");
  canvas.className = "smart-ink";
  canvas.setAttribute("aria-hidden", "true");
  const controls = document.createElement("div");
  controls.className = "study-pen";
  const launcher = document.createElement("button");
  launcher.className = "smart-launcher";
  launcher.type = "button";
  launcher.innerHTML = icon("pen");
  launcher.setAttribute("aria-label", "القلم الذكي");
  launcher.setAttribute("aria-expanded", "false");
  const dock = document.createElement("section");
  dock.className = "smart-dock";
  dock.id = "study-pen-tools";
  dock.hidden = true;
  dock.setAttribute("aria-label", "أدوات القلم");
  launcher.setAttribute("aria-controls", dock.id);
  dock.innerHTML = `<div class="smart-tools" role="toolbar" aria-label="أدوات الرسم">${tools.map(([mode, ico, label]) => `<button type="button" data-smart-mode="${mode}" aria-pressed="false">${icon(ico)}<span>${label}</span></button>`).join("")}</div>
    <div class="study-pen-options"><button type="button" class="btn btn-ghost btn-sm" data-smart="undo">تراجع</button><button type="button" class="btn btn-ghost btn-sm" data-smart="close">إيقاف الرسم</button></div>
    <p class="smart-status" role="status"></p>
    <div class="smart-crop-actions" hidden><img class="study-crop-preview" alt="معاينة القصاصة">
    <button type="button" class="btn btn-outline btn-sm" data-smart="save">حفظ في دفتر القصاصات</button>
    <button type="button" class="btn btn-primary btn-sm" data-smart="tutor">إرسال إلى المدرّس الذكي</button></div>`;
  const oldPosition = root.style.position;
  root.style.position = "relative";
  root.append(canvas);
  controls.append(launcher, dock);
  document.body.append(controls);
  const ctx = canvas.getContext("2d");
  const status = dock.querySelector(".smart-status");
  const actions = dock.querySelector(".smart-crop-actions");
  let strokes = [], mode = "view", active, origin, selection, cropImage;
  let pointer = null, dragging, moved = false, loading = true, disposed = false;
  let queue = Promise.resolve();

  function paint() {
    const width = root.clientWidth, height = root.scrollHeight;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(16000000 / (width * height)));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const stroke of strokes) {
      ctx.save();
      ctx.globalCompositeOperation = stroke.kind === "eraser" ? "destination-out" : "source-over";
      ctx.globalAlpha = stroke.kind === "marker" ? .28 : 1;
      ctx.strokeStyle = ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      stroke.points.forEach((point, index) => index ? ctx.lineTo(point.x * width, point.y * height) : ctx.moveTo(point.x * width, point.y * height));
      if (stroke.points.length === 1) {
        ctx.arc(stroke.points[0].x * width, stroke.points[0].y * height, stroke.size / 2, 0, 2 * Math.PI);
        ctx.fill();
      } else ctx.stroke();
      ctx.restore();
    }
    if (selection) {
      ctx.strokeStyle = "#674bc1";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(selection.x * width, selection.y * height, selection.w * width, selection.h * height);
      ctx.setLineDash([]);
    }
  }

  function persist() {
    const body = { strokes: structuredClone(strokes) };
    queue = queue.catch(() => {}).then(() => api(endpoint, { method:"PUT", body })).catch(err => { if (!disposed) toast(err.message); });
  }
  function panel(open) {
    dock.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) placeDock();
  }
  function setMode(next) {
    mode = next;
    launcher.dataset.mode = next;
    root.classList.toggle("study-pen-active", next !== "view");
    dock.querySelectorAll("[data-smart-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.smartMode === next)));
    selection = null;
    paint();
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    const clamp = value => Math.max(0, Math.min(1, value));
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }
  function down(event) {
    if (loading || mode === "view" || pointer !== null || event.button !== 0 ||
        event.target.closest("button,a,input,select,textarea,summary,video,audio,label,[contenteditable]")) return;
    const p = point(event);
    pointer = event.pointerId;
    root.setPointerCapture(pointer);
    event.preventDefault();
    if (mode === "crop") {
      origin = p;
      selection = { ...p, w: 0, h: 0 };
    } else {
      active = { kind: mode, color: mode === "marker" ? "#ffcc23" : "#6552bd", size: mode === "marker" ? 18 : mode === "eraser" ? 28 : 3, points: [p] };
      if (strokes.length >= 500) strokes.shift();
      strokes.push(active);
    }
    paint();
  }
  function move(event) {
    if (pointer !== event.pointerId) return;
    const p = point(event);
    if (origin) selection = { x: Math.min(origin.x, p.x), y: Math.min(origin.y, p.y), w: Math.abs(origin.x - p.x), h: Math.abs(origin.y - p.y) };
    else if (active && active.points.length < 10000) active.points.push(p);
    paint();
  }
  async function capture() {
    const rect = root.getBoundingClientRect(), chosen = selection;
    setMode("view");
    if (!chosen || chosen.w * rect.width < 10 || chosen.h * root.scrollHeight < 10) return;
    try {
      const { default: render } = await import("./assets/capture.bundle.js");
      const image = await render(root, {
        scale: Math.min(devicePixelRatio || 1, 2),
        backgroundColor: getComputedStyle(document.body).backgroundColor,
        useCORS: true, allowTaint: false, logging: false,
        ignoreElements: element => element === canvas || element.matches?.("iframe,video"),
        x: chosen.x * rect.width, y: chosen.y * root.scrollHeight,
        width: chosen.w * rect.width, height: chosen.h * root.scrollHeight,
      });
      if (disposed) return;
      cropImage = image.toDataURL("image/png");
      actions.querySelector("img").src = cropImage;
      actions.hidden = false;
      status.textContent = "القصاصة جاهزة";
      panel(true);
    } catch { if (!disposed) toast("تعذّر تجهيز القصاصة. جرّب تحديد نص السؤال."); }
  }
  function up(event) {
    if (pointer !== event.pointerId) return;
    pointer = null;
    if (active) { active = null; persist(); }
    if (origin) { origin = null; void capture(); }
  }
  function cancel() {
    pointer = null;
    if (active) { strokes = strokes.filter(stroke => stroke !== active); active = null; }
    origin = selection = null;
    paint();
  }
  launcher.onpointerdown = event => {
    moved = false;
    dragging = { x: event.clientX, y: event.clientY };
    launcher.setPointerCapture(event.pointerId);
  };
  launcher.onpointermove = event => {
    if (!dragging || Math.hypot(event.clientX - dragging.x, event.clientY - dragging.y) < 9 && !moved) return;
    moved = true;
    panel(false);
    const width = launcher.offsetWidth, height = launcher.offsetHeight;
    controls.style.left = Math.max(8, Math.min(innerWidth - width - 8, event.clientX - width / 2)) + "px";
    controls.style.top = Math.max(70, Math.min(innerHeight - height - 82, event.clientY - height / 2)) + "px";
    controls.style.right = controls.style.bottom = "auto";
  };
  function placeDock() {
    if (!controls.style.left) return;
    const rect = launcher.getBoundingClientRect();
    const height = dock.offsetHeight, width = dock.offsetWidth;
    const x = Math.max(8, Math.min(innerWidth - width - 8, rect.left));
    const y = rect.top > height + 18 ? rect.top - height - 8 : Math.min(rect.bottom + 8, innerHeight - height - 8);
    Object.assign(dock.style, { left: x + "px", top: Math.max(8, y) + "px", bottom: "auto", right: "auto" });
  }
  function resetPlacement() {
    controls.style.left = controls.style.right = controls.style.top = controls.style.bottom = "";
    dock.style.left = dock.style.right = dock.style.top = dock.style.bottom = "";
  }
  launcher.onpointerup = launcher.onpointercancel = () => { dragging = null; };
  launcher.onclick = () => {
    if (moved) { moved = false; return; }
    panel(dock.hidden);
  };
  async function action(event) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.smartMode) {
      cropImage = null;
      actions.hidden = true;
      status.textContent = "";
      setMode(button.dataset.smartMode);
      panel(false);
      launcher.focus({ preventScroll: true });
      return;
    }
    const task = button.dataset.smart;
    if (task === "close") { setMode("view"); panel(false); launcher.focus({ preventScroll: true }); }
    if (task === "undo" && !loading && strokes.length) { strokes.pop(); paint(); persist(); }
    if (!cropImage || !["save", "tutor"].includes(task)) return;
    button.disabled = true;
    try {
      if (task === "save") {
        await api("/api/notebook", { method: "POST", body: {
          title: "قصاصة من " + (document.querySelector("#main h1")?.textContent || "رُزمة"),
          image: cropImage, source: location.hash.split("?")[0],
        } });
        toast("حُفظت القصاصة في حسابك");
        cropImage = null;
        actions.hidden = true;
        panel(false);
      } else {
        sessionStorage.setItem("ruzmah-pending-tutor-image", cropImage);
        location.hash = "#/tutor";
      }
    } catch (err) { toast(err.message); }
    finally { button.disabled = false; }
  }
  function escape(event) {
    if (event.key !== "Escape" || (mode === "view" && dock.hidden)) return;
    setMode("view");
    panel(false);
    launcher.focus({ preventScroll: true });
  }
  const events = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", cancel]];
  for (const [event, listener] of events) root.addEventListener(event, listener);
  dock.addEventListener("click", action);
  document.addEventListener("keydown", escape);
  window.addEventListener("resize", resetPlacement);
  const observer = new ResizeObserver(paint);
  observer.observe(root);
  void api(endpoint).then(data => { if (!disposed) { strokes = data; loading = false; paint(); } }).catch(err => {
    if (!disposed) toast(err.message);
  });
  return () => {
    disposed = true;
    observer.disconnect();
    for (const [event, listener] of events) root.removeEventListener(event, listener);
    document.removeEventListener("keydown", escape);
    window.removeEventListener("resize", resetPlacement);
    root.classList.remove("study-pen-active");
    root.style.position = oldPosition;
    canvas.remove();
    controls.remove();
  };
}
