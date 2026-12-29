"use strict";

/* ════════════════════════════════════════════════════════════
   SETTINGS
   ════════════════════════════════════════════════════════════ */
const sheet = $("#sheet");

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
  fillSelect($("#chatModel"), cfg.chatModels, cfg.curChat);
  fillSelect($("#imgModel"), cfg.imgModels, cfg.curImg);
  cfg.curChat = $("#chatModel").value;
  cfg.curImg = $("#imgModel").value;
}

function updateEndpointPreview() {
  const b = normBase($("#setBase").value);
  $("#epPreview").textContent = b
    ? "→ POST " + b + "/chat/completions\n→ POST " + b + "/images/generations"
    : "Endpoint: —";
  $("#epPreview").style.whiteSpace = "pre-line";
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
      if (kind === "chat" && cfg.curChat === name) cfg.curChat = arr[0];
      if (kind === "img" && cfg.curImg === name) cfg.curImg = arr[0];
      saveCfg();
      refreshModelSelects();
      renderChipList(container, arr, kind);
    });
    chip.appendChild(del);
    container.appendChild(chip);
  });
}

function openSettings() {
  $("#setBase").value = cfg.baseUrl;
  $("#setKey").value = cfg.apiKey;
  $("#setSys").value = cfg.system;
  $("#setImgMode").value = cfg.imgEditMode;
  $("#setImgEnabled").checked = cfg.imgEnabled;
  $("#imgSettings").style.display = cfg.imgEnabled ? "" : "none";
  $("#imgFlagHint").textContent = cfg.imgEnabled
    ? "Tab Bikin Gambar aktif di navigasi bawah."
    : "Tab Bikin Gambar sedang tersembunyi.";
  $("#setKey").type = "password";
  updateEndpointPreview();
  renderChipList($("#chatModelList"), cfg.chatModels, "chat");
  renderChipList($("#imgModelList"), cfg.imgModels, "img");
  applyCfgToImgOpts();
  renderLogs();
  sheet.classList.add("on");
}
function closeSettings() {
  sheet.classList.remove("on");
}

$("#btnSettings").addEventListener("click", openSettings);
document.addEventListener("click", (e) => {
  const c = e.target.closest && e.target.closest("[data-close]");
  if (!c) return;
  const box = c.closest(".sheet, .drawer, .acts");
  if (box) box.classList.remove("on");
});
$("#setBase").addEventListener("input", updateEndpointPreview);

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
  saveCfg();
  refreshModelSelects();
  renderChipList(kind === "chat" ? $("#chatModelList") : $("#imgModelList"), arr, kind);
}
$("#addChatModel").addEventListener("click", () =>
  addModelFrom("#newChatModel", cfg.chatModels, "chat")
);
$("#addImgModel").addEventListener("click", () =>
  addModelFrom("#newImgModel", cfg.imgModels, "img")
);
$("#newChatModel").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#addChatModel").click();
  }
});
$("#newImgModel").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#addImgModel").click();
  }
});

$("#chatModel").addEventListener("change", (e) => {
  cfg.curChat = e.target.value;
  saveCfg();
});
$("#imgModel").addEventListener("change", (e) => {
  cfg.curImg = e.target.value;
  saveCfg();
});

$("#btnSave").addEventListener("click", () => {
  const raw = $("#setBase").value.trim();
  const base = normBase(raw);
  if (base && !/^https?:\/\/[^\s]+$/i.test(base)) {
    toast("Base URL tidak valid. Contoh: https://api.openai.com/v1");
    return;
  }
  cfg.baseUrl = base || DEFAULTS.baseUrl;
  cfg.apiKey = $("#setKey").value.trim();
  cfg.system = $("#setSys").value;
  cfg.imgEditMode = $("#setImgMode").value || "auto";
  cfg.imgEnabled = $("#setImgEnabled").checked === true;
  saveCfg();
  applyFeatureFlags();
  closeSettings();
  log(
    "cfg",
    "Tersimpan · base=" +
      cfg.baseUrl +
      " · key " +
      (cfg.apiKey ? "✓" : "–") +
      " · model=" +
      cfg.curChat +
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
