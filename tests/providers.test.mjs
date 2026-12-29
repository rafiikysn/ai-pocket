import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

function okFetch(url) {
  const u = String(url);
  if (u.includes("/chat/completions")) {
    return Promise.resolve({
      ok: true,
      json: async () => ({
        choices: [{ message: { role: "assistant", content: "Oke dari **mock**." } }],
      }),
    });
  }
  return Promise.resolve({ ok: false, status: 404, text: async () => "404" });
}

let app;
let reqs;

before(async () => {
  reqs = [];
  app = bootApp({
    fetch: (url, init) => {
      reqs.push({
        url: String(url),
        auth: (init.headers || {}).Authorization || "",
        body: init.body,
      });
      return okFetch(url);
    },
    beforeParse(w) {
      w.confirm = () => true;
    },
  });
  await app.sleep(30);
});

after(() => app.w.close());

test("migrasi config format lama (flat) → satu provider, field lama dibuang", async () => {
  const legacy = {
    baseUrl: "http://127.0.0.1:7860/v1",
    apiKey: "sk-lama",
    chatModels: ["m-lama", "m2"],
    imgModels: ["img-lama"],
    curChat: "m2",
    curImg: "img-lama",
    imgEnabled: true,
    system: "sys",
    imgSize: "512x512",
    imgFormat: "png",
  };
  const old = bootApp({
    fetch: okFetch,
    beforeParse(w) {
      w.localStorage.setItem("aipocket.config.v1", JSON.stringify(legacy));
    },
  });
  try {
    await old.sleep(20);
    assert.equal(old.w.eval("cfg.providers.length"), 1);
    assert.equal(old.w.eval("activeProvider().baseUrl"), "http://127.0.0.1:7860/v1");
    assert.equal(old.w.eval("activeProvider().apiKey"), "sk-lama");
    assert.equal(old.w.eval("activeProvider().name"), "127.0.0.1:7860");
    assert.equal(old.w.eval("activeProvider().curChat"), "m2");
    assert.equal(old.w.eval("activeProvider().curImg"), "img-lama");
    assert.deepEqual(old.w.eval("activeProvider().chatModels.join(',')"), "m-lama,m2");
    const stored = JSON.parse(old.w.localStorage.getItem("aipocket.config.v1"));
    assert.equal(stored.providers.length, 1);
    assert.equal("baseUrl" in stored, false);
    assert.equal("apiKey" in stored, false);
    assert.equal("chatModels" in stored, false);
    assert.equal(stored.imgEnabled, true);
    assert.equal(stored.system, "sys");
    assert.equal(stored.imgSize, "512x512");
    assert.equal(stored.imgFormat, "png");
  } finally {
    old.w.close();
  }
});

test("multi provider: tambah, isi terpisah, pindah tidak tumpang tindih, simpan permanen", async () => {
  const { $, d, click, setVal, sleep, w } = app;
  click("#btnSettings");
  setVal("#setProvName", "Lokal A");
  setVal("#setBase", "http://127.0.0.1:8765/v1");
  setVal("#setKey", "sk-a");
  assert.equal(
    $("#epPreview").textContent.includes("http://127.0.0.1:8765/v1/chat/completions"),
    true
  );

  click("#btnProvAdd");
  assert.equal(w.eval("cfg.providers.length"), 2);
  assert.equal($("#setProvName").value, "Provider 2");
  assert.equal($("#setBase").value, "");
  assert.equal($("#setKey").value, "");
  assert.equal($("#epPreview").textContent, "Endpoint: —");

  setVal("#setProvName", "OpenRouter");
  setVal("#setBase", "https://openrouter.ai/api/v1");
  setVal("#setKey", "sk-or-1");

  const firstId = w.eval("cfg.providers[0].id");
  setVal("#setProv", firstId);
  assert.equal($("#setProvName").value, "Lokal A");
  assert.equal($("#setBase").value, "http://127.0.0.1:8765/v1");
  assert.equal($("#setKey").value, "sk-a");
  assert.equal(w.eval("activeProvider().apiKey"), "sk-a");

  const secondId = w.eval("cfg.providers[1].id");
  setVal("#setProv", secondId);
  assert.equal($("#setBase").value, "https://openrouter.ai/api/v1");
  assert.equal($("#setKey").value, "sk-or-1");

  setVal("#newChatModel", "anthropic/claude-3.5-sonnet");
  click("#addChatModel");
  assert.equal(w.eval("activeProvider().chatModels.includes('anthropic/claude-3.5-sonnet')"), true);
  assert.equal(
    w.eval("cfg.providers[0].chatModels.includes('anthropic/claude-3.5-sonnet')"),
    false
  );
  const chipTxt = [...d.querySelectorAll("#chatModelList .chip span")].map((x) => x.textContent);
  assert.ok(chipTxt.includes("anthropic/claude-3.5-sonnet"));

  click("#btnSave");
  await sleep(20);
  assert.equal($("#sheet").classList.contains("on"), false);
  assert.equal(app.toastTxt(), "Pengaturan tersimpan.");
  assert.equal(w.eval("cfg.providers.length"), 2);
  assert.equal(w.eval("activeProvider().name"), "OpenRouter");
  const stored = JSON.parse(w.localStorage.getItem("aipocket.config.v1"));
  assert.equal(stored.providers.length, 2);
  assert.equal(stored.providers[0].apiKey, "sk-a");
  assert.equal(stored.providers[1].apiKey, "sk-or-1");
  assert.equal(stored.providers[1].baseUrl, "https://openrouter.ai/api/v1");
  assert.equal(w.eval("document.querySelector('#chatModel').value"), "gpt-4o-mini");
});

test("request memakai Base URL, API key, dan model milik provider aktif", async () => {
  const { $, click, setVal, sleep, w } = app;
  setVal("#chatModel", "anthropic/claude-3.5-sonnet");
  reqs.length = 0;
  setVal("#chatInput", "halo dari openrouter");
  click("#btnSend");
  await sleep(60);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(reqs[0].auth, "Bearer sk-or-1");
  assert.equal(JSON.parse(reqs[0].body).model, "anthropic/claude-3.5-sonnet");

  // pindah ke provider Lokal A: pilihan model ikut berganti, request pakai key lokal
  const firstId = w.eval("cfg.providers[0].id");
  click("#btnSettings");
  setVal("#setProv", firstId);
  click("#btnSave");
  await sleep(20);
  const opts = [...app.d.querySelectorAll("#chatModel option")].map((o) => o.value);
  assert.equal(opts.includes("anthropic/claude-3.5-sonnet"), false);
  assert.equal(w.eval("document.querySelector('#chatModel').value"), "Model Demo (Uji Coba)");

  reqs.length = 0;
  setVal("#chatInput", "halo dari lokal");
  click("#btnSend");
  await sleep(60);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].url, "http://127.0.0.1:8765/v1/chat/completions");
  assert.equal(reqs[0].auth, "Bearer sk-a");
});

test("tutup tanpa Simpan membatalkan tambah/ubah provider", async () => {
  const { $, d, click, setVal, sleep, w } = app;
  const snapshot = w.eval("JSON.stringify(cfg.providers)");
  click("#btnSettings");
  setVal("#setProvName", "Nama Sementara");
  setVal("#setBase", "https://salah.test/v1");
  click("#btnProvAdd");
  assert.equal(w.eval("cfg.providers.length"), 3);
  setVal("#setProvName", "Provider 3");

  d.querySelector("#sheet .mask[data-close]").dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
  await sleep(10);
  assert.equal($("#sheet").classList.contains("on"), false);
  assert.equal(w.eval("cfg.providers.length"), 2);
  assert.equal(w.eval("JSON.stringify(cfg.providers)"), snapshot);
  assert.equal(w.eval("activeProvider().name"), "Lokal A");
  assert.equal(w.eval("activeProvider().baseUrl"), "http://127.0.0.1:8765/v1");
});

test("hapus provider, validasi Base URL, dan Base URL kosong ditolak saat kirim", async () => {
  const { $, d, click, setVal, sleep, w } = app;
  const p2 = w.eval("cfg.providers.find(p => p.name === 'OpenRouter').id");
  click("#btnSettings");
  setVal("#setProv", p2);
  click("#btnProvDel");
  assert.equal(w.eval("cfg.providers.length"), 1);
  assert.equal(w.eval("activeProvider().name"), "Lokal A");
  assert.equal($("#btnProvDel").disabled, true);

  d.querySelector("#sheet .mask[data-close]").dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
  await sleep(10);
  assert.equal(w.eval("cfg.providers.length"), 2);

  click("#btnSettings");
  setVal("#setProv", p2);
  click("#btnProvDel");
  click("#btnProvAdd");
  setVal("#setProvName", "Rusak");
  setVal("#setBase", "bukan url");
  click("#btnSave");
  await sleep(10);
  assert.match(app.toastTxt(), /tidak valid/);
  assert.equal($("#sheet").classList.contains("on"), true);
  assert.equal(w.eval("activeProvider().name"), "Rusak");

  setVal("#setBase", "http://127.0.0.2:9000/v1/");
  click("#btnSave");
  await sleep(20);
  assert.equal($("#sheet").classList.contains("on"), false);
  assert.equal(w.eval("activeProvider().baseUrl"), "http://127.0.0.2:9000/v1");

  // Base URL kosong boleh disimpan, tapi kirim chat harus diblokir dengan pesan jelas
  click("#btnSettings");
  setVal("#setBase", "");
  click("#btnSave");
  await sleep(20);
  assert.equal(w.eval("activeProvider().baseUrl"), "");
  reqs.length = 0;
  setVal("#chatInput", "tes tanpa base");
  click("#btnSend");
  await sleep(40);
  assert.equal(reqs.length, 0);
  assert.match(app.toastTxt(), /Base URL belum diatur/);
});

test("batas: minimal satu model, maksimal 20 provider", () => {
  const { $, d, click, w } = app;
  assert.equal(w.eval("MAX_PROVIDERS"), 20);
  if (!$("#sheet").classList.contains("on")) click("#btnSettings");
  while (w.eval("activeProvider().chatModels.length") > 1) {
    d.querySelector("#chatModelList .chip button").dispatchEvent(
      new w.MouseEvent("click", { bubbles: true })
    );
  }
  assert.equal(w.eval("activeProvider().chatModels.length"), 1);
  d.querySelector("#chatModelList .chip button").dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
  assert.equal(w.eval("activeProvider().chatModels.length"), 1);
  assert.match(app.toastTxt(), /Minimal harus ada satu model/);
  d.querySelector("#sheet .mask[data-close]").dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
});

test("pengaturan: petunjuk proxy muncul saat Base URL Subgate langsung", () => {
  const { $, click, setVal } = app;
  click("#btnSettings");
  setVal("#setBase", "https://subgate.web.id/v1");
  assert.equal($("#proxyHint").style.display, "");
  assert.match($("#proxyHint").textContent, /proxy\/v1/);
  setVal("#setBase", "http://localhost:8080/proxy/v1");
  assert.equal($("#proxyHint").style.display, "none");
  assert.equal($("#proxyHint").textContent, "");
});
