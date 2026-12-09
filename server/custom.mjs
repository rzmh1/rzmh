import { randomUUID, randomBytes } from "node:crypto";
import { fail, cleanText } from "./security.mjs";

export const PAGE_PLACEMENTS = Object.freeze({
  home: ["shell", "top", "hero", "exams", "catalog", "features", "pricing", "faq", "bottom"],
  student: ["shell", "top", "bottom"],
  dashboard: ["shell", "top", "hero", "today", "extras", "upcoming", "timer", "courses", "accuracy", "bottom"],
  choose: ["top", "bottom"],
  sections: ["top", "bottom"],
  section: ["top", "bottom"],
  course: ["top", "bottom"],
  lesson: ["top", "bottom"],
  tools: ["top", "bottom"],
  tutor: ["top", "bottom"],
  bank: ["top", "bottom"],
  tests: ["top", "bottom"],
  quiz: ["top", "bottom"],
  results: ["top", "bottom"],
  mistakes: ["top", "bottom"],
  plan: ["top", "bottom"],
  progress: ["top", "bottom"],
  notebook: ["top", "bottom"],
  leaks: ["top", "bottom"],
  subscription: ["top", "bottom"],
  updates: ["top", "bottom"],
  about: ["top", "bottom"],
  welcome: ["top", "bottom"],
  "learning-settings": ["top", "bottom"],
});

const LEGACY_SCOPES = new Set([
  "home", "internal", "all", "section", "course", "lesson", "pricing",
  "tutor", "track", "instructor", "tests", "quiz", "results", "dashboard",
  "journey", "choose", "bank", "mistakes", "tools", "updates", "about",
]);

export function parsePageBlockScope(scope) {
  const match = /^pageblock:([a-z0-9-]{3,16}):([a-z-]{2,20}):([a-z0-9-]{2,32})$/.exec(String(scope || ""));
  if (!match) return null;
  const [, blockId, page, placement] = match;
  const validPlacement = Object.hasOwn(PAGE_PLACEMENTS, page) && (PAGE_PLACEMENTS[page].includes(placement) || (page === "home" && /^section-[a-z0-9-]{3,32}$/.test(placement)));
  if (!validPlacement) return null;
  return { blockId, page, placement };
}

export function codeInput(b) {
  let scope, pageBlock = null;
  if (b.page !== undefined || b.placement !== undefined || b.blockId !== undefined) {
    const page = cleanText(b.page || "", 24);
    const placement = cleanText(b.placement || "", 24);
    const blockId = cleanText(b.blockId || "", 16).toLowerCase();
    const validPlacement = Object.hasOwn(PAGE_PLACEMENTS, page) && (PAGE_PLACEMENTS[page].includes(placement) || (page === "home" && /^section-[a-z0-9-]{3,32}$/.test(placement)));
    if (!validPlacement) fail(400, "مكان القسم غير صالح");
    if (!/^[a-z0-9-]{3,16}$/.test(blockId))
      fail(400, "معرّف القسم غير صالح");
    scope = `pageblock:${blockId}:${page}:${placement}`;
    pageBlock = {
      blockId,
      page,
      placement,
      title: cleanText(b.title || "قسم مخصص", 100),
      order: Math.max(0, Math.min(1000, Math.round(Number(b.order) || 100))),
      visible: b.visible !== false,
    };
  } else {
    scope = cleanText(b.scope || "home", 60);
    const parsed = parsePageBlockScope(scope);
    if (parsed) {
      pageBlock = {
        ...parsed,
        title: cleanText(b.title || "قسم مخصص", 100),
        order: Math.max(0, Math.min(1000, Math.round(Number(b.order) || 100))),
        visible: b.visible !== false,
      };
    } else if (!LEGACY_SCOPES.has(scope)) {
      fail(400, "نطاق التخصيص غير صالح");
    }
  }
  return {
    scope,
    ...(pageBlock || {}),
    html: cleanText(b.html || "", 100000),
    css: cleanText(b.css || "", 100000),
    js: cleanText(b.js || "", 100000),
    height: Math.max(180, Math.min(1600, Number(b.height) || 400)),
  };
}

export function frame(code) {
  const nonce = randomBytes(20).toString("base64");
  const safeScript = code.js.replace(/<\\/script/gi, "<\\\\/script"),
    safeStyle = code.css.replace(/<\\/style/gi, "<\\\\/style");
  return {
    csp: `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; font-src data:; media-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts`,
    html: `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:Tahoma,sans-serif;color:#27213d;padding:20px;margin:0}*{box-sizing:border-box}${safeStyle}</style></head><body>${code.html}<script nonce="${nonce}">${safeScript}</script></body></html>`,
  };
}

export function saveCode(store, user, b, status = "draft") {
  const code = codeInput(b), id = randomUUID(), createdAt = new Date().toISOString();
  if (code.page && b.page === undefined) {
    const existing = store.db.prepare("SELECT title,sort_order,visible FROM page_blocks WHERE id=? AND deleted_at IS NULL").get(code.blockId);
    if (existing) {
      code.title = existing.title;
      code.order = existing.sort_order;
      code.visible = Boolean(existing.visible);
    }
  }
  store.db
    .prepare("INSERT INTO custom_versions VALUES(?,?,?,?,?,?,?,?,?)")
    .run(id, code.scope, code.html, code.css, code.js, code.height, status, user.id, createdAt);

  if (code.page) {
    const existing = store.db.prepare("SELECT scope FROM page_blocks WHERE id=?").get(code.blockId);
    if (status === "published") {
      if (existing && existing.scope !== code.scope)
        store.db.prepare("DELETE FROM custom_active WHERE scope=?").run(existing.scope);
      store.db.prepare(
        `INSERT INTO page_blocks(id,page,slot,title,sort_order,visible,scope,created_by,created_at,updated_at,deleted_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,NULL)
         ON CONFLICT(id) DO UPDATE SET page=excluded.page,slot=excluded.slot,title=excluded.title,
           sort_order=excluded.sort_order,visible=excluded.visible,scope=excluded.scope,
           updated_at=excluded.updated_at,deleted_at=NULL`,
      ).run(code.blockId,code.page,code.placement,code.title,code.order,code.visible?1:0,code.scope,user.id,createdAt,createdAt);
      store.db.prepare(
        "INSERT INTO custom_active VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET version_id=excluded.version_id",
      ).run(code.scope,id);
    } else if (!existing) {
      store.db.prepare(
        `INSERT INTO page_blocks(id,page,slot,title,sort_order,visible,scope,created_by,created_at,updated_at,deleted_at)
         VALUES(?,?,?,?,?,0,?,?,?,?,NULL)`,
      ).run(code.blockId,code.page,code.placement,code.title,code.order,code.scope,user.id,createdAt,createdAt);
    }
  } else if (status === "published") {
    store.db.prepare(
      "INSERT INTO custom_active VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET version_id=excluded.version_id",
    ).run(code.scope,id);
  }

  store.audit(user.id, "custom." + status, id);
  return { id, ...code, status };
}
