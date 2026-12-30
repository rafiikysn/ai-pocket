"use strict";

/* ════════════════════════════════════════════════════════════
   IMAGE GEN
   ════════════════════════════════════════════════════════════ */
let lastImg = null;
let generating = false;
let refImg = null; // {name, dataUrl} gambar referensi untuk edit
let imgGreetPicked = false;

function renderImgGreeting(force) {
  if (imgGreetPicked && !force) return;
  imgGreetPicked = true;
  renderGreetingInto($("#imgGreet"), pickGreeting("img"));
}

function setPillBtnLabel(btn, text) {
  const sp = btn && btn.querySelector("span");
  if (sp) sp.textContent = text;
  else if (btn) btn.textContent = text;
}

function syncImgPillLabels() {
  const size = $("#imgSize").value;
  const map = {
    "1024x1024": "1024 × 1024",
    "1024x1792": "Potret · 1024 × 1792",
    "1792x1024": "Lanskap · 1792 × 1024",
  };
  let sizeTxt = map[size] || "Custom";
  if (size === "custom") {
    const w = Math.round(Number($("#imgW").value)),
      h = Math.round(Number($("#imgH").value));
    if (w >= 64 && h >= 64) sizeTxt = w + " × " + h;
  }
  const sl = $("#imgSizeLabel");
  if (sl) sl.textContent = sizeTxt;
  const fmt = $("#imgFormat").value;
  const fl = $("#imgFormatLabel");
  if (fl) fl.textContent = "Format: " + (fmt || "auto");
}

function setGenLoading(on) {
  const b = $("#btnGen");
  b.disabled = on;
  b.innerHTML = on
    ? '<span class="spin"></span> Generating…'
    : refImg
      ? "Edit &amp; Generate"
      : "Generate";
}

function renderRef() {
  const nameEl = $("#refName"),
    prev = $("#refPrev"),
    btn = $("#btnPickImg");
  prev.innerHTML = "";
  if (!refImg) {
    setPillBtnLabel(btn, "Referensi");
    nameEl.textContent = "Belum ada gambar referensi";
    return;
  }
  setPillBtnLabel(btn, "Ganti referensi");
  nameEl.textContent = refImg.name + " · aktif";
  const im = el("img");
  im.src = refImg.dataUrl;
  im.alt = refImg.name;
  prev.appendChild(im);
  const rm = el("button", "btn ghost", "Hapus gambar referensi");
  rm.addEventListener("click", () => {
    refImg = null;
    renderRef();
    setGenLoading(false);
  });
  prev.appendChild(rm);
}

$("#btnPickImg").addEventListener("click", () => $("#fileImg").click());
$("#fileImg").addEventListener("change", async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (!(f.type || "").startsWith("image/")) {
    toast("File harus berupa gambar.");
    return;
  }
  if (f.size > 12 * 1024 * 1024) {
    toast("Gambar lebih dari 12 MB.");
    return;
  }
  try {
    let url = await readAsDataURL(f);
    if (url.length > 700000) url = await compressImage(url, 1536);
    refImg = { name: f.name, dataUrl: url };
    renderRef();
    setGenLoading(false);
  } catch {
    toast("Gagal membaca gambar.");
  }
});

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(",");
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/png";
  const bin = atob(parts[1] || "");
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: mime });
}

/* Hanya terima sumber gambar dari http(s) atau data:image base64.
   Menolak javascript:, data:text/html, file:, dsb — ini mencegah URL jahat dari respons
   server dipakai buat menjalankan script di halaman (mis. lewat tombol Buka). */
function safeImageSrc(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s || s.length > 24 * 1024 * 1024) return "";
  if (/^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return s;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return "";
}

/* Buka URL eksternal tanpa memberi akses ke tab pemanggil (anti reverse-tabnabbing). */
function openExternal(url) {
  const u = String(url || "");
  if (!/^https?:\/\//i.test(u) && !/^blob:/i.test(u)) return null;
  try {
    const win = window.open(u, "_blank", "noopener,noreferrer");
    if (win) {
      try {
        win.opener = null;
      } catch {}
    }
    return win;
  } catch {
    return null;
  }
}

/* data: → blob: (Chrome memblokir navigasi top-level ke data:) */
function blobUrlFromData(dataUrl) {
  try {
    return URL.createObjectURL(dataUrlToBlob(dataUrl));
  } catch {
    return "";
  }
}

/* URL relatif dari server lokal (mis. "/out/img.png") di-resolve ke Base URL dulu,
   baru divalidasi. Skema aneh (javascript:, data:, file:) dibiarkan lewat supaya
   ditolak oleh safeImageSrc. */
function normalizeImageUrl(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/\//.test(s)) return "https:" + s;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    try {
      return new URL(s, String(activeProvider().baseUrl || "").replace(/\/*$/, "/")).href;
    } catch {
      return "";
    }
  }
  return s;
}

/* Satu panggilan endpoint gambar. Error-nya diberi .status supaya bisa diputuskan fallback. */
async function postImage(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const err = new Error(await readError(res));
    err.status = res.status;
    throw err;
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(
      "Respons bukan JSON valid — Base URL kemungkinan salah atau server bukan OpenAI-compatible."
    );
  }

  const item = data && data.data && data.data[0];
  if (!item) {
    const em = data && data.error && (data.error.message || data.error);
    throw new Error(em || "Server tidak mengembalikan data gambar.");
  }
  const imgUrl = item.url || "";
  let b64 = item.b64_json || "";
  if (!imgUrl && !b64) throw new Error("Respons tidak berisi url maupun b64_json.");
  if (b64 && !/^data:/.test(b64)) b64 = "data:image/png;base64," + b64;
  const safeUrl = imgUrl ? safeImageSrc(normalizeImageUrl(imgUrl)) : "";
  const safeB64 = b64 ? safeImageSrc(b64) : "";
  if (!safeUrl && !safeB64) {
    throw new Error(
      "Server mengirim url/b64_json gambar yang tidak valid (harus http/https atau data:image base64)."
    );
  }
  return { url: safeUrl, b64: safeB64 };
}

/* ── Pilihan ukuran & format gambar (disimpan di cfg) ── */
const IMG_PRESETS = ["1024x1024", "1024x1792", "1792x1024"];
const IMG_MIME = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };
const IMG_EXT = { png: "png", jpeg: "jpg", webp: "webp" };

function imgSizeValue() {
  const sel = $("#imgSize").value;
  if (sel !== "custom") return sel;
  const w = Math.round(Number($("#imgW").value)),
    h = Math.round(Number($("#imgH").value));
  if (!(w >= 64 && w <= 4096 && h >= 64 && h <= 4096)) return "";
  return w + "x" + h;
}

function syncImgSizeUI() {
  const custom = $("#imgSize").value === "custom";
  $("#customSizeRow").style.display = custom ? "" : "none";
  syncImgPillLabels();
}

function applyCfgToImgOpts() {
  const s = String(cfg.imgSize || "1024x1024");
  if (IMG_PRESETS.includes(s)) {
    $("#imgSize").value = s;
  } else {
    const m = s.match(/^(\d{2,5})x(\d{2,5})$/);
    if (m) {
      $("#imgSize").value = "custom";
      $("#imgW").value = m[1];
      $("#imgH").value = m[2];
    } else $("#imgSize").value = IMG_PRESETS[0];
  }
  const f = IMG_MIME[cfg.imgFormat] ? cfg.imgFormat : "";
  if (cfg.imgFormat !== f) cfg.imgFormat = f; // buang nilai lama yang tak didukung
  $("#imgFormat").value = f;
  syncImgSizeUI();
  syncImgPillLabels();
  $("#btnGen").textContent = refImg ? "Edit & Generate" : "Generate";
}

$("#imgSize").addEventListener("change", () => {
  syncImgSizeUI();
  syncImgPillLabels();
  if ($("#imgSize").value === "custom" && (!$("#imgW").value || !$("#imgH").value)) {
    const m = String(cfg.imgSize || "").match(/^(\d{2,5})x(\d{2,5})$/);
    if (m) {
      $("#imgW").value = m[1];
      $("#imgH").value = m[2];
    } else {
      $("#imgW").value = 1024;
      $("#imgH").value = 1024;
    }
    log("img", "Pindah ke ukuran custom " + $("#imgW").value + "x" + $("#imgH").value);
  }
  const v = imgSizeValue();
  if (v) {
    cfg.imgSize = v;
    saveCfg();
  }
});
["#imgW", "#imgH"].forEach((sel) =>
  $(sel).addEventListener("input", () => {
    syncImgPillLabels();
    const v = imgSizeValue();
    if (v) {
      cfg.imgSize = v;
      saveCfg();
    }
  })
);
$("#imgFormat").addEventListener("change", () => {
  cfg.imgFormat = $("#imgFormat").value || "";
  syncImgPillLabels();
  saveCfg();
  log("img", "Format gambar: " + (cfg.imgFormat || "otomatis"));
});

async function generateImage() {
  const prov = activeProvider();
  if (generating) return;
  const prompt = $("#imgPrompt").value.trim();
  const size = imgSizeValue();
  const outFmt = IMG_MIME[cfg.imgFormat] ? cfg.imgFormat : ""; // hanya png/jpeg/webp yang dikirim ke API

  if (!prompt) {
    toast("Prompt gambar masih kosong.");
    return;
  }
  if (!size) {
    toast("Ukuran custom tidak valid — isi lebar & tinggi antara 64 dan 4096 px.");
    return;
  }
  if (!prov.baseUrl) {
    toast("Base URL belum diatur. Buka Pengaturan.");
    return;
  }
  if (!prov.apiKey) {
    toast("API Key belum diatur. Buka Pengaturan.");
    return;
  }

  generating = true;
  setGenLoading(true);
  $("#imgOut").innerHTML = '<div class="img-skel" aria-label="Membuat gambar"></div>';

  const genUrl = endpoint(prov.baseUrl, "/images/generations");
  const editUrl = endpoint(prov.baseUrl, "/images/edits");
  const auth = { Authorization: "Bearer " + prov.apiKey };
  const jsonHeaders = {
    "Content-Type": "application/json",
    Authorization: "Bearer " + prov.apiKey,
  };

  try {
    let shot = null,
      usedVia = "generations",
      errs = [];
    const t0 = performance.now();
    const fmtPart = outFmt ? { output_format: outFmt } : {};
    log(
      "img",
      "→ " +
        (refImg ? "edit" : "gen") +
        " · " +
        prov.curImg +
        " · " +
        size +
        (outFmt ? " · " + outFmt : "") +
        (refImg ? " · pakai referensi" : "")
    );

    if (!refImg) {
      shot = await postImage(genUrl, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify(
          Object.assign({ model: prov.curImg, prompt: prompt, n: 1, size: size }, fmtPart)
        ),
      });
    } else {
      // auto: coba generations (field image) dulu, kalau ditolak baru edits multipart
      const plan =
        cfg.imgEditMode === "edit"
          ? ["edit"]
          : cfg.imgEditMode === "gen"
            ? ["gen"]
            : ["gen", "edit"];

      for (const mode of plan) {
        try {
          if (mode === "gen") {
            shot = await postImage(genUrl, {
              method: "POST",
              headers: jsonHeaders,
              body: JSON.stringify(
                Object.assign(
                  { model: prov.curImg, prompt: prompt, n: 1, size: size, image: refImg.dataUrl },
                  fmtPart
                )
              ),
            });
            usedVia = "generations (field image)";
          } else {
            const fd = new FormData();
            fd.append("model", prov.curImg);
            fd.append("prompt", prompt);
            fd.append("size", size);
            fd.append("n", "1");
            if (outFmt) fd.append("output_format", outFmt);
            fd.append("image", dataUrlToBlob(refImg.dataUrl), refImg.name || "image.png");
            shot = await postImage(editUrl, { method: "POST", headers: auth, body: fd });
            usedVia = "edits (multipart)";
          }
          break;
        } catch (e) {
          if (e instanceof TypeError) throw e; // koneksi/CORS — jangan diulang
          errs.push((mode === "gen" ? "/images/generations" : "/images/edits") + " → " + e.message);
          log("img", "✖ " + mode + ": " + e.message, "warn");
          if (![400, 404, 405, 415, 422, 501].includes(e.status)) break;
        }
      }
      if (!shot) throw new Error(errs.join("  ||  ") || "Gagal membuat gambar.");
    }
    log(
      "img",
      "← " +
        (shot.url ? "url" : "b64") +
        " · " +
        Math.round(performance.now() - t0) +
        " ms · " +
        usedVia
    );

    const src = shot.url || shot.b64;
    if (!src) throw new Error("Gambar dari server tidak valid.");
    const out = $("#imgOut");
    out.innerHTML = "";

    const img = el("img");
    img.alt = prompt.slice(0, 120);
    img.src = src;
    img.addEventListener("error", () =>
      toast("Gambar gagal dimuat. Coba tombol Buka atau generate ulang.")
    );
    out.appendChild(img);

    const btns = el("div", "imgbtns");
    const dl = el("button", "btn ghost", "Download");
    dl.addEventListener("click", downloadImage);
    btns.appendChild(dl);

    const open = el("button", "btn ghost", "Buka");
    open.addEventListener("click", () => {
      if (/^data:/i.test(src)) {
        const u = blobUrlFromData(src);
        if (u) {
          openExternal(u);
          setTimeout(() => URL.revokeObjectURL(u), 60000);
          return;
        }
      }
      if (!openExternal(src)) toast("URL gambar tidak bisa dibuka.");
    });
    btns.appendChild(open);

    out.appendChild(btns);

    if (refImg) {
      const note = el(
        "div",
        "hint",
        "Gambar diedit via /images/" +
          usedVia +
          (errs.length ? " — fallback setelah: " + errs.join(" | ") : "")
      );
      out.appendChild(note);
    }

    lastImg = { url: shot.url, b64: shot.b64 };
  } catch (err) {
    let msg = err && err.message ? err.message : String(err);
    if (err instanceof TypeError) {
      msg =
        "Tidak bisa terhubung ke server — cek Base URL, koneksi, atau CORS server. (" +
        (refImg ? genUrl + " / " + editUrl : genUrl) +
        ")";
    }
    if (outFmt && /(output_format|\bformat\b|mime|media type)/i.test(msg)) {
      msg += " Coba pilih format Otomatis.";
    }
    $("#imgOut").innerHTML = "";
    toast("Error: " + msg);
    log("img", "✖ " + msg, "err");
  } finally {
    generating = false;
    setGenLoading(false);
  }
}

function triggerDownload(href, filename) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 1000);
}

/* ── Konversi format gambar saat Download (PNG/JPEG/WebP) ── */
function mimeToExt(type) {
  const t = String(type || "").toLowerCase();
  if (t.includes("jpeg") || t.includes("jpg")) return "jpg";
  if (t.includes("webp")) return "webp";
  if (t.includes("gif")) return "gif";
  if (t.includes("svg")) return "svg";
  return "png";
}

function blobToImageEl(blob) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(u);
      res(im);
    };
    im.onerror = () => {
      URL.revokeObjectURL(u);
      rej(new Error("gagal memuat gambar untuk konversi"));
    };
    im.src = u;
  });
}

function canvasToBlob(canvas, mime, q) {
  return new Promise((res, rej) => {
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("canvas.toBlob gagal"))), mime, q);
  });
}

async function convertImageBlob(blob, fmt) {
  if (!IMG_MIME[fmt]) return blob;
  if (String(blob.type).toLowerCase() === IMG_MIME[fmt]) return blob;
  const c = document.createElement("canvas");
  const first = c.getContext("2d");
  if (!first) throw new Error("canvas tidak tersedia di browser ini");
  const im = await blobToImageEl(blob);
  c.width = im.naturalWidth || im.width;
  c.height = im.naturalHeight || im.height;
  const ctx = c.getContext("2d");
  if (fmt === "jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
  } // JPEG tanpa alpha
  ctx.drawImage(im, 0, 0);
  return await canvasToBlob(c, IMG_MIME[fmt], fmt === "jpeg" ? 0.92 : undefined);
}

async function srcToBlobForDownload() {
  if (lastImg.b64) return dataUrlToBlob(lastImg.b64);
  if (!/^https?:\/\//i.test(lastImg.url || "")) throw new Error("url bukan http(s)");
  const r = await fetch(lastImg.url, { mode: "cors" });
  if (!r.ok) throw new Error("fetch " + r.status);
  return await r.blob();
}

async function downloadImage() {
  if (!lastImg) {
    toast("Belum ada gambar.");
    return;
  }
  let blob;
  try {
    blob = await srcToBlobForDownload();
  } catch {
    if (openExternal(lastImg.url)) {
      toast(
        "Host gambar menolak unduhan langsung. Gambar dibuka di tab baru — tekan lama lalu Simpan gambar."
      );
    } else {
      toast("Gambar tidak bisa diunduh langsung maupun dibuka.");
    }
    return;
  }

  const want = cfg.imgFormat || "";
  let out = blob,
    ext = mimeToExt(blob.type);
  if (IMG_MIME[want]) {
    try {
      out = await convertImageBlob(blob, want);
      ext = IMG_EXT[want] || ext;
    } catch (e) {
      log(
        "img",
        "Konversi ke " +
          want +
          " gagal (" +
          ((e && e.message) || e) +
          ") — pakai format asli ." +
          ext,
        "warn"
      );
    }
  }

  const objUrl = URL.createObjectURL(out);
  triggerDownload(objUrl, "ai-image-" + Date.now() + "." + ext);
  setTimeout(() => URL.revokeObjectURL(objUrl), 15000);
  toast("Gambar disimpan sebagai ." + ext + " — cek folder Download / Galeri.", "ok");
}

$("#btnGen").addEventListener("click", generateImage);
renderImgGreeting();
