import { account } from "./api.js";
import { escape as e } from "./data.js";
import { icon, logo } from "./ui.js";

export const studentRoutes = ["notebook","dashboard","welcome","choose","courses","study-course","practice","journey","learning-settings","bank","tests","quiz","results","mistakes","plan","progress","tutor","leaks","scratch","lesson","subscription","notifications"];
export const inStudentSpace = (route) => studentRoutes.includes(route) && !!account.user && (account.entitled || account.user.role === "admin");

const groups = [
  ["الرئيسية", [["dashboard","shapes","اليوم"]]],
  ["التعلّم", [["courses","book","دوراتي"],["plan","calendar","خطتي"]]],
  ["التدريب", [["practice","target","تدرّب"],["bank","book","بنك الأسئلة"],["tests","clock","الاختبارات"]]],
  ["المراجعة", [["leaks","file","التسريبات"],["mistakes","error","دفتر الأخطاء"]]],
  ["أدواتي", [["tutor","spark","المدرّس الذكي"],["notebook/downloads","file","تنزيلاتي"],["notebook/clips","book","دفتر القصاصات"]]],
  ["الإعدادات", [["learning-settings","settings","الإعدادات الشخصية"]]]
];
const tabs = [["dashboard","shapes","اليوم"],["courses","book","دوراتي"],["practice","target","تدرّب"]];
const activeOf = (r) => ({journey:"dashboard",progress:"dashboard",welcome:"plan",choose:"courses","study-course":"courses",quiz:"tests",results:"tests",lesson:"courses"})[r] || r;
const initial = () => e((account.user?.name || "ط").trim().slice(0,1));

export const sidebarKey = "ruzmah-sidebar-compact";
export function sidebarCompact(){
  try { return localStorage.getItem(sidebarKey) === "1"; } catch { return false; }
}

export function studentHeader(){
  const dark = document.documentElement.dataset.theme === "dark";
  return `<header class="rz-topbar">${logo()}<div class="rz-top-actions">
    <a class="rz-icon-link" href="#/notifications" aria-label="الإشعارات">${icon("bell")}</a>
    <button type="button" class="rz-icon-link theme-toggle" data-action="theme" aria-label="${dark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي"}">${icon(dark ? "sun" : "moon")}</button>
    <a class="rz-profile" href="#/subscription" aria-label="حسابي"><span class="rz-avatar">${initial()}</span><span class="rz-profile-name">${e(account.user?.name || "حسابي")}</span></a>
  </div></header>`;
}
export function studentSidebar(active){
 const current=active==="notebook" ? location.hash.includes("/clips") ? "notebook/clips" : "notebook/downloads" : activeOf(active);
 return `<aside class="rz-sidebar" id="app-side"><button type="button" class="rz-side-toggle rz-icon-link" data-action="student-sidebar" aria-controls="student-links" aria-expanded="${!sidebarCompact()}" aria-label="${sidebarCompact() ? "توسيع القائمة" : "تصغير القائمة"}">${icon("menu")}</button><nav id="student-links" class="rz-student-links" aria-label="قائمة الطالب">${groups.map(([title,items])=>`<section class="rz-nav-group"><h2>${title}</h2>${items.map(([id,ico,label])=>`<a href="#/${id}" title="${label}" class="${current===id?"is-active":""}" ${current===id?'aria-current="page"':""}>${icon(ico)}<span>${label}</span>${current===id?'<i></i>':""}</a>`).join("")}</section>`).join("")}</nav><div class="rz-sidebar-bottom">${account.user?.role === "admin" ? `<a href="#/admin" title="لوحة الإدارة">${icon("settings")}<span>لوحة الإدارة</span></a>` : ""}<a href="#/subscription" title="الاشتراك والحساب">${icon("user")}<span>الاشتراك والحساب</span></a><a href="#/" title="العودة إلى رُزمة">${icon("layers")}<span>العودة إلى رُزمة</span></a><button data-action="logout" title="تسجيل الخروج">${icon("logout")}<span>تسجيل الخروج</span></button></div></aside>`;
}
export function studentTabbar(active){
 const current=active==="notebook" && !location.hash.includes("/clips") ? "notebook/downloads" : active==="bank" ? "practice" : activeOf(active);
 return `<nav class="rz-mobile-nav" aria-label="التنقل السريع">${tabs.map(([id,ico,label])=>`<a href="#/${id}" class="${current===id?"is-active":""}" ${current===id?'aria-current="page"':""}>${icon(ico)}<span>${label}</span></a>`).join("")}<button type="button" class="rz-menu-trigger ${!tabs.some(([id]) => id === current) ? "is-active" : ""}" data-action="student-menu" aria-controls="app-side" aria-expanded="false">${icon("menu")}<span>المزيد</span></button></nav>`;
}
export function studentFrame(content,active){
 return `<div class="rz-student-app${sidebarCompact() ? " sidebar-compact" : ""}">${studentHeader()}<div class="rz-workspace">${studentSidebar(active)}<main id="main" tabindex="-1" class="rz-main"><div class="rz-main-inner">${content}</div></main></div>${studentTabbar(active)}<button class="rz-mobile-scrim" data-action="student-menu" aria-label="إغلاق القائمة" tabindex="-1"></button></div>`;
}
