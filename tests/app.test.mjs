import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

let app;
let requests;

function mockFetch(url, init) {
  const u = String(url);
  const body = init && init.body ? String(init.body) : "";
  requests.push({ url: u, body, auth: (init.headers || {}).Authorization || "" });
  if (u.includes("/chat/completions")) {
    return Promise.resolve({
      ok: true,
      json: async () => ({
        choices: [{ message: { role: "assistant", content: "Jawaban **tebal** dari mock." } }],
      }),
    });
  }
  if (u.includes("/images/generations")) {
    return Promise.resolve({
      ok: true,
      json: async () => ({ data: [{ url: "https://cdn.test/hasil.png" }] }),
    });
  }
  return Promise.resolve({ ok: false, status: 404, text: async () => "not found" });
}

before(async () => {
  requests = [];
  app = bootApp({
    fetch: mockFetch,
    beforeParse(w) {
      w.confirm = () => true;
      w.prompt = () => "Nama baru";
    },
  });
  await app.sleep(30);
});

after(() => app.w.close());

test("boot: app siap, sesi awal ada, tab chat aktif, tanpa error JS", () => {
  const { w, d, errs } = app;
  assert.equal(errs.length, 0, errs.join("\n"));
  assert.equal(w.eval("sessions.length"), 1);
  assert.ok(d.querySelector("#viewChat").classList.contains("on"));
  assert.equal(d.querySelector("#topTitle").textContent, "Chat Baru");
  assert.match(d.querySelector("#logView").textContent, /init/);
});

test("pengaturan: simpan Base URL + API key ke localStorage & validasi URL", async () => {
  const { $, click, setVal, setChecked, sleep, w } = app;
  click("#btnSettings");
  assert.ok($("#sheet").classList.contains("on"));
  setVal("#setBase", "bukan url");
  click("#btnSave");
  assert.match(app.toastTxt(), /Base URL provider .* tidak valid/);

  setVal("#setBase", "http://127.0.0.1:8765/v1/");
  setVal("#setKey", "sk-test-123");
  click("#btnSave");
  await sleep(20);
  assert.equal($("#sheet").classList.contains("on"), false);
  assert.equal(app.toastTxt(), "Pengaturan tersimpan.");
  assert.equal(w.eval("activeProvider().baseUrl"), "http://127.0.0.1:8765/v1");
  assert.equal(w.eval("activeProvider().apiKey"), "sk-test-123");
  const stored = JSON.parse(w.localStorage.getItem("aipocket.config.v1"));
  assert.equal(stored.providers[0].apiKey, "sk-test-123");
  assert.equal("apiKey" in stored, false);
  assert.equal("imgEnabled" in stored, false);
  assert.equal($("#viewImg") !== null, true);
});

test("chat: kirim pesan → panggil /chat/completions dengan Bearer key, render markdown", async () => {
  const { $, click, setVal, sleep, w, d } = app;
  requests.length = 0;
  setVal("#chatInput", "halo **dunia**");
  click("#btnSend");
  await sleep(60);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "http://127.0.0.1:8765/v1/chat/completions");
  assert.equal(requests[0].auth, "Bearer sk-test-123");
  const payload = JSON.parse(requests[0].body);
  assert.equal(payload.model, w.eval("activeProvider().curChat"));
  assert.equal(payload.messages.at(-1).role, "user");
  assert.equal(w.eval("curSession().messages.length"), 2);
  const bubbles = d.querySelectorAll("#msgs .row");
  assert.equal(bubbles.length, 2);
  assert.ok(d.querySelector("#msgs .row.a .bubble strong"));
  assert.match(d.querySelector("#msgs .row.a .bubble").textContent, /tebal/);
  const actions = d.querySelectorAll("#msgs .row.a .msg-actions");
  assert.equal(actions.length, 1);
  assert.equal(actions[0].querySelectorAll(".copybtn").length, 1);
  assert.equal(actions[0].querySelectorAll(".retrybtn").length, 1);
  assert.equal(d.querySelectorAll("#msgs .row.a .bubble .copybtn").length, 0);
  assert.ok(actions[0].querySelector(".copybtn svg"));
  assert.ok(actions[0].querySelector(".retrybtn svg"));
});

test("sesi: baru, ganti nama, pindah, hapus", async () => {
  const { $, click, setVal, sleep, w, d } = app;
  click("#btnDrawer");
  click("#btnNewChat");
  await sleep(20);
  assert.equal(w.eval("sessions.length"), 2);

  setVal("#chatInput", "pesan sesi kedua");
  click("#btnSend");
  await sleep(60);
  assert.equal(w.eval("curSession().title"), "pesan sesi kedua");
  assert.equal(d.querySelectorAll("#msgs .row").length, 2);

  // ganti nama sesi aktif
  click("#btnDrawer");
  const active = d.querySelector("#dlist .ditem.on .dmore");
  active.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  click("#actRename");
  await sleep(10);
  assert.equal(w.eval("curSession().title"), "Nama baru");

  // pindah ke sesi lama
  click("#btnDrawer");
  const other = [...d.querySelectorAll("#dlist .ditem")].find(
    (x) => x.querySelector(".dtitle").textContent !== "Nama baru"
  );
  other.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  await sleep(20);
  assert.equal(d.querySelectorAll("#msgs .row").length, 2);
  assert.equal($("#drawer").classList.contains("on"), false);

  // hapus sesi "Nama baru"
  click("#btnDrawer");
  const victim = [...d.querySelectorAll("#dlist .ditem")].find(
    (x) => x.querySelector(".dtitle").textContent === "Nama baru"
  );
  victim.querySelector(".dmore").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  click("#actDelete");
  await sleep(20);
  assert.equal(w.eval("sessions.length"), 1);
  assert.equal(w.eval("sessions.map(s=>s.title).join(',')"), "halo **dunia**");
});

test("gambar: ukuran custom + format webp dikirim sebagai output_format", async () => {
  const { $, click, setVal, sleep, w, d } = app;
  w.eval("activeProvider().curImg='gpt-image-1';");
  d.querySelector('nav button[data-tab="img"]').dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
  await sleep(10);
  assert.ok($("#viewImg").classList.contains("on"));
  assert.equal($("#topTitle").textContent, "Bikin Gambar");

  const formats = [...d.querySelectorAll("#imgFormat option")].map((o) => o.value);
  assert.deepEqual(formats, ["", "png", "jpeg", "webp"]);

  setVal("#imgSize", "custom");
  assert.equal($("#customSizeRow").style.display, "");
  setVal("#imgW", "640");
  setVal("#imgH", "480");
  setVal("#imgFormat", "webp");
  requests.length = 0;
  $("#imgPrompt").value = "kucing oranye";
  click("#btnGen");
  await sleep(80);
  const gen = requests.find((r) => r.url.includes("/images/generations"));
  assert.ok(gen);
  const body = JSON.parse(gen.body);
  assert.equal(body.size, "640x480");
  assert.equal(body.output_format, "webp");
  assert.equal(body.prompt, "kucing oranye");
  assert.ok($("#imgOut img"));

  // ukuran custom tidak valid → request tidak dikirim
  setVal("#imgW", "10");
  requests.length = 0;
  click("#btnGen");
  await sleep(40);
  assert.equal(requests.length, 0);
  assert.match(app.toastTxt(), /tidak valid/i);
});

test("sisa opsi ICO sudah bersih: cfg lama 'ico' direset ke Otomatis", async () => {
  const { w, $ } = app;
  w.eval("cfg.imgFormat='ico'; saveCfg(); applyCfgToImgOpts();");
  assert.equal(w.eval("cfg.imgFormat"), "");
  assert.equal($("#imgFormat").value, "");
  assert.equal(typeof w.icoFromPng, "undefined");
  assert.equal(w.eval("IMG_MIME.ico === undefined"), true);
});

test("sidebar desktop: daftar sesi tampil default dan bisa diciutkan", async () => {
  const { click, d, w } = app;
  assert.ok(d.querySelectorAll("#dlistSide .ditem").length >= 1);
  w.matchMedia = (q) => ({ matches: q === "(min-width: 700px)" });
  click("#btnDrawerSide");
  assert.equal(d.body.classList.contains("side-collapsed"), true);
  assert.equal(w.localStorage.getItem("aipocket.sidebarCollapsed.v1"), "1");
  click("#btnDrawerSide");
  assert.equal(d.body.classList.contains("side-collapsed"), false);
  assert.equal(w.localStorage.getItem("aipocket.sidebarCollapsed.v1"), "0");
  delete w.matchMedia;
});

test("log debug: mencatat kejadian, tidak membocorkan key, bisa dihapus", async () => {
  const { $, click, sleep, w } = app;
  const logs = JSON.parse(w.eval("JSON.stringify(LOGS)"));
  assert.ok(logs.length > 0);
  assert.ok(logs.some((e) => e.tag === "chat"));
  assert.equal(JSON.stringify(logs).includes("sk-test-123"), false);
  assert.match($("#logView").textContent, /\[chat\]|chat/);

  const masked = w.maskSecrets(
    "Authorization: Bearer sk-live-SECRET123456 key=rahasia ?api_key=zzz token=abc"
  );
  assert.equal(masked.includes("SECRET123456"), false);
  assert.equal(masked.includes("rahasia"), false);
  assert.equal(masked.includes("zzz"), false);
  assert.equal(masked.includes("abc"), false);

  click("#btnLogClear");
  await sleep(10);
  assert.equal(w.eval("LOGS.length"), 0);
  assert.match($("#logView").textContent, /belum ada log/i);
});

test("picker modern: semua select terbungkus tombol dan pilihan lewat sheet tanpa radio", () => {
  const { d, w } = app;
  assert.equal(d.querySelectorAll("select").length - 1, d.querySelectorAll(".csel").length);
  assert.equal(d.querySelector("#rapatJudge").closest(".csel"), null);
  const btn = d.querySelector("#imgFormat").closest(".csel").querySelector(".csel-btn");
  btn.click();
  const picker = d.querySelector("#picker");
  assert.ok(picker.classList.contains("on"));
  assert.equal(d.querySelector("#pickerTitle").textContent, "Format gambar");
  const opts = [...d.querySelectorAll("#picker .picker-opt")];
  assert.equal(opts.length, 4);
  assert.equal(d.querySelectorAll("#picker input").length, 0);
  opts[1].click();
  assert.equal(w.eval("document.querySelector('#imgFormat').value"), "png");
  assert.equal(picker.classList.contains("on"), false);
});
