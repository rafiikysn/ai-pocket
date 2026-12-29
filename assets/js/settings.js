"use strict";

/* ════════════════════════════════════════════════════════════
   SETTINGS — multi provider (Base URL + API key + model per provider)
   ════════════════════════════════════════════════════════════ */
const sheet = $("#sheet");
let provBackup = null; // snapshot provider saat sheet dibuka, dipakai kalau ditutup tanpa Simpan

function fillSelect(sel, arr, cur) {
  sel.innerHTML = "";
  arr.forEach((m) => {
    const o = el("option", null, m);
    o.value = m;
    sel.appendChild(o);
  });
  sel.value = arr.includes(cur) ? cur : arr[0];
}

function refreshModelSelects() {
  const p = activeProvider();
  fillSelect($("#chatModel"), p.chatModels, p.curChat);
  fillSelect($("#imgModel"), p.imgModels, p.curImg);
  p.curChat = $("#chatModel").value;
  p.curImg = $("#imgModel").value;
}

function updateEndpointPreview() {
  const b = normBase($("#setBase").value);
  $("#epPreview").textContent = b
    ? "→ POST " + b + "/chat/completions\n→ POST " + b + "/images/generations"
    : "Endpoint: —";
  $("#epPreview").style.whiteSpace = "pre-line";
  const hint = $("#proxyHint");
  const directSubgate = /^https?:\/\/subgate\.web\.id/i.test(b) && !/\/proxy(\/|$)/.test(b);
  const demo = isDemoProvider({ baseUrl: b });
  if (hint) {
    hint.style.display = demo || directSubgate ? "" : "none";
    hint.textContent = demo
      ? "Mode Uji Coba: model demo bawaan sudah aktif tanpa API key. Untuk kualitas penuh, ganti Base URL dan API Key dengan milik Anda sendiri."
      : directSubgate
        ? location.protocol === "http:"
          ? "Subgate menolak CORS browser. Pakai proxy: " + location.origin + "/proxy/v1"
          : "Subgate menolak CORS browser. Butuh proxy HTTPS (mis. " +
            location.origin +
            "/proxy/v1)."
        : "";
  }
}

/* ── Pilih / tambah / hapus provider ───────────────────────── */
function renderProviderSelect() {
  const sel = $("#setProv");
  sel.innerHTML = "";
  cfg.providers.forEach((p) => {
    const o = el("option", null, p.name + (p.apiKey ? "" : " · key kosong"));
    o.value = p.id;
    sel.appendChild(o);
  });
  sel.value = cfg.curProvider;
  const del = $("#btnProvDel");
  del.disabled = cfg.providers.length <= 1;
  del.title = del.disabled ? "Minimal satu provider" : "Hapus provider ini";
  $("#provHint").textContent =
    cfg.providers.length +
    " provider tersimpan. Tiap provider punya Base URL, API Key, dan daftar model sendiri.";
}

/* Simpan isi form ke objek provider yang sedang dipilih (in-memory; disk hanya saat Simpan). */
function commitProviderForm() {
  const p = activeProvider();
  p.name = ($("#setProvName").value.trim() || p.name || "Provider").slice(0, 40);
  p.baseUrl = $("#setBase").value.trim();
  p.apiKey = $("#setKey").value.trim();
  renderProviderSelect();
}

function fillProviderForm() {
  const p = activeProvider();
  renderProviderSelect();
  $("#setProvName").value = p.name;
  $("#setBase").value = p.baseUrl;
  $("#setKey").value = p.apiKey;
  $("#setKey").type = "password";
  updateEndpointPreview();
  renderChipList($("#chatModelList"), p.chatModels, "chat");
  renderChipList($("#imgModelList"), p.imgModels, "img");
}

function renderChipList(container, arr, kind) {
  container.innerHTML = "";
  if (!arr.length) {
    container.appendChild(el("div", "empty", "Belum ada model."));
    return;
  }

  arr.forEach((name, i) => {
    const chip = el("div", "chip");
    chip.appendChild(el("span", null, name));
    const del = el("button", null, "×");
    del.setAttribute("aria-label", "Hapus " + name);
    del.addEventListener("click", () => {
      if (arr.length <= 1) {
        toast("Minimal harus ada satu model.");
        return;
      }
      arr.splice(i, 1);
      const p = activeProvider();
      if (kind === "chat" && p.curChat === name) p.curChat = arr[0];
      if (kind === "img" && p.curImg === name) p.curImg = arr[0];
      refreshModelSelects();
      renderChipList(container, arr, kind);
    });
    chip.appendChild(del);
    container.appendChild(chip);
  });
}

/* ── Tema: Auto / Gelap / Terang (langsung berlaku & tersimpan) ── */
function renderThemeSeg() {
  const cur = THEME_VALUES.includes(cfg.theme) ? cfg.theme : "auto";
  document.querySelectorAll("#themeSeg button").forEach((b) => {
    const on = b.dataset.themeChoice === cur;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  const actual = resolveTheme(cur);
  $("#themeHint").textContent =
    cur === "auto"
      ? "Auto mengikuti pengaturan gelap/terang HP — sekarang: " +
        (actual === "light" ? "terang" : "gelap") +
        "."
      : "Tema " + THEME_LABEL[cur] + " dipakai di semua tab (langsung tersimpan).";
}

function setTheme(pref) {
  const next = THEME_VALUES.includes(pref) ? pref : "auto";
  cfg.theme = next;
  saveCfg();
  const actual = applyTheme(next);
  renderThemeSeg();
  log("cfg", "Tema: " + THEME_LABEL[next] + " (aktif: " + actual + ")");
  toast("Tema " + THEME_LABEL[next] + " diterapkan.", "ok");
}

document
  .querySelectorAll("#themeSeg button")
  .forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.themeChoice)));

/* ── Tab di dalam Pengaturan ── */
const SET_TABS = ["umum", "provider", "rapat", "log"];
function setSettingsTab(name) {
  const tab = SET_TABS.includes(name) ? name : "umum";
  document.querySelectorAll("#setTabs button").forEach((b) => {
    const on = b.dataset.settab === tab;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  document
    .querySelectorAll(".tpane")
    .forEach((p) => p.classList.toggle("on", p.dataset.setpane === tab));
}
document
  .querySelectorAll("#setTabs button")
  .forEach((b) => b.addEventListener("click", () => setSettingsTab(b.dataset.settab)));

function renderRapatSettings() {
  const r = cfg.rapat;
  $("#setRapatEnabled").checked = cfg.rapatEnabled;
  $("#rapatFlagHint").textContent = cfg.rapatEnabled
    ? "Tab Rapat aktif di navigasi bawah."
    : "Tab Rapat sedang tersembunyi.";
  $("#setTavily").value = r.tavilyKey || "";
  $("#setTavily").type = "password";
  fillSelect($("#setRapatAgents"), ["2", "3", "4", "5"], String(r.agentCount));
  fillSelect($("#setRapatRounds"), ["1", "2", "3"], String(r.rounds));
}

function openSettings() {
  provBackup = JSON.stringify({ providers: cfg.providers, curProvider: cfg.curProvider });
  renderThemeSeg();
  $("#setSys").value = cfg.system;
  $("#setImgMode").value = cfg.imgEditMode;
  $("#setImgEnabled").checked = cfg.imgEnabled;
  $("#imgSettings").style.display = cfg.imgEnabled ? "" : "none";
  $("#imgFlagHint").textContent = cfg.imgEnabled
    ? "Tab Bikin Gambar aktif di navigasi bawah."
    : "Tab Bikin Gambar sedang tersembunyi.";
  fillProviderForm();
  applyCfgToImgOpts();
  renderRapatSettings();
  renderLogs();
  setSettingsTab("umum");
  sheet.classList.add("on");
}

/* Tutup tanpa Simpan → kembalikan provider ke kondisi saat sheet dibuka. */
function closeSettings(discard) {
  if (discard && provBackup) {
    const b = JSON.parse(provBackup);
    cfg.providers = b.providers;
    cfg.curProvider = b.curProvider;
    refreshModelSelects();
  }
  if (discard) provBackup = null;
  sheet.classList.remove("on");
}

$("#btnSettings").addEventListener("click", openSettings);
document.addEventListener("click", (e) => {
  const c = e.target.closest && e.target.closest("[data-close]");
  if (!c) return;
  const box = c.closest(".sheet, .drawer, .acts");
  if (!box) return;
  if (box === sheet) closeSettings(true);
  else box.classList.remove("on");
});
$("#setBase").addEventListener("input", updateEndpointPreview);

$("#setProv").addEventListener("change", (e) => {
  const next = e.target.value;
  commitProviderForm(); // render ulang <select> di dalamnya, jadi simpan pilihan dulu
  cfg.curProvider = next;
  fillProviderForm();
});

$("#btnProvAdd").addEventListener("click", () => {
  if (cfg.providers.length >= MAX_PROVIDERS) {
    toast("Maksimal " + MAX_PROVIDERS + " provider.");
    return;
  }
  commitProviderForm();
  const used = new Set(cfg.providers.map((p) => p.name));
  let n = cfg.providers.length + 1;
  while (used.has("Provider " + n)) n++;
  const p = newProviderObj({ name: "Provider " + n });
  cfg.providers.push(p);
  cfg.curProvider = p.id;
  fillProviderForm();
  toast("Provider baru ditambahkan — isi Base URL & API Key, lalu Simpan.", "ok");
});

$("#btnProvDel").addEventListener("click", () => {
  if (cfg.providers.length <= 1) {
    toast("Minimal harus ada satu provider.");
    return;
  }
  const p = activeProvider();
  if (!confirm('Hapus provider "' + p.name + '"? API Key dan daftar modelnya ikut hilang.')) return;
  cfg.providers = cfg.providers.filter((x) => x.id !== p.id);
  cfg.curProvider = cfg.providers[0].id;
  fillProviderForm();
  toast("Provider dihapus — tekan Simpan untuk menerapkan.", "ok");
});

/* Toggle Bikin Gambar: langsung berlaku & tersimpan saat digeser
   (tidak menunggu tombol Simpan — biar tidak "kelihatan aktif tapi hilang"). */
function setImgFeature(on, silent) {
  cfg.imgEnabled = on === true;
  saveCfg();
  $("#setImgEnabled").checked = cfg.imgEnabled;
  $("#imgSettings").style.display = cfg.imgEnabled ? "" : "none";
  $("#imgFlagHint").textContent = cfg.imgEnabled
    ? "Tab Bikin Gambar aktif di navigasi bawah."
    : "Tab Bikin Gambar sedang tersembunyi.";
  applyFeatureFlags();
  if (!silent) {
    log("cfg", "Fitur gambar: " + (cfg.imgEnabled ? "aktif" : "mati"));
    toast(
      cfg.imgEnabled
        ? "Bikin Gambar aktif — tutup Pengaturan, tabnya ada di navigasi bawah."
        : "Bikin Gambar dimatikan.",
      "ok"
    );
  }
}
$("#setImgEnabled").addEventListener("change", () => setImgFeature($("#setImgEnabled").checked));

$("#setRapatEnabled").addEventListener("change", () => {
  cfg.rapatEnabled = $("#setRapatEnabled").checked === true;
  saveCfg();
  renderRapatSettings();
  applyFeatureFlags();
  log("cfg", "Fitur rapat: " + (cfg.rapatEnabled ? "aktif" : "mati"));
  toast(cfg.rapatEnabled ? "Tab Rapat aktif." : "Tab Rapat disembunyikan.", "ok");
});

$("#btnTavilyEye").addEventListener("click", () => {
  const inp = $("#setTavily");
  inp.type = inp.type === "password" ? "text" : "password";
});

$("#btnEye").addEventListener("click", () => {
  const inp = $("#setKey");
  inp.type = inp.type === "password" ? "text" : "password";
});

function addModelFrom(inputSel, arr, kind) {
  const inp = $(inputSel);
  const name = inp.value.trim();
  if (!name) {
    toast("Nama model masih kosong.");
    return;
  }
  if (arr.includes(name)) {
    toast("Model itu sudah ada.");
    return;
  }
  arr.push(name);
  inp.value = "";
  refreshModelSelects();
  renderChipList(kind === "chat" ? $("#chatModelList") : $("#imgModelList"), arr, kind);
}
$("#addChatModel").addEventListener("click", () =>
  addModelFrom("#newChatModel", activeProvider().chatModels, "chat")
);
$("#addImgModel").addEventListener("click", () =>
  addModelFrom("#newImgModel", activeProvider().imgModels, "img")
);
["#newChatModel", "#newImgModel"].forEach((sel) =>
  $(sel).addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $(sel === "#newChatModel" ? "#addChatModel" : "#addImgModel").click();
    }
  })
);

$("#chatModel").addEventListener("change", (e) => {
  activeProvider().curChat = e.target.value;
  saveCfg();
});
$("#imgModel").addEventListener("change", (e) => {
  activeProvider().curImg = e.target.value;
  saveCfg();
});

$("#btnSave").addEventListener("click", () => {
  commitProviderForm();
  for (const p of cfg.providers) {
    const base = normBase(p.baseUrl);
    if (base && !/^https?:\/\/[^\s]+$/i.test(base)) {
      cfg.curProvider = p.id;
      fillProviderForm();
      toast('Base URL provider "' + p.name + '" tidak valid. Contoh: https://api.openai.com/v1');
      return;
    }
    p.baseUrl = base; // kosong diperbolehkan; diperingatkan saat dipakai
    if (isDemoProvider({ baseUrl: base }) && /^\/demo\/v1\/?$/i.test(p.baseUrl)) {
      p.baseUrl = DEMO_BASE;
    }
  }
  if (!cfg.providers.some((p) => p.id === cfg.curProvider)) cfg.curProvider = cfg.providers[0].id;

  cfg.system = $("#setSys").value;
  cfg.imgEditMode = $("#setImgMode").value || "auto";
  cfg.imgEnabled = $("#setImgEnabled").checked === true;
  cfg.rapat.agentCount = Number($("#setRapatAgents").value) || 3;
  cfg.rapat.rounds = Number($("#setRapatRounds").value) || 2;
  cfg.rapat.tavilyKey = $("#setTavily").value.trim();
  saveCfg();
  refreshModelSelects();
  applyFeatureFlags();
  if (typeof refreshRapatSetup === "function") refreshRapatSetup();
  if (typeof renderDemoNotices === "function") renderDemoNotices();
  provBackup = null;
  sheet.classList.remove("on");
  const p = activeProvider();
  log(
    "cfg",
    "Tersimpan · provider=" +
      p.name +
      " (" +
      cfg.providers.length +
      ") · base=" +
      (p.baseUrl || "–") +
      " · key " +
      (p.apiKey ? "✓" : "–") +
      " · model=" +
      p.curChat +
      " · gambar " +
      (cfg.imgEnabled ? "on" : "off")
  );
  toast("Pengaturan tersimpan.", "ok");
});

/* ── Log debug: salin / hapus ── */
$("#btnLogCopy").addEventListener("click", async () => {
  const txt = LOGS.length
    ? LOGS.map(
        (e) => new Date(e.t).toISOString() + " [" + e.lvl + "] " + e.tag + ": " + e.msg
      ).join("\n")
    : "(log kosong)";
  try {
    if (navigator.clipboard && navigator.clipboard.writeText)
      await navigator.clipboard.writeText(txt);
    else {
      const ta = el("textarea");
      ta.value = txt;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast("Log disalin ke clipboard.", "ok");
  } catch {
    toast("Gagal menyalin log.");
  }
});
$("#btnLogClear").addEventListener("click", () => {
  LOGS = [];
  saveJSON(LOG_KEY, LOGS);
  renderLogs();
  toast("Log dihapus.", "ok");
});
