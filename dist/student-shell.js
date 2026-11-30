import { account } from "./api.js";
import { escape as e } from "./data.js";
import { icon, logo } from "./ui.js";

export const studentRoutes = ["notebook","dashboard","welcome","choose","courses","study-course","practice","journey","learning-settings","bank","tests","quiz","results","mistakes","plan","progress","tutor","leaks","scratch","lesson","subscription"];
export const inStudentSpace = (route) => studentRoutes.includes(route) && !!account.user && (account.entitled || account.user.role === "admin");

const groups = [
  ["الرئيسية", [["dashboard","shapes","اليوم"]]],
  ["التعلّم", [["courses","book","دوراتي"],["plan","calendar","خطتي"]]],
  ["التدريب", [["practice","target","تدرّب"],["bank","book","بنك الأسئلة"],["tests","clock","الاختبارات"]]],
  ["المراجعة", [["leaks","file","التسريبات"],["mistakes","error","دفتر الأخطاء"]]],
  ["أدواتي", [["notebook/clips","book","دفتر القصاصات"],["notebook/downloads","file","تنزيلاتي"],["tutor","spark","المدرّس الذكي"]]]
];
const tabs = [["dashboard","shapes","اليوم"],["courses","book","دوراتي"],["practice","target","تدرّب"],["notebook/downloads","book","تنزيلاتي"]];
const activeOf = (r) => ({journey:"dashboard",progress:"dashboard",welcome:"plan",choose:"courses","study-course":"courses","learning-settings":"dashboard",quiz:"tests",results:"tests",lesson:"courses"})[r] || r;
const initial = () => e((account.user?.name || "ط").trim().slice(0,1));

export function studentHeader(){
 const admin=account.user?.role==="admin";
 return `<header class="rz-topbar"><a class="rz-brand" href="#/dashboard">${logo()}</a><button class="rz-icon-link rz-menu-trigger" data-action="student-menu" aria-label="المزيد من أدوات الطالب" aria-controls="app-side" aria-expanded="false">${icon("menu")}</button><div class="rz-top-context"><span class="rz-live-dot"></span><span>مساحة تعلّمك</span></div><div class="rz-top-actions">${admin?`<a class="rz-icon-link" href="#/admin" aria-label="الإدارة">${icon("settings")}</a>`:""}<button class="rz-icon-link theme-toggle" data-action="theme" aria-label="تبديل الوضع الليلي">${icon(document.documentElement.dataset.theme==="dark"?"sun":"moon")}</button><a class="rz-profile" href="#/subscription"><span class="rz-avatar">${initial()}</span><span class="rz-profile-name">${e(account.user?.name||"حسابي")}</span></a></div></header>`;
}
export function studentSidebar(active){
 const current=active==="notebook" ? location.hash.includes("/clips") ? "notebook/clips" : "notebook/downloads" : activeOf(active);
 return `<aside class="rz-sidebar" id="app-side"><nav class="rz-student-links" aria-label="قائمة الطالب">${groups.map(([title,items])=>`<section class="rz-nav-group"><h2>${title}</h2>${items.map(([id,ico,label])=>`<a href="#/${id}" class="${current===id?"is-active":""}" ${current===id?'aria-current="page"':""}>${icon(ico)}<span>${label}</span>${current===id?'<i></i>':""}</a>`).join("")}</section>`).join("")}</nav><div class="rz-sidebar-bottom"><a href="#/subscription">${icon("user")}<span>الاشتراك والحساب</span></a><a href="#/learning-settings">${icon("sliders")}<span>إعدادات التعلّم</span></a><a href="#/">${icon("home")}<span>العودة إلى رُزمة</span></a><button data-action="logout">${icon("logout")}<span>تسجيل الخروج</span></button></div></aside>`;
}
export function studentTabbar(active){
 const current=active==="notebook" && !location.hash.includes("/clips") ? "notebook/downloads" : active==="bank" ? "practice" : activeOf(active);
 return `<nav class="rz-mobile-nav" aria-label="التنقل السريع">${tabs.map(([id,ico,label])=>`<a href="#/${id}" class="${current===id?"is-active":""}" ${current===id?'aria-current="page"':""}>${icon(ico)}<span>${label}</span></a>`).join("")}</nav>`;
}
export function studentFrame(content,active){
 return `<div class="rz-student-app">${studentHeader()}<div class="rz-workspace">${studentSidebar(active)}<main id="main" tabindex="-1" class="rz-main"><div class="rz-main-inner">${content}</div></main></div>${studentTabbar(active)}<button class="rz-mobile-scrim" data-action="student-menu" aria-label="إغلاق القائمة" tabindex="-1"></button></div>`;
}
