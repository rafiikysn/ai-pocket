"use strict";

/* ════════════════════════════════════════════════════════════
   STORAGE
   ════════════════════════════════════════════════════════════ */
const CFG_KEY = "aipocket.config.v1";
const CHAT_KEY = "aipocket.chat.v1";
const LOG_KEY = "aipocket.logs.v1";

const DEFAULTS = {
  baseUrl: "https://openai.com",
  apiKey: "",
  system: "",
  chatModels: ["gpt-4o-mini", "Model Biasa", "Model Uncensored"],
  imgModels: ["dall-e-3", "Model Gambar Biasa", "Model Gambar Uncensored"],
  curChat: "gpt-4o-mini",
  curImg: "dall-e-3",
  imgEditMode: "auto",
  imgEnabled: false,
  imgSize: "1024x1024",
  imgFormat: "",
};

function loadJSON(k, fb) {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v === null ? fb : v;
  } catch {
    return fb;
  }
}
function saveJSON(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
}

let cfg = Object.assign({}, DEFAULTS, loadJSON(CFG_KEY, {}));
if (!Array.isArray(cfg.chatModels) || !cfg.chatModels.length)
  cfg.chatModels = DEFAULTS.chatModels.slice();
if (!Array.isArray(cfg.imgModels) || !cfg.imgModels.length)
  cfg.imgModels = DEFAULTS.imgModels.slice();
if (!cfg.chatModels.includes(cfg.curChat)) cfg.curChat = cfg.chatModels[0];
if (!cfg.imgModels.includes(cfg.curImg)) cfg.curImg = cfg.imgModels[0];
if (!["auto", "gen", "edit"].includes(cfg.imgEditMode)) cfg.imgEditMode = "auto";
cfg.imgEnabled = cfg.imgEnabled === true;

/* ── Sesi chat (multi sesi + riwayat) ───────────────────── */
const SESS_KEY = "aipocket.sessions.v2";
const MAX_SESSIONS = 50;

function validMessages(arr) {
  return (Array.isArray(arr) ? arr : [])
    .filter(
      (m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"
    )
    .map((m) => ({ role: m.role, content: m.content, atts: Array.isArray(m.atts) ? m.atts : [] }));
}

function newSessionObj() {
  return {
    id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: "Sesi baru",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  };
}

/* Judul sesi otomatis dari pesan user pertama */
function deriveTitle(messages) {
  for (const m of messages || []) {
    if (m.role !== "user") continue;
    const t = String(m.content || "")
      .trim()
      .replace(/\s+/g, " ");
    if (t) return t.slice(0, 44);
    const img = (m.atts || []).find((a) => a.kind === "image");
    if (img) return "Gambar: " + img.name;
    const f = (m.atts || [])[0];
    if (f) return "File: " + f.name;
  }
  return "Sesi baru";
}

let sessions = [],
  curId = null,
  chat = [];

function syncChat() {
  if (!sessions.length) sessions = [newSessionObj()];
  if (!sessions.some((s) => s.id === curId)) curId = sessions[0].id;
  chat = sessions.find((s) => s.id === curId).messages;
}
function curSession() {
  if (!sessions.some((s) => s.id === curId)) {
    sessions.push(newSessionObj());
    curId = sessions[sessions.length - 1].id;
  }
  return sessions.find((s) => s.id === curId);
}

(function loadSessions() {
  const saved = loadJSON(SESS_KEY, null);
  if (saved && Array.isArray(saved.sessions) && saved.sessions.length) {
    sessions = saved.sessions
      .filter((s) => s && typeof s.id === "string")
      .map((s) => ({
        id: s.id,
        title: typeof s.title === "string" && s.title ? s.title : "Sesi baru",
        createdAt: s.createdAt || Date.now(),
        updatedAt: s.updatedAt || s.createdAt || Date.now(),
        messages: validMessages(s.messages),
      }));
    curId = sessions.some((s) => s.id === saved.currentId) ? saved.currentId : sessions[0].id;
  }
  if (!sessions.length) {
    // migrasi riwayat versi lama (satu sesi tunggal)
    const legacy = validMessages(loadJSON(CHAT_KEY, []));
    const s = newSessionObj();
    s.messages = legacy;
    s.title = deriveTitle(legacy);
    sessions = [s];
    curId = s.id;
    if (legacy.length) {
      try {
        localStorage.removeItem(CHAT_KEY);
      } catch {}
    }
  }
  curId = pruneEmpty(curId);
  syncChat();
})();

const saveCfg = () => saveJSON(CFG_KEY, cfg);

/* Simpan seluruh store. `sess` = sesi yang isinya baru berubah (bumped & judul di-update). */
function saveStore(sess) {
  if (sess) {
    sess.updatedAt = Date.now();
    if (!sess.title || sess.title === "Sesi baru") sess.title = deriveTitle(sess.messages);
  }

  const payload = { currentId: curId, sessions: sessions };
  try {
    localStorage.setItem(SESS_KEY, JSON.stringify(payload));
    return;
  } catch {}

  try {
    const slim = {
      currentId: curId,
      sessions: sessions.map((x) => ({
        id: x.id,
        title: x.title,
        createdAt: x.createdAt,
        updatedAt: x.updatedAt,
        messages: x.messages.map((m) => ({
          role: m.role,
          content: m.content,
          atts: (m.atts || [])
            .filter((a) => a.kind === "text")
            .map((a) => ({ kind: "text", name: a.name, text: (a.text || "").slice(0, 4000) })),
        })),
      })),
    };
    localStorage.setItem(SESS_KEY, JSON.stringify(slim));
    toast("Penyimpanan browser penuh — riwayat disimpan tanpa gambar.");
    log("store", "Penyimpanan penuh — riwayat disimpan tanpa gambar", "warn");
  } catch {}
}

/* Buang sesi kosong kecuali yang sedang dipakai — biar tidak menumpuk "Sesi baru" */
function pruneEmpty(keepId) {
  sessions = sessions.filter((s) => s.messages.length > 0 || s.id === keepId);
  if (!sessions.length) {
    const n = newSessionObj();
    sessions = [n];
    return n.id;
  }
  return sessions.some((s) => s.id === keepId) ? keepId : sessions[0].id;
}
