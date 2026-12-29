"use strict";

/* ════════════════════════════════════════════════════════════
   SESI: DRAWER SAMPING / CHAT BARU / GANTI NAMA / HAPUS
   ════════════════════════════════════════════════════════════ */
const drawer = $("#drawer"),
  sessMenu = $("#sessMenu");
let menuSessId = null;

function openDrawer() {
  renderDrawer();
  drawer.classList.add("on");
}
function closeDrawer() {
  drawer.classList.remove("on");
}

function sessionGroup(ts) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = ts || 0;
  if (t >= today) return "Hari ini";
  if (t >= today - 86400000) return "Kemarin";
  if (t >= today - 7 * 86400000) return "7 hari terakhir";
  return "Lebih lama";
}

function sessionLabel(s) {
  return s.title && s.title !== "Sesi baru" ? s.title : "Chat Baru";
}

function renderDrawer() {
  const list = $("#dlist");
  list.innerHTML = "";
  const arr = sessions.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  let group = "";

  arr.forEach((s) => {
    const g = sessionGroup(s.updatedAt);
    if (g !== group) {
      group = g;
      list.appendChild(el("div", "dgroup", g));
    }

    const row = el("div", "ditem" + (s.id === curId ? " on" : ""));
    const txt = el("div", "dtxt");
    txt.appendChild(el("div", "dtitle", sessionLabel(s)));
    if (busy.has(s.id)) txt.appendChild(el("div", "dmeta", "menunggu balasan…"));
    row.appendChild(txt);

    const more = el("button", "dmore", "⋯");
    more.setAttribute("aria-label", "Opsi sesi " + sessionLabel(s));
    more.addEventListener("click", (e) => {
      e.stopPropagation();
      openSessMenu(s.id);
    });
    row.appendChild(more);

    row.addEventListener("click", () => {
      switchSession(s.id);
      closeDrawer();
    });
    list.appendChild(row);
  });

  if (!arr.length) list.appendChild(el("div", "empty", "Belum ada sesi."));
}

function openSessMenu(id) {
  const s = sessions.find((x) => x.id === id);
  if (!s) return;
  menuSessId = id;
  $("#sessMenuTitle").textContent = sessionLabel(s);
  sessMenu.classList.add("on");
}
function closeSessMenu() {
  sessMenu.classList.remove("on");
  menuSessId = null;
}

function renameSession(id, name) {
  const s = sessions.find((x) => x.id === id);
  if (!s) return;
  const clean = String(name || "")
    .trim()
    .slice(0, 60);
  const fallback = deriveTitle(s.messages);
  s.title = clean || (fallback !== "Sesi baru" ? fallback : "Sesi baru");
  saveStore(null);
  renderDrawer();
  if (id === curId) updateTopTitle();
  toast("Nama sesi diperbarui.", "ok");
}

function switchSession(id) {
  if (!sessions.some((s) => s.id === id)) return;
  curId = id;
  curId = pruneEmpty(curId); // sesi kosong yang ditinggalkan ikut dibuang
  syncChat();
  saveStore(null);
  renderChat();
  updateSendState();
}

function newChatSession() {
  const cur = curSession();
  if (!cur.messages.length && !busy.has(cur.id)) {
    toast("Sesi yang sekarang sudah kosong.", "ok");
    return;
  }
  if (sessions.length >= MAX_SESSIONS) {
    toast("Maksimal " + MAX_SESSIONS + " sesi — hapus sesi lama dulu.");
    return;
  }
  const s = newSessionObj();
  sessions.push(s);
  curId = pruneEmpty(s.id);
  syncChat();
  saveStore(null);
  renderChat();
  updateSendState();
  closeDrawer();
}

function deleteSession(id) {
  const s = sessions.find((x) => x.id === id);
  if (!s) return;
  if (!confirm('Hapus sesi "' + sessionLabel(s) + '"? Semua pesan di dalamnya ikut hilang.'))
    return;

  sessions = sessions.filter((x) => x.id !== id);
  if (busy.has(id)) busy.delete(id);

  if (id === curId || !sessions.some((x) => x.id === curId)) {
    const next = sessions.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    if (next) curId = next.id;
  }
  if (!sessions.length) {
    const n = newSessionObj();
    sessions = [n];
    curId = n.id;
  }
  curId = pruneEmpty(curId);
  syncChat();
  saveStore(null);
  renderChat();
  updateSendState();
  renderDrawer();
  toast("Sesi dihapus.", "ok");
}

$("#btnDrawer").addEventListener("click", openDrawer);
$("#btnNewSession").addEventListener("click", newChatSession);
$("#actRename").addEventListener("click", () => {
  const id = menuSessId;
  const s = sessions.find((x) => x.id === id);
  if (!s) {
    closeSessMenu();
    return;
  }
  closeSessMenu();
  const v = prompt("Nama sesi:", sessionLabel(s));
  if (v !== null) renameSession(id, v);
});
$("#actDelete").addEventListener("click", () => {
  const id = menuSessId;
  closeSessMenu();
  if (id) deleteSession(id);
});

$("#btnClear").addEventListener("click", () => {
  if (busy.has(curId)) {
    toast("Tunggu balasan selesai dulu sebelum mengosongkan sesi.");
    return;
  }
  if (!chat.length) {
    toast("Riwayat sesi ini sudah kosong.");
    return;
  }
  if (!confirm("Kosongkan semua pesan di sesi ini?")) return;
  const s = curSession();
  s.messages = [];
  s.title = "Sesi baru";
  syncChat();
  saveStore(s);
  renderChat();
  updateSendState();
  toast("Sesi dikosongkan.", "ok");
});
