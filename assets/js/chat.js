"use strict";

/* ════════════════════════════════════════════════════════════
   CHAT
   ════════════════════════════════════════════════════════════ */
const msgsBox = $("#msgs");
const chatInput = $("#chatInput");
const btnSend = $("#btnSend");

/* Sesi yang sedang menunggu balasan. Bisa lebih dari satu kalau user pindah sesi
   saat request masih jalan — tiap sesi punya statusnya sendiri. */
const busy = new Set();
function updateSendState() {
  btnSend.disabled = busy.has(curId);
}

/* ════════════════════════════════════════════════════════════
   LAMPIRAN CHAT (gambar + file teks)
   ════════════════════════════════════════════════════════════ */
const MAX_IMG_BYTES = 6 * 1024 * 1024;
const MAX_TEXT_CHARS = 20000;
const TEXT_EXT = [
  "txt",
  "md",
  "markdown",
  "json",
  "csv",
  "log",
  "xml",
  "yaml",
  "yml",
  "js",
  "mjs",
  "ts",
  "tsx",
  "py",
  "html",
  "htm",
  "css",
  "sh",
  "c",
  "h",
  "cpp",
  "java",
  "kt",
  "go",
  "rs",
  "sql",
  "ini",
  "conf",
  "srt",
  "vtt",
  "php",
  "rb",
  "lua",
];

let pending = []; // [{kind:'image',name,url} | {kind:'text',name,text}]

const readAsDataURL = (f) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error || new Error("baca gagal"));
    r.readAsDataURL(f);
  });
const readAsText = (f) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error || new Error("baca gagal"));
    r.readAsText(f);
  });

function isTextFile(f) {
  if (f.type && f.type.startsWith("text/")) return true;
  if (/^application\/(json|xml|javascript|x-sh|x-yaml)$/i.test(f.type || "")) return true;
  const ext = (
    String(f.name || "")
      .split(".")
      .pop() || ""
  ).toLowerCase();
  return TEXT_EXT.includes(ext);
}

/* Kecilkan gambar lewat canvas biar payload & localStorage tidak meledak.
   Di lingkungan tanpa canvas (jsdom dsb) balik ke dataURL asli. */
function compressImage(dataUrl, maxDim) {
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => {
      if (!done) {
        done = true;
        resolve(v);
      }
    };
    const timer = setTimeout(() => fin(dataUrl), 4000);
    try {
      const im = new Image();
      im.onload = () => {
        try {
          const s = Math.min(1, maxDim / Math.max(im.width, im.height));
          const w = Math.max(1, Math.round(im.width * s));
          const h = Math.max(1, Math.round(im.height * s));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d");
          if (!ctx) {
            clearTimeout(timer);
            return fin(dataUrl);
          }
          ctx.drawImage(im, 0, 0, w, h);
          const out = c.toDataURL("image/jpeg", 0.86);
          clearTimeout(timer);
          fin(out && out.length < dataUrl.length ? out : dataUrl);
        } catch {
          clearTimeout(timer);
          fin(dataUrl);
        }
      };
      im.onerror = () => {
        clearTimeout(timer);
        fin(dataUrl);
      };
      im.src = dataUrl;
    } catch {
      clearTimeout(timer);
      fin(dataUrl);
    }
  });
}

async function addFiles(fileList) {
  const files = Array.from(fileList || []);
  for (const f of files) {
    try {
      if ((f.type || "").startsWith("image/")) {
        if (f.size > MAX_IMG_BYTES) {
          toast("Gambar " + f.name + " lebih dari 6 MB, dilewati.");
          continue;
        }
        let url = await readAsDataURL(f);
        if (url.length > 350000) url = await compressImage(url, 1280);
        pending.push({ kind: "image", name: f.name, url: url });
      } else if (isTextFile(f)) {
        const txt = await readAsText(f);
        pending.push({ kind: "text", name: f.name, text: txt.slice(0, MAX_TEXT_CHARS) });
      } else {
        toast("Format file " + (f.name || "?") + " belum didukung — hanya gambar dan file teks.");
        continue;
      }
    } catch {
      toast("Gagal membaca " + (f.name || "file"));
    }
  }
  renderAttbar();
}

function renderAttbar() {
  const bar = $("#attbar");
  bar.innerHTML = "";
  bar.classList.toggle("on", pending.length > 0);
  pending.forEach((a, i) => {
    const box = el("div", "att");
    if (a.kind === "image") {
      const im = el("img");
      im.src = a.url;
      im.alt = a.name;
      box.appendChild(im);
    } else {
      box.appendChild(el("span", "fname", a.name));
    }
    const x = el("button", "x", "×");
    x.setAttribute("aria-label", "Hapus lampiran " + a.name);
    x.addEventListener("click", () => {
      pending.splice(i, 1);
      renderAttbar();
    });
    box.appendChild(x);
    bar.appendChild(box);
  });
}

$("#btnAttach").addEventListener("click", () => $("#fileChat").click());
$("#fileChat").addEventListener("change", async (e) => {
  await addFiles(e.target.files);
  e.target.value = "";
});

/* Ubah pesan riwayat → bentuk yang dikirim ke API */
function outgoingContent(m) {
  let text = m.content || "";
  const atts = m.atts || [];
  const files = atts.filter((a) => a.kind === "text");
  const imgs = atts.filter((a) => a.kind === "image");

  if (files.length) {
    files.forEach((a) => {
      text +=
        (text.trim() ? "\n\n" : "") + "[File: " + a.name + "]\n```\n" + (a.text || "") + "\n```";
    });
  }
  if (!imgs.length) return text;

  const parts = [{ type: "text", text: text.trim() || "(lihat gambar)" }];
  imgs.forEach((a) => parts.push({ type: "image_url", image_url: { url: a.url } }));
  return parts;
}

function addMessageEl(role, content, opts) {
  opts = opts || {};
  const row = el("div", "row " + (role === "user" ? "u" : "a"));
  const bubble = el("div", "bubble");

  if (opts.loading) {
    const d = el("div", "dots");
    d.innerHTML = "<span></span><span></span><span></span>";
    bubble.appendChild(d);
  } else if (role === "assistant") {
    bubble.innerHTML = renderMD(content);
    const cp = el("button", "copybtn", "Copy");
    cp.addEventListener("click", async () => {
      const raw = content;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(raw);
        } else {
          const ta = el("textarea");
          ta.value = raw;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        cp.textContent = "Tersalin ✓";
        setTimeout(() => {
          cp.textContent = "Copy";
        }, 1500);
      } catch {
        toast("Gagal menyalin ke clipboard.");
      }
    });
    bubble.appendChild(cp);
  } else {
    if (content) bubble.textContent = content;
    (opts.atts || []).forEach((a) => {
      if (a.kind === "image") {
        const im = el("img", "uimg");
        im.src = a.url;
        im.alt = a.name || "gambar";
        bubble.appendChild(im);
      } else {
        bubble.appendChild(el("div", "filechip", "File: " + a.name));
      }
    });
  }

  row.appendChild(bubble);
  msgsBox.appendChild(row);
  msgsBox.scrollTop = msgsBox.scrollHeight;
  return row;
}

function renderChat() {
  msgsBox.innerHTML = "";
  if (!chat.length) {
    const row = el("div", "row a");
    const b = el("div", "bubble");
    b.innerHTML = renderMD(
      isDemoProvider(activeProvider())
        ? "Halo! **Mode Uji Coba** aktif — langsung ketik pesan untuk mencoba. Untuk hasil lebih baik, tambahkan **API Key** sendiri lewat ikon ⚙ di kanan atas."
        : "Halo! Atur **Base URL** dan **API Key** lewat ikon ⚙ di kanan atas, lalu mulai ngobrol."
    );
    row.appendChild(b);
    msgsBox.appendChild(row);
  } else {
    chat.forEach((m) => addMessageEl(m.role, m.content, { atts: m.atts }));
  }
  // kalau sesi ini masih menunggu balasan, tampilkan bubble loading lagi
  // (misal user pindah sesi lalu balik lagi)
  if (busy.has(curId)) {
    const row = el("div", "row a");
    const b = el("div", "bubble");
    const d = el("div", "dots");
    d.innerHTML = "<span></span><span></span><span></span>";
    b.appendChild(d);
    row.appendChild(b);
    msgsBox.appendChild(row);
  }
  msgsBox.scrollTop = msgsBox.scrollHeight;
  updateTopTitle();
}

function autoGrow() {
  chatInput.style.height = "auto";
  const sh = chatInput.scrollHeight;
  chatInput.style.height = Math.min(sh, 110) + "px";
  // scrollbar internal hanya saat konten melebihi max-height (110px)
  chatInput.style.overflowY = sh > 110 ? "auto" : "hidden";
}
chatInput.addEventListener("input", autoGrow);
