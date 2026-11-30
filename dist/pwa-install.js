(() => {
  "use strict";

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isMac = /Macintosh|Mac OS X/.test(navigator.userAgent) && !isIOS;
  const isAndroid = /Android/i.test(navigator.userAgent);
  const isWindows = /Windows/i.test(navigator.userAgent);
  const isFirefox = /Firefox\//i.test(navigator.userAgent);
  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const standalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    navigator.standalone === true;

  let installPrompt = null;
  let button;

  function makeButton() {
    if (button || standalone()) return;
    button = document.createElement("button");
    button.type = "button";
    button.id = "ruzmah-install-app";
    button.setAttribute("aria-label", "تثبيت تطبيق رُزمة");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>ثبّت تطبيق رُزمة</span>';
    Object.assign(button.style, {
      position: "fixed",
      insetInlineEnd: "16px",
      bottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
      zIndex: "9998",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "9px",
      minHeight: "48px",
      padding: "0 18px",
      border: "0",
      borderRadius: "999px",
      background: "#7460d4",
      color: "#fff",
      boxShadow: "0 8px 26px rgba(43, 31, 91, .22)",
      font: "600 14px/1.2 system-ui, sans-serif",
      cursor: "pointer",
      direction: "rtl"
    });
    const svg = button.querySelector("svg");
    Object.assign(svg.style, { width: "19px", height: "19px", flex: "0 0 auto" });
    button.addEventListener("click", onInstallClick);
    document.body.append(button);
  }

  function closeDialog() {
    document.getElementById("ruzmah-install-guide")?.remove();
  }

  function showGuide(title, steps, note) {
    closeDialog();
    const overlay = document.createElement("div");
    overlay.id = "ruzmah-install-guide";
    Object.assign(overlay.style, {
      position: "fixed", inset: "0", zIndex: "10000",
      display: "grid", placeItems: "center", padding: "20px",
      background: "rgba(20, 17, 31, .58)", direction: "rtl"
    });
    const panel = document.createElement("section");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "ruzmah-install-title");
    Object.assign(panel.style, {
      width: "min(100%, 390px)", padding: "24px",
      borderRadius: "22px", background: "#fff", color: "#282536",
      boxShadow: "0 18px 60px rgba(0,0,0,.25)",
      font: "16px/1.8 system-ui, sans-serif"
    });
    const heading = document.createElement("h2");
    heading.id = "ruzmah-install-title";
    heading.textContent = title;
    Object.assign(heading.style, { margin: "0 0 12px", fontSize: "21px" });
    const list = document.createElement("ol");
    Object.assign(list.style, { margin: "0", paddingInlineStart: "22px" });
    for (const step of steps) {
      const item = document.createElement("li");
      item.textContent = step;
      list.append(item);
    }
    const hint = document.createElement("p");
    hint.textContent = note;
    Object.assign(hint.style, { margin: "14px 0", color: "#6f6a7d", fontSize: "13px" });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "حسنًا";
    Object.assign(close.style, {
      width: "100%", minHeight: "46px", border: "0",
      borderRadius: "12px", background: "#7460d4",
      color: "#fff", font: "600 15px system-ui", cursor: "pointer"
    });
    close.addEventListener("click", closeDialog);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) closeDialog();
    });
    panel.append(heading, list, hint, close);
    overlay.append(panel);
    document.body.append(overlay);
    close.focus();
  }

  async function onInstallClick() {
    if (installPrompt) {
      installPrompt.prompt();
      const result = await installPrompt.userChoice.catch(() => null);
      installPrompt = null;
      if (result?.outcome === "accepted") button?.remove();
      return;
    }

    if (isIOS) {
      showGuide("إضافة رُزمة إلى الشاشة الرئيسية", [
        "اضغط زر المشاركة في المتصفح (رمز المربع والسهم للأعلى).",
        "اختر «إضافة إلى الشاشة الرئيسية».",
        "تأكد أن الاسم هو «رُزمة»، ثم اضغط «إضافة»."
      ], "إذا لم يظهر الخيار، افتح rzmh.me في Safari أو استخدم قائمة المشاركة في متصفحك.");
      return;
    }
    if (isMac && isSafari) {
      showGuide("إضافة رُزمة إلى Dock", [
        "من شريط القوائم أعلى الشاشة افتح File (ملف).",
        "اختر Add to Dock (إضافة إلى Dock).",
        "أكد اسم «رُزمة» ثم اختر Add (إضافة)."
      ], "تتوفر هذه الطريقة في إصدارات Safari الحديثة على macOS.");
      return;
    }
    if (isAndroid) {
      showGuide("تثبيت رُزمة على جهازك", [
        "افتح قائمة المتصفح ⋮ أعلى الشاشة.",
        "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
        "أكد التثبيت؛ ستظهر أيقونة رُزمة بين تطبيقاتك."
      ], "قد يختلف اسم الخيار حسب المتصفح والجهاز.");
      return;
    }
    if (isFirefox) {
      showGuide("تثبيت رُزمة", [
        "افتح rzmh.me في Google Chrome أو Microsoft Edge.",
        "اضغط زر «تثبيت تطبيق رُزمة» مرة أخرى.",
        "وافق على نافذة التثبيت التي يعرضها المتصفح."
      ], "Firefox على هذا الجهاز لا يتيح لنا فتح نافذة تثبيت PWA مباشرة.");
      return;
    }
    if (isWindows || isMac) {
      showGuide("تثبيت رُزمة كتطبيق", [
        "افتح قائمة المتصفح أعلى الشاشة.",
        "في Chrome اختر «تثبيت رُزمة»، وفي Edge اختر «التطبيقات» ثم «تثبيت هذا الموقع كتطبيق».",
        "وافق على التثبيت؛ ستظهر رُزمة كتطبيق مستقل."
      ], "استخدم Chrome أو Edge للحصول على أفضل تجربة تثبيت.");
      return;
    }
    showGuide("تثبيت رُزمة", [
      "افتح قائمة المتصفح.",
      "ابحث عن «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
      "اتبع تأكيدات المتصفح."
    ], "تختلف خيارات التثبيت باختلاف الجهاز والمتصفح.");
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    if (!standalone()) makeButton();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    button?.remove();
    button = null;
    closeDialog();
  });
  window.addEventListener("pageshow", () => {
    if (standalone()) {
      button?.remove();
      button = null;
    } else {
      makeButton();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", makeButton, { once: true });
  } else {
    makeButton();
  }
})();