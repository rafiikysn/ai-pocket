"use strict";

/* ════════════════════════════════════════════════════════════
   LOG DEBUG (ringkas, buat lapor bug — API key selalu disamarkan)
   ════════════════════════════════════════════════════════════ */
const MAX_LOGS = 150;
let LOGS = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    return Array.isArray(v) ? v.slice(-MAX_LOGS) : [];
  } catch {
    return [];
  }
})();

function maskSecrets(s) {
  return String(s == null ? "" : s)
    .replace(/\b(sk-[A-Za-z0-9_\-]{4,})/g, "sk-***")
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1***")
    .replace(
      /((?:api[_-]?key|key|token|access_token|sig|signature)\s*[=:]\s*["']?)[^\s"'&,}]+/gi,
      "$1***"
    );
}
const logTime = (t) => {
  const d = new Date(t),
    p = (n) => String(n).padStart(2, "0");
  return p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
};

function log(tag, msg, level) {
  const e = {
    t: Date.now(),
    lvl: level === "err" ? "err" : level === "warn" ? "warn" : "info",
    tag: String(tag).slice(0, 20),
    msg: maskSecrets(msg).replace(/\s+/g, " ").slice(0, 400),
  };
  LOGS.push(e);
  if (LOGS.length > MAX_LOGS) LOGS = LOGS.slice(-MAX_LOGS);
  saveJSON(LOG_KEY, LOGS);
  renderLogs();
}

let logViewEl = null;
function renderLogs() {
  if (!logViewEl) logViewEl = $("#logView");
  if (!logViewEl) return;
  const mark = { err: "✖", warn: "▲", info: "·" };
  logViewEl.textContent = LOGS.length
    ? LOGS.map((e) => logTime(e.t) + " " + (mark[e.lvl] || "·") + " [" + e.tag + "] " + e.msg).join(
        "\n"
      )
    : "(belum ada log)";
  logViewEl.scrollTop = logViewEl.scrollHeight;
}

function normBase(u) {
  let s = String(u || "").trim();
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) {
    let origin = "http://127.0.0.1:8080";
    try {
      if (typeof location !== "undefined" && location.origin && location.origin !== "null") {
        origin = location.origin;
      }
    } catch {}
    s = origin + s;
  } else if (!/^https?:\/\//i.test(s)) {
    s = "https://" + s;
  }
  return s.replace(/\/+$/, "");
}
const endpoint = (base, path) => normBase(base) + path;

/* Pesan error yang manusiawi berdasarkan status HTTP */
function apiError(status, bodyText) {
  let detail = "";
  try {
    const j = JSON.parse(bodyText);
    detail = (j.error && (j.error.message || j.error)) || j.message || j.detail || "";
    if (typeof detail !== "string") detail = JSON.stringify(detail);
  } catch {
    detail = (bodyText || "").slice(0, 300).replace(/\s+/g, " ").trim();
  }
  const map = {
    400: "Permintaan ditolak server (400)",
    401: "API Key salah atau tidak terkirim (401)",
    403: "Akses ditolak (403) — API Key tidak punya izin / model tidak diizinkan",
    404: "Endpoint atau model tidak ditemukan (404) — cek Base URL dan nama model",
    405: "Metode tidak diizinkan (405) — Base URL kemungkinan bukan API OpenAI-compatible",
    408: "Server timeout (408)",
    413: "Permintaan terlalu besar (413)",
    422: "Format permintaan tidak valid (422)",
    429: "Terlalu banyak permintaan / kuota habis (429)",
    500: "Error internal server (500)",
    502: "Bad gateway (502)",
    503: "Layanan tidak tersedia (503)",
    504: "Gateway timeout (504)",
  };
  let msg = map[status] || "Server menolak permintaan (HTTP " + status + ")";
  if (detail) msg += " — " + detail;
  return msg;
}

async function readError(res) {
  let txt = "";
  try {
    txt = await res.text();
  } catch {}
  return apiError(res.status, txt);
}
