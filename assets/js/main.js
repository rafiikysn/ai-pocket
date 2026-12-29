"use strict";

function renderDemoNotices() {
  const chatNote = $("#demoNoteChat");
  if (chatNote) chatNote.hidden = !isDemoProvider(activeProvider());
  const imgNote = $("#demoNoteImg");
  if (imgNote) imgNote.hidden = !isDemoProvider(activeProvider());

  const rapatNote = $("#demoNoteRapat");
  if (!rapatNote) return;
  let demo = false;
  if (typeof rapatFindProvider === "function" && typeof rapatAgentCfg === "function") {
    const count = Math.min(5, Math.max(2, Number(cfg.rapat.agentCount) || 3));
    for (let i = 0; i < count; i++) {
      const a = rapatAgentCfg(i);
      if (isDemoProvider(rapatFindProvider(a.providerId))) demo = true;
    }
    if (isDemoProvider(rapatFindProvider(cfg.rapat.judgeProviderId))) demo = true;
  } else {
    demo = cfg.providers.some(isDemoProvider);
  }
  rapatNote.hidden = !demo;
}

/* ════════════════════════════════════════════════════════════
   INIT
   ════════════════════════════════════════════════════════════ */
renderDemoNotices();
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
