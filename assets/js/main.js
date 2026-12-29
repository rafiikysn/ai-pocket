"use strict";

/* ════════════════════════════════════════════════════════════
   INIT
   ════════════════════════════════════════════════════════════ */
refreshModelSelects();
applyCfgToImgOpts();
applyFeatureFlags();
switchTab("chat");
renderChat();
updateSendState();
autoGrow();
renderLogs();
const prov = activeProvider();
log(
  "init",
  "App siap · provider=" +
    prov.name +
    " · base=" +
    (prov.baseUrl || "–") +
    " · chat=" +
    prov.curChat +
    " · gambar=" +
    (cfg.imgEnabled ? "on" : "off") +
    " · sesi=" +
    sessions.length
);

window.addEventListener("error", (e) => {
  log(
    "js",
    "✖ " +
      (e.message || "error") +
      " @ " +
      String(e.filename || "?")
        .split("/")
        .pop() +
      ":" +
      (e.lineno || 0),
    "err"
  );
});
window.addEventListener("unhandledrejection", (e) => {
  const r = e && e.reason;
  log("js", "✖ promise: " + ((r && r.message) || String(r)), "err");
});
