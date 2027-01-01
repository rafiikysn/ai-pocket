import test, { after } from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

const CFG_LEGACY = {
  baseUrl: "http://127.0.0.1:8765/v1",
  apiKey: "sk-lokal-uji",
  chatModels: ["gpt-4o-mini"],
  imgModels: ["dall-e-3"],
  curChat: "gpt-4o-mini",
  curImg: "dall-e-3",
  system: "",
};

function jsonRes(obj, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => obj,
    text: async () => JSON.stringify(obj),
  };
}

const apps = [];
function boot(fetch) {
  const a = bootApp({
    fetch,
    beforeParse(w) {
      w.localStorage.setItem("aipocket.config.v1", JSON.stringify(CFG_LEGACY));
    },
  });
  apps.push(a);
  return a;
}

async function waitFor(a, expr, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (a.w.eval(expr)) return true;
    await a.sleep(15);
  }
  return false;
}

after(() => apps.forEach((a) => a.w.close()));

function tavilyResults(tag) {
  return {
    results: [
      { title: "Hasil " + tag, url: "https://contoh.id/" + tag, content: "Cuplikan " + tag },
    ],
  };
}

function chatOk() {
  return jsonRes({
    choices: [{ message: { role: "assistant", content: "Jawaban agent [S1]." } }],
  });
}

test("tavily: tombol tes kunci, key dinormalisasi, request pakai Bearer bersih", async () => {
  const reqs = [];
  const a = boot(async (url, init) => {
    const u = String(url);
    reqs.push({
      url: u,
      auth: (init && init.headers && init.headers.Authorization) || "",
      body: init && init.body ? JSON.parse(init.body) : {},
    });
    if (u === "https://api.tavily.com/search") return jsonRes(tavilyResults("satu"));
    return jsonRes({}, 404);
  });
  await a.sleep(25);
  const { $, click, setVal, w } = a;

  click("#btnSettings");
  click('#setTabs button[data-settab="rapat"]');
  setVal("#setTavily", '  "Bearer tvly-abc"  ');
  click("#btnTavilyTest");
  await a.sleep(30);

  const tes = reqs.filter((r) => r.url === "https://api.tavily.com/search");
  assert.equal(tes.length, 1);
  assert.equal(tes[0].auth, "Bearer tvly-abc");
  assert.match(a.toastTxt(), /Tavily OK — 1 hasil/);

  click("#btnSave");
  await a.sleep(15);
  assert.equal(w.eval("cfg.rapat.tavilyKey"), "tvly-abc");
});

test("tavily: lanjutan rapat ikut cari web pakai pesan terbaru, sumber lama tidak dinomori ulang", async () => {
  const reqs = [];
  let tavilyCount = 0;
  const a = boot(async (url, init) => {
    const u = String(url);
    const body = init && init.body ? JSON.parse(init.body) : {};
    reqs.push({ url: u, body, auth: (init && init.headers && init.headers.Authorization) || "" });
    if (u === "https://api.tavily.com/search") {
      tavilyCount++;
      return jsonRes(tavilyResults("w" + tavilyCount));
    }
    return chatOk();
  });
  await a.sleep(25);
  const { $, d, click, setVal, w } = a;

  click("#btnSettings");
  click('#setTabs button[data-settab="rapat"]');
  setVal("#setTavily", "tvly-abc");
  click("#btnSave");
  await a.sleep(15);

  click('nav button[data-tab="rapat"]');
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  setVal("#rapatTopic", "Topik awal");
  setVal("#rapatQuestion", "Pertanyaan awal?");
  setVal("#rapatManual", "Catatan | https://contoh.id/manual | isi");
  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);

  const before = w.eval("rapats[0].sources.map((s) => s.id + ':' + s.url)");
  assert.equal(before.length, 2);

  setVal("#rapatMsg", "Harga emas hari ini berapa?");
  click("#btnRapatSend");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);

  const tav = reqs.filter((r) => r.url === "https://api.tavily.com/search");
  assert.equal(tav.length, 2);
  assert.match(tav[1].body.query, /Harga emas hari ini/);

  const afterSrc = w.eval("rapats[0].sources.map((s) => s.id + ':' + s.url)");
  assert.deepEqual(afterSrc.slice(0, before.length), before);
  assert.equal(afterSrc.length, before.length + 1);
  assert.equal(afterSrc[afterSrc.length - 1].startsWith("S3:"), true);
  assert.equal(d.querySelector("#rapatSources .srckind").textContent, "web · Tavily");
  assert.match(d.querySelector("#rapatSources summary").textContent, /web: Tavily/);
  assert.ok(d.querySelector("#rapatSources"));
});

test("tavily: kalau api.tavily.com diblokir (TypeError), otomatis lewat relay /tavily/search", async () => {
  const reqs = [];
  const a = boot(async (url, init) => {
    const u = String(url);
    reqs.push({
      url: u,
      auth: (init && init.headers && init.headers.Authorization) || "",
      body: init && init.body ? JSON.parse(init.body) : {},
    });
    if (u === "https://api.tavily.com/search") throw new TypeError("Failed to fetch");
    if (u === "/tavily/search") return jsonRes(tavilyResults("relay"));
    return chatOk();
  });
  await a.sleep(25);
  const { click, setVal, w } = a;

  click("#btnSettings");
  click('#setTabs button[data-settab="rapat"]');
  setVal("#setTavily", "tvly-relay");
  click("#btnSave");
  await a.sleep(15);

  click('nav button[data-tab="rapat"]');
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  setVal("#rapatTopic", "Topik");
  setVal("#rapatQuestion", "Ada info?");
  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);

  const relay = reqs.filter((r) => r.url === "/tavily/search");
  assert.equal(relay.length, 1);
  assert.equal(relay[0].auth, "Bearer tvly-relay");
  assert.match(relay[0].body.query, /Ada info/);
  const srcs = w.eval("rapats[0].sources");
  assert.equal(srcs[0].url, "https://contoh.id/relay");
  assert.equal(srcs[0].id, "S1");
});
