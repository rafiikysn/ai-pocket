"use strict";

/* ════════════════════════════════════════════════════════════
   STORAGE
   ════════════════════════════════════════════════════════════ */
const CFG_KEY = "aipocket.config.v1";
const CHAT_KEY = "aipocket.chat.v1";
const LOG_KEY = "aipocket.logs.v1";
const RAPAT_KEY = "aipocket.rapat.v1";

const DEFAULT_BASE = "https://api.openai.com/v1";
const DEFAULT_CHAT_MODELS = ["gpt-4o-mini", "Model Biasa", "Model Uncensored"];
const DEFAULT_IMG_MODELS = ["dall-e-3", "Model Gambar Biasa", "Model Gambar Uncensored"];
const MAX_PROVIDERS = 20;

const DEMO_ID = "demo";
const DEMO_NAME = "Uji Coba";
const DEMO_BASE = "/demo/v1";
const DEMO_MODEL = "Model Demo";
const DEMO_MODEL_LEGACY = "Model Demo (Uji Coba)";
const DEMO_IMG_MODEL = "Gambar tidak tersedia di mode uji coba";

/* Pengaturan global (bukan per-provider) */
const RAPAT_DEFAULTS = {
  agentCount: 3,
  rounds: 2,
  tavilyKey: "",
  webSearch: true,
  judgeProviderId: "",
  judgeModel: "",
  agents: [],
};

const DEFAULTS = {
  theme: "auto",
  system: "",
  imgEditMode: "auto",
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

/* ── Provider: tiap entri punya Base URL, API key, dan model sendiri ── */
function providerNameFromUrl(url) {
  const s = String(url || "").trim();
  if (!s) return "Provider 1";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
    return u.host || "Provider 1";
  } catch {
    return "Provider 1";
  }
}

function shortId(prefix, idx) {
  return (
    prefix +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 6) +
    (idx == null ? "" : idx)
  );
}

function normalizeProvider(p, idx) {
  const src = p && typeof p === "object" ? p : {};
  const cleanList = (arr, fb) => {
    const out = (Array.isArray(arr) ? arr : [])
      .filter((x) => typeof x === "string" && x.trim())
      .map((x) => x.trim());
    return out.length ? out : fb.slice();
  };
  const out = {
    id: typeof src.id === "string" && src.id ? src.id : shortId("p", idx),
    name:
      typeof src.name === "string" && src.name.trim()
        ? src.name.trim().slice(0, 40)
        : "Provider " + ((idx || 0) + 1),
    baseUrl: typeof src.baseUrl === "string" ? src.baseUrl.trim() : "",
    apiKey: typeof src.apiKey === "string" ? src.apiKey.trim() : "",
    chatModels: cleanList(src.chatModels, DEFAULT_CHAT_MODELS),
    imgModels: cleanList(src.imgModels, DEFAULT_IMG_MODELS),
  };
  out.curChat = out.chatModels.includes(src.curChat) ? src.curChat : out.chatModels[0];
  out.curImg = out.imgModels.includes(src.curImg) ? src.curImg : out.imgModels[0];
  return out;
}

function newProviderObj(init) {
  const src = Object.assign(
    {
      baseUrl: "",
      apiKey: "",
      chatModels: DEFAULT_CHAT_MODELS.slice(),
      imgModels: DEFAULT_IMG_MODELS.slice(),
    },
    init || {}
  );
  return normalizeProvider(src);
}

/* Provider bawaan mode uji coba: tanpa akun/key, dilayani server lewat /demo/v1. */
function demoProviderObj() {
  return normalizeProvider({
    id: DEMO_ID,
    name: DEMO_NAME,
    baseUrl: DEMO_BASE,
    apiKey: "demo",
    chatModels: [DEMO_MODEL],
    imgModels: [DEMO_IMG_MODEL],
    curChat: DEMO_MODEL,
    curImg: DEMO_IMG_MODEL,
  });
}

function isDemoProvider(p) {
  if (!p) return false;
  const b = String(p.baseUrl || "").trim();
  if (!b) return false;
  try {
    const abs = /^https?:\/\//i.test(b)
      ? b
      : b.startsWith("/")
        ? "https://placeholder.invalid" + b
        : "https://" + b;
    return /\/demo\/v1\/?$/i.test(new URL(abs).pathname);
  } catch {
    return /(^|\/)demo\/v1\/?$/i.test(b);
  }
}

let cfg = Object.assign({}, DEFAULTS, loadJSON(CFG_KEY, {}));

(function migrateConfig() {
  let migrated = false;
  let list = (Array.isArray(cfg.providers) ? cfg.providers : [])
    .filter((p) => p && typeof p === "object")
    .map((p, i) => normalizeProvider(p, i));

  if (!list.length) {
    // migrasi format lama: satu koneksi flat (baseUrl/apiKey/model) di root config
    const hadLegacy = "baseUrl" in cfg || "apiKey" in cfg || "chatModels" in cfg;
    if (!hadLegacy) {
      // pengguna baru: mulai dengan mode uji coba yang langsung bisa dipakai
      list = [demoProviderObj()];
    } else {
      const baseUrl = typeof cfg.baseUrl === "string" ? cfg.baseUrl.trim() : "";
      const legacy = normalizeProvider(
        {
          name: providerNameFromUrl(baseUrl),
          baseUrl,
          apiKey: typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "",
          chatModels: cfg.chatModels,
          imgModels: cfg.imgModels,
          curChat: cfg.curChat,
          curImg: cfg.curImg,
        },
        0
      );
      list = [legacy];
    }
    migrated = true;
  }

  cfg.providers = list;
  for (const p of list) {
    const nextModels = p.chatModels.map((m) => (m === DEMO_MODEL_LEGACY ? DEMO_MODEL : m));
    if (nextModels.some((m, i) => m !== p.chatModels[i])) {
      p.chatModels = nextModels;
      migrated = true;
    }
    if (p.curChat === DEMO_MODEL_LEGACY) {
      p.curChat = DEMO_MODEL;
      migrated = true;
    }
  }
  if (!cfg.providers.some((p) => p.id === cfg.curProvider)) {
    cfg.curProvider = cfg.providers[0].id;
    migrated = true;
  }
  for (const k of [
    "baseUrl",
    "apiKey",
    "chatModels",
    "imgModels",
    "curChat",
    "curImg",
    "imgEnabled",
    "rapatEnabled",
  ]) {
    if (k in cfg) {
      delete cfg[k];
      migrated = true;
    }
  }
  if (!THEME_VALUES.includes(cfg.theme)) {
    cfg.theme = "auto";
    migrated = true;
  }
  const r = Object.assign(
    {},
    RAPAT_DEFAULTS,
    cfg.rapat && typeof cfg.rapat === "object" ? cfg.rapat : {}
  );
  r.agentCount = Math.min(5, Math.max(2, Number(r.agentCount) || 3));
  r.rounds = Math.min(3, Math.max(1, Number(r.rounds) || 2));
  r.webSearch = r.webSearch !== false;
  r.tavilyKey = typeof r.tavilyKey === "string" ? r.tavilyKey.trim() : "";
  r.judgeProviderId = typeof r.judgeProviderId === "string" ? r.judgeProviderId : "";
  r.judgeModel = typeof r.judgeModel === "string" ? r.judgeModel : "";
  r.agents = (Array.isArray(r.agents) ? r.agents : [])
    .filter((a) => a && typeof a === "object")
    .slice(0, 5)
    .map((a) => ({
      name: typeof a.name === "string" ? a.name.slice(0, 40) : "",
      providerId: typeof a.providerId === "string" ? a.providerId : "",
      model: typeof a.model === "string" ? a.model : "",
    }));
  cfg.rapat = r;
  for (const a of r.agents) {
    if (a.model === DEMO_MODEL_LEGACY) {
      a.model = DEMO_MODEL;
      migrated = true;
    }
  }
  if (r.judgeModel === DEMO_MODEL_LEGACY) {
    r.judgeModel = DEMO_MODEL;
    migrated = true;
  }
  if (!["auto", "gen", "edit"].includes(cfg.imgEditMode)) cfg.imgEditMode = "auto";
  if (typeof cfg.system !== "string") cfg.system = "";
  if (typeof cfg.imgSize !== "string") cfg.imgSize = DEFAULTS.imgSize;
  if (typeof cfg.imgFormat !== "string") cfg.imgFormat = "";
  if (migrated) saveJSON(CFG_KEY, cfg);
})();

/* Provider yang sedang dipakai (Base URL, key, model semua dari sini). */
function activeProvider() {
  return cfg.providers.find((p) => p.id === cfg.curProvider) || cfg.providers[0];
}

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

/* ── Riwayat rapat ───────────────────────────────────────── */
const MAX_RAPATS = 20;
let rapats = [];
let curRapatId = null;

function rapatTitleOf(r) {
  const t = r && typeof r.title === "string" ? r.title.trim() : "";
  if (t) return t;
  const topic = r && typeof r.topic === "string" ? r.topic.trim() : "";
  if (topic) return topic.slice(0, 80);
  const q = r && typeof r.question === "string" ? r.question.trim() : "";
  return (q || "Rapat baru").slice(0, 80);
}

(function loadRapats() {
  const saved = loadJSON(RAPAT_KEY, null);
  if (saved && Array.isArray(saved.list)) {
    rapats = saved.list
      .filter((r) => r && typeof r.id === "string" && Array.isArray(r.steps))
      .slice(0, MAX_RAPATS)
      .map((r) => ({
        ...r,
        title: rapatTitleOf(r),
        createdAt: r.createdAt || Date.now(),
        updatedAt: r.updatedAt || r.createdAt || Date.now(),
        topic: typeof r.topic === "string" ? r.topic : "",
        question: typeof r.question === "string" ? r.question : "",
        sources: Array.isArray(r.sources) ? r.sources : [],
        steps: r.steps.filter((x) => x && typeof x === "object"),
        verdict: typeof r.verdict === "string" ? r.verdict : null,
        status: r.status || "done",
      }));
    curRapatId = rapats.some((r) => r.id === saved.currentId) ? saved.currentId : null;
  }
})();

function newRapatObj(topic, question) {
  const now = Date.now();
  return {
    id: "r" + now.toString(36) + Math.random().toString(36).slice(2, 6),
    createdAt: now,
    updatedAt: now,
    title: rapatTitleOf({ topic: topic, question: question }),
    topic: String(topic || "").slice(0, 120),
    question: String(question || "").slice(0, 2000),
    sources: [],
    steps: [],
    verdict: null,
    status: "running",
  };
}

function saveRapats() {
  try {
    localStorage.setItem(
      RAPAT_KEY,
      JSON.stringify({ currentId: curRapatId, list: rapats.slice(0, MAX_RAPATS) })
    );
  } catch {
    toast("Penyimpanan browser penuh — riwayat rapat lama dipangkas.");
    rapats = rapats.slice(0, 5);
    try {
      localStorage.setItem(RAPAT_KEY, JSON.stringify({ currentId: curRapatId, list: rapats }));
    } catch {}
  }
}
