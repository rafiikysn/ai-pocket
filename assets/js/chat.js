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
  btnSend.disabled = busy.has(curId) || (!chatInput.value.trim() && !pending.length);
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

/* ════════════════════════════════════════════════════════════
   LIGHTBOX GAMBAR
   ════════════════════════════════════════════════════════════ */
let lightboxEl = null;

function ensureLightbox() {
  if (lightboxEl) return lightboxEl;
  const box = el("div", "lightbox");
  box.id = "imgLightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Lihat gambar");
  const close = el("button", "lbclose", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Tutup gambar");
  close.addEventListener("click", closeImageLightbox);
  const img = el("img", "lbimg");
  img.alt = "";
  box.appendChild(close);
  box.appendChild(img);
  box.addEventListener("click", (e) => {
    if (e.target === box || e.target === img) closeImageLightbox();
  });
  document.body.appendChild(box);
  lightboxEl = box;
  return box;
}

function openImageLightbox(src, alt) {
  if (!src) return;
  const box = ensureLightbox();
  const img = box.querySelector(".lbimg");
  img.src = src;
  img.alt = alt || "Gambar";
  box.classList.add("on");
  document.body.classList.add("lb-open");
  const close = box.querySelector(".lbclose");
  if (close && typeof close.focus === "function") close.focus();
}

function closeImageLightbox() {
  if (!lightboxEl) return;
  lightboxEl.classList.remove("on");
  document.body.classList.remove("lb-open");
  const img = lightboxEl.querySelector(".lbimg");
  if (img) img.removeAttribute("src");
}

function bindImageZoom(im, src, alt) {
  im.title = "Klik untuk perbesar";
  im.tabIndex = 0;
  im.setAttribute("role", "button");
  im.setAttribute("aria-label", "Perbesar gambar " + (alt || ""));
  const open = () => openImageLightbox(src, alt);
  im.addEventListener("click", open);
  im.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && lightboxEl && lightboxEl.classList.contains("on")) {
    e.preventDefault();
    closeImageLightbox();
  }
});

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
      bindImageZoom(im, a.url, a.name);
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
  } else {
    if (content) bubble.textContent = content;
    (opts.atts || []).forEach((a) => {
      if (a.kind === "image") {
        const im = el("img", "uimg");
        im.src = a.url;
        im.alt = a.name || "gambar";
        bindImageZoom(im, a.url, a.name || "gambar");
        bubble.appendChild(im);
      } else {
        bubble.appendChild(el("div", "filechip", "File: " + a.name));
      }
    });
  }

  row.appendChild(bubble);
  if (role === "assistant" && !opts.loading) {
    const acts = el("div", "msg-actions");
    const copyIcon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg>';
    const checkIcon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
    const cp = el("button", "copybtn");
    cp.type = "button";
    cp.title = "Salin";
    cp.setAttribute("aria-label", "Salin");
    cp.innerHTML = copyIcon;
    let cpTimer = null;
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
        cp.classList.add("copied");
        cp.innerHTML = checkIcon;
        cp.title = "Tersalin";
        cp.setAttribute("aria-label", "Tersalin");
        clearTimeout(cpTimer);
        cpTimer = setTimeout(() => {
          cp.classList.remove("copied");
          cp.innerHTML = copyIcon;
          cp.title = "Salin";
          cp.setAttribute("aria-label", "Salin");
        }, 1500);
      } catch {
        toast("Gagal menyalin ke clipboard.");
      }
    });
    acts.appendChild(cp);
    if (opts.canRetry) {
      const rt = el("button", "retrybtn");
      rt.type = "button";
      rt.title = "Ulangi";
      rt.setAttribute("aria-label", "Ulangi");
      rt.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';
      rt.addEventListener("click", () => {
        if (typeof retryLastAssistant === "function") retryLastAssistant();
      });
      acts.appendChild(rt);
    }
    row.appendChild(acts);
  }
  msgsBox.appendChild(row);
  msgsBox.scrollTop = msgsBox.scrollHeight;
  return row;
}

let chatGreetFor = null;
const CHAT_SUGGESTIONS = [
  { label: "Jelasin konsep susah", prompt: "Tolong jelaskan dengan bahasa sederhana: " },
  { label: "Bantu cari bug di kode", prompt: "Bantu cari bug di kode ini: " },
  { label: "Debatin ide di Rapat", prompt: "Aku mau debatin ide ini di Rapat: " },
];

function renderChatEmpty() {
  if (chatGreetFor !== curId) {
    chatGreetFor = curId;
    pickGreeting("chat");
  }
  const wrap = el("div", "empty-chat");

  const greet = el("h1", "greet");
  greet.id = "greetChat";
  renderGreetingInto(greet, currentGreeting("chat"));

  const hint = el("div", "chat-hint sr-only");
  const demo = isDemoProvider(activeProvider());
  hint.innerHTML = demo
    ? "<b>Mode Uji Coba</b> aktif — langsung ketik pesan untuk mencoba. Untuk hasil terbaik, tambahkan API key sendiri lewat Pengaturan."
    : "Ketik pesan di bawah untuk mulai. Percakapan tersimpan di browser HP ini.";

  const chips = el("div", "quick-chips");
  CHAT_SUGGESTIONS.forEach((s) => {
    const b = el("button", "quick-chip");
    b.type = "button";
    b.innerHTML = "<span>" + esc(s.label) + "</span>";
    b.addEventListener("click", () => {
      chatInput.value = s.prompt;
      autoGrow();
      updateSendState();
      chatInput.focus();
    });
    chips.appendChild(b);
  });

  wrap.appendChild(greet);
  wrap.appendChild(hint);
  wrap.appendChild(chips);
  msgsBox.appendChild(wrap);
}

function renderChat(opts) {
  opts = opts || {};
  msgsBox.innerHTML = "";
  if (opts.forceGreeting) chatGreetFor = null;
  if (!chat.length) {
    renderChatEmpty();
  } else {
    chat.forEach((m, i) =>
      addMessageEl(m.role, m.content, {
        atts: m.atts,
        canRetry: m.role === "assistant" && i === chat.length - 1,
      })
    );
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
  updateSendState();
}

function autoGrow() {
  chatInput.style.height = "auto";
  const sh = chatInput.scrollHeight;
  chatInput.style.height = Math.min(sh, 110) + "px";
  // scrollbar internal hanya saat konten melebihi max-height (110px)
  chatInput.style.overflowY = sh > 110 ? "auto" : "hidden";
}
chatInput.addEventListener("input", () => {
  autoGrow();
  updateSendState();
});
