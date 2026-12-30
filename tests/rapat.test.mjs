import test, { after } from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

const CFG_LEGACY = {
  baseUrl: "http://127.0.0.1:8765/v1",
  apiKey: "sk-lokal-uji",
  chatModels: ["gpt-4o-mini", "model-b"],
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
function boot(opts = {}) {
  const a = bootApp({
    fetch: opts.fetch,
    beforeParse(w) {
      w.localStorage.setItem("aipocket.config.v1", JSON.stringify(CFG_LEGACY));
      w.open = (u) => {
        (w.__opened = w.__opened || []).push(String(u));
        return {};
      };
      if (opts.beforeParse) opts.beforeParse(w);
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

test("pengaturan: tab Umum/Provider/Rapat/Log, simpan default rapat, tab selalu tampil", async () => {
  const a = boot({ fetch: async () => jsonRes({}, 404) });
  await a.sleep(25);
  const { $, d, click, setVal, setChecked, w } = a;
  assert.equal(w.eval("cfg.rapat.agentCount"), 3);
  assert.equal(w.eval("cfg.rapat.tavilyKey"), "");

  click("#btnSettings");
  assert.equal($("#sheet").classList.contains("on"), true);
  assert.ok($("#setTabs"));
  assert.ok(d.querySelector('.tpane.on[data-setpane="umum"]'));
  assert.equal(d.querySelectorAll('.tpane.on[data-setpane="provider"]').length, 0);
  assert.equal(d.querySelectorAll('.tpane.on[data-setpane="rapat"]').length, 0);
  assert.equal(d.querySelectorAll('.tpane.on[data-setpane="umum"]').length, 2);
  // tombol Simpan ada di footer, bukan di dalam area scroll
  assert.ok(d.querySelector(".sheet .ft #btnSave"));

  click('#setTabs button[data-settab="provider"]');
  assert.ok(d.querySelector('.tpane.on[data-setpane="provider"]'));
  assert.equal($('#setTabs button[data-settab="provider"]').classList.contains("on"), true);

  click('#setTabs button[data-settab="rapat"]');
  assert.ok(d.querySelector('.tpane.on[data-setpane="rapat"]'));
  assert.equal($("#setTavily").type, "password");
  setVal("#setTavily", "tvly-lokal-uji");
  setVal("#setRapatAgents", "4");
  setVal("#setRapatRounds", "3");
  click("#btnSave");
  await a.sleep(20);

  assert.equal($("#sheet").classList.contains("on"), false);
  assert.equal(w.eval("cfg.rapat.tavilyKey"), "tvly-lokal-uji");
  assert.equal(w.eval("cfg.rapat.agentCount"), 4);
  assert.equal(w.eval("cfg.rapat.rounds"), 3);
  const stored = JSON.parse(w.localStorage.getItem("aipocket.config.v1"));
  assert.equal(stored.rapat.tavilyKey, "tvly-lokal-uji");
  assert.equal(stored.rapat.agentCount, 4);
  // rapat setup ikut memakai default baru
  assert.equal($("#rapatAgents").value, "4");
  assert.equal($("#rapatRounds").value, "3");
  assert.equal(d.querySelectorAll("#rapatAgentBox .agentrow").length, 4);

  // buka lagi selalu mulai dari tab Umum
  click("#btnSettings");
  assert.ok(d.querySelector('.tpane.on[data-setpane="umum"]'));

  // tidak ada toggle fitur lagi; tab Gambar dan Rapat selalu tampil
  click('nav button[data-tab="rapat"]');
  assert.equal($("#viewRapat").classList.contains("on"), true);
  assert.equal(d.querySelector("#setRapatEnabled"), null);
  assert.equal(d.querySelector("#setImgEnabled"), null);
});

test("rapat: cari sumber web → debat non-streaming → sitasi dicek → juri → riwayat", async () => {
  const reqs = [];
  const fetchMock = async (url, init) => {
    const u = String(url);
    const body = init && init.body ? JSON.parse(init.body) : {};
    reqs.push({
      url: u,
      auth: (init && init.headers && init.headers.Authorization) || "",
      body,
      signal: init && init.signal,
    });
    if (u === "https://api.tavily.com/search") {
      return jsonRes({
        results: [
          {
            title: "Telur & Bentuk",
            url: "https://contoh.id/telur",
            content: "Telur ayam berbentuk oval menurut catatan ini.",
          },
          { title: "Sumber Dua", url: "https://contoh.id/dua", content: "Data kedua." },
        ],
      });
    }
    const sys = (body.messages && body.messages[0] && body.messages[0].content) || "";
    if (!/JURI/.test(sys)) {
      return jsonRes({
        choices: [
          {
            message: {
              role: "assistant",
              content: "Menurut [S1] telur oval [S9].\nSumber dipakai: [S1]",
            },
          },
        ],
      });
    }
    return jsonRes({
      choices: [
        {
          message: {
            role: "assistant",
            content:
              "## Keputusan\nTelur ayam oval [S1].\n\n## Sumber yang dipakai\n- [S1] Telur & Bentuk",
          },
        },
      ],
    });
  };

  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, w } = a;

  // Isi Tavily key lewat Pengaturan → Rapat
  click("#btnSettings");
  click('#setTabs button[data-settab="rapat"]');
  setVal("#setTavily", "tvly-lokal-uji");
  click("#btnSave");
  await a.sleep(15);

  click('nav button[data-tab="rapat"]');
  assert.equal($("#viewRapat").classList.contains("on"), true);
  assert.equal($("#topTitle").textContent, "Rapat");

  setVal("#rapatTopic", "Bentuk telur");
  setVal("#rapatQuestion", "Apakah telur ayam selalu oval?");
  setVal("#rapatManual", "Catatan pribadi | | telur oval dari pengamatan");
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  assert.equal($("#rapatWebSearch").checked, true);
  assert.equal(d.querySelectorAll("#rapatAgentBox .agentrow").length, 2);
  assert.ok($("#rapatJudge").options.length >= 1);

  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true, "rapat harus selesai");
  await a.sleep(20);

  // Tavily sekali, key tidak bocor ke URL
  const tav = reqs.filter((r) => r.url === "https://api.tavily.com/search");
  assert.equal(tav.length, 1);
  assert.equal(tav[0].auth, "Bearer tvly-lokal-uji");
  assert.equal(tav[0].body.max_results, 5);
  assert.equal(tav[0].body.search_depth, "basic");
  assert.match(tav[0].body.query, /Bentuk telur/);
  assert.match(tav[0].body.query, /telur ayam selalu oval/);

  // 2 agent + 1 juri, semuanya non-streaming
  const chats = reqs.filter((r) => /\/chat\/completions$/.test(r.url));
  assert.equal(chats.length, 3);
  chats.forEach((r) => {
    assert.equal(r.body.stream, false);
    assert.equal(r.auth, "Bearer sk-lokal-uji");
    assert.equal(r.body.model, "gpt-4o-mini");
  });
  const agents = chats.filter((r) => !/JURI/.test(r.body.messages[0].content));
  const judge = chats.find((r) => /JURI/.test(r.body.messages[0].content));
  assert.equal(agents.length, 2);
  agents.forEach((r) => {
    assert.match(r.body.messages[0].content, /ATURAN SUMBER/);
    assert.match(r.body.messages[0].content, /DILARANG mengarang/);
    const u = r.body.messages[1].content;
    assert.match(u, /\[S1\] Telur & Bentuk — https:\/\/contoh\.id\/telur/);
    assert.match(u, /Cuplikan: Telur ayam berbentuk oval/);
    assert.match(u, /\[S3\] Catatan pribadi/);
    assert.match(u, /sumber manual/);
    assert.match(u, /ATURAN SITASI/);
  });
  assert.match(judge.body.messages[1].content, /TRANSKRIP DEBAT/);
  assert.match(judge.body.messages[1].content, /Agent A \(putaran 1\)/);
  assert.match(judge.body.messages[1].content, /\[S1\] Telur & Bentuk/);

  // UI: 2 kartu agent + 1 kartu keputusan akhir
  assert.equal($("#rapatSetup").style.display, "none");
  assert.equal($("#rapatRun").style.display, "");
  const cards = d.querySelectorAll("#rapatSteps .stepcard");
  assert.equal(cards.length, 2);
  assert.equal(cards[0].querySelector(".agentname").textContent, "Agent A");
  assert.equal(cards[1].querySelector(".agentname").textContent, "Agent B");
  assert.equal(d.querySelectorAll("#rapatOut .stepcard.verdict").length, 1);
  assert.match(d.querySelector("#rapatOut").textContent, /Telur ayam oval/);
  assert.equal($("#rapatRunStatus").textContent.includes("Selesai"), true);
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard.pending").length, 0);

  // sitasi: yang dikenal jadi tombol, yang tidak dikenal ditandai
  assert.equal(d.querySelectorAll("#rapatOut .cite.bad").length, 0);
  assert.ok(d.querySelector("#rapatOut .cite:not(.bad)"));
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard .cite.bad").length, 2);
  const good = d.querySelector("#rapatSteps .stepcard .cite:not(.bad)");
  assert.ok(good);
  assert.equal(good.textContent, "[S1]");
  assert.equal(d.querySelector("#rapatSteps .stepcard .cite.bad").textContent, "[S9]");
  assert.ok(d.querySelector("#rapatSources .srcbox").open);
  good.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.deepEqual(w.__opened, ["https://contoh.id/telur"]);

  // panel sumber: 2 web + 1 manual, ada cuplikan, URL, dan yang dikutip ditandai
  assert.match(d.querySelector("#rapatSources summary").textContent, /Sumber \(3\)/);
  const items = d.querySelectorAll("#rapatSources .srcitem");
  assert.equal(items.length, 3);
  assert.equal(items[0].querySelector(".srctitle").textContent, "Telur & Bentuk");
  assert.equal(items[0].querySelector(".srcurl").getAttribute("href"), "https://contoh.id/telur");
  assert.match(items[0].querySelector(".srcsnip").textContent, /berbentuk oval/);
  assert.equal(items[2].querySelector(".srckind").textContent, "manual");
  assert.equal(items[2].querySelector(".srckind").getAttribute("class"), "srckind");
  assert.match(items[2].textContent, /Sumber manual tanpa URL/);
  assert.equal(d.querySelectorAll("#rapatSources .srcitem.used").length, 1);
  assert.match(d.querySelector("#rapatSources summary").textContent, /dikutip: 1/);

  // tersimpan di localStorage & tidak membocorkan key
  const raw = w.localStorage.getItem("aipocket.rapat.v1");
  const stored = JSON.parse(raw);
  assert.ok(!raw.includes("sk-lokal-uji"));
  assert.ok(!raw.includes("tvly-lokal-uji"));
  assert.equal(stored.list.length, 1);
  assert.equal(stored.list[0].status, "done");
  assert.equal(stored.list[0].steps.length, 2);
  assert.equal(stored.list[0].sources.length, 3);
  assert.match(stored.list[0].verdict, /Keputusan/);
  assert.equal(w.eval("rapats.length"), 1);

  const logText = $("#logView").textContent;
  assert.ok(!logText.includes("sk-lokal-uji"));
  assert.ok(!logText.includes("tvly-lokal-uji"));

  // sesi bisa dibuka lagi lewat drawer, seperti chat
  assert.equal($("#rapatPickLabel").textContent, "Bentuk telur");
  click("#btnRapatClose");
  assert.equal($("#rapatSetup").style.display, "");
  assert.equal($("#rapatPickLabel").textContent, "Rapat baru");
  click("#btnRapatDrawer");
  assert.equal($("#rapatDrawer").classList.contains("on"), true);
  assert.equal(d.querySelectorAll("#rapatDlist .ditem").length, 1);
  assert.match(d.querySelector("#rapatDlist .dtitle").textContent, /Bentuk telur/);
  click("#rapatDlist .ditem");
  assert.equal($("#rapatDrawer").classList.contains("on"), false);
  assert.equal($("#rapatRun").style.display, "");
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard").length, 2);
  assert.equal(d.querySelectorAll("#rapatOut .stepcard.verdict").length, 1);
  assert.equal($("#btnRapatStop").style.display, "none");
  assert.equal($("#rapatPickLabel").textContent, "Bentuk telur");
});

test("rapat: tanpa Tavily key pakai /search server + aturan cek kredibilitas", async () => {
  const reqs = [];
  const fetchMock = async (url, init) => {
    const u = String(url);
    const body = init && init.body ? JSON.parse(init.body) : {};
    reqs.push({ url: u, body });
    if (u.startsWith("/search?q=")) {
      return jsonRes({
        provider: "searxng",
        results: [
          {
            title: "Server Source",
            url: "https://contoh.id/server",
            snippet: "Cuplikan sumber dari pencarian server.",
          },
          {
            title: "Second Source",
            url: "https://contoh.id/dua",
            snippet: "Cuplikan kedua untuk pembanding.",
          },
        ],
      });
    }
    const sys = (body.messages && body.messages[0] && body.messages[0].content) || "";
    if (/JURI/.test(sys)) {
      return jsonRes({
        choices: [{ message: { role: "assistant", content: "## Keputusan\nSetuju [S1]." } }],
      });
    }
    return jsonRes({
      choices: [{ message: { role: "assistant", content: "Argumen [S1].\nSumber dipakai: [S1]" } }],
    });
  };
  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, w } = a;
  click('nav button[data-tab="rapat"]');
  setVal("#rapatTopic", "Topik server");
  setVal("#rapatQuestion", "Apa isi sumbernya?");
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true, "rapat harus selesai");
  await a.sleep(20);

  const searches = reqs.filter((r) => r.url.startsWith("/search?q="));
  assert.equal(searches.length, 1);
  assert.match(decodeURIComponent(searches[0].url), /Topik server/);
  assert.match(decodeURIComponent(searches[0].url), /Apa isi sumbernya/);
  assert.equal(reqs.filter((r) => r.url.includes("tavily")).length, 0);
  const agentReq = reqs.find(
    (r) => r.url.endsWith("/chat/completions") && !/JURI/.test(r.body.messages[0].content)
  );
  assert.match(agentReq.body.messages[0].content, /relevansi dan kredibilitas/);
  assert.match(agentReq.body.messages[1].content, /\[S1\] Server Source/);
  assert.equal(w.eval("rapats[0].sources.length"), 2);
  assert.equal(w.eval("rapats[0].sources[0].kind"), "web");
  assert.equal(d.querySelectorAll("#rapatSources .srcitem").length, 2);
});

test("rapat: sumber manual saja, tanpa Tavily, tombol Stop menghentikan dan membersihkan kartu pending", async () => {
  const reqs = [];
  let hang = true;
  const fetchMock = (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : {};
    reqs.push({ url: String(url), body });
    return new Promise((resolve, reject) => {
      if (init && init.signal) {
        init.signal.addEventListener("abort", () => {
          const e = new Error("Diabort");
          e.name = "AbortError";
          reject(e);
        });
      }
      if (!hang) {
        resolve(jsonRes({ choices: [{ message: { role: "assistant", content: "Selesai." } }] }));
      }
    });
  };
  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, setChecked, w } = a;

  click('nav button[data-tab="rapat"]');
  setVal("#rapatTopic", "Kebijakan");
  setVal("#rapatQuestion", "Apakah kebijakan X efektif?");
  setVal("#rapatManual", "WHO | https://who.int/laporan | angka 120");
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  setChecked("#rapatWebSearch", false);

  click("#btnRapatStart");
  assert.equal(
    await waitFor(a, 'document.querySelectorAll("#rapatSteps .stepcard.pending").length === 1'),
    true
  );
  assert.equal($("#btnRapatStop").style.display, "");
  assert.equal($("#btnRapatNew").disabled, true);
  assert.equal($("#btnRapatNewSession").disabled, true);
  click("#btnRapatDrawer");
  assert.equal($("#rapatPickLabel").textContent, "Kebijakan");
  click("#rapatDlist .ditem");
  assert.match(a.toastTxt(), /sedang berjalan/);
  assert.equal($("#rapatDrawer").classList.contains("on"), true);
  click("#rapatDrawer .dback");
  const agentCall = reqs.find((r) => /chat\/completions$/.test(r.url));
  assert.ok(agentCall);
  assert.match(agentCall.body.messages[1].content, /\[S1\] WHO — https:\/\/who\.int\/laporan/);
  assert.match(agentCall.body.messages[1].content, /Cuplikan: angka 120/);
  assert.equal(
    reqs.some((r) => /tavily\.com/.test(r.url)),
    false
  );

  click("#btnRapatStop");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);
  assert.equal($("#rapatRunStatus").textContent, "Dihentikan.");
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard.pending").length, 0);
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard").length, 0);
  assert.equal(w.eval("rapats[0].status"), "stopped");
  // tidak lanjut ke agent kedua atau juri
  await a.sleep(60);
  assert.equal(reqs.filter((r) => /chat\/completions$/.test(r.url)).length, 1);
  hang = false;
});

test("rapat: satu agent gagal tetap lanjut, error ditampilkan, juri tetap menyimpulkan", async () => {
  let agentCall = 0;
  const fetchMock = async (url, init) => {
    const u = String(url);
    if (u.includes("/search")) return jsonRes({ results: [] });
    const body = JSON.parse(init.body);
    if (u.includes("tavily")) return jsonRes({ results: [] });
    if (/JURI/.test(body.messages[0].content)) {
      return jsonRes({
        choices: [{ message: { role: "assistant", content: "## Keputusan\nJalan [S1]." } }],
      });
    }
    agentCall++;
    if (agentCall === 1) {
      return {
        ok: false,
        status: 500,
        json: async () => ({}),
        text: async () => "boom",
      };
    }
    return jsonRes({
      choices: [{ message: { role: "assistant", content: "Tetap jalan [S1]." } }],
    });
  };
  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, w } = a;
  click('nav button[data-tab="rapat"]');
  setVal("#rapatTopic", "Uji error");
  setVal("#rapatQuestion", "Apa yang terjadi kalau satu agent gagal?");
  setVal("#rapatManual", "Data uji | https://contoh.id/data | isi");
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);

  assert.equal(w.eval("rapats[0].steps.length"), 2);
  assert.match(w.eval("rapats[0].steps[0].error"), /500|Server|boom/i);
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard.err").length, 1);
  assert.equal(d.querySelectorAll("#rapatOut .stepcard.verdict").length, 1);
  assert.match($("#rapatRunStatus").textContent, /Selesai/);
  assert.match($("#rapatRunStatus").textContent, /1 gagal/);
  assert.equal(w.eval("rapats[0].status"), "done");
});

test("rapat: fetch gagal jaringan menampilkan pesan CORS/CSRF + URL, bukan 'Failed to fetch' mentah", async () => {
  let aborted = false;
  const a = boot({
    fetch: (url, init) => {
      if (String(url).includes("/search")) return Promise.resolve(jsonRes({ results: [] }));
      if (String(url).includes("tavily")) return Promise.resolve(jsonRes({ results: [] }));
      return Promise.reject(new TypeError("Failed to fetch"));
    },
  });
  await a.sleep(25);
  const { $, click, setVal, w } = a;
  click('nav button[data-tab="rapat"]');
  setVal("#rapatTopic", "Uji jaringan");
  setVal("#rapatQuestion", "Apa yang terjadi kalau server menolak CORS?");
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);
  const err = await a.w.eval("rapats[0].steps[0].error");
  assert.match(err, /CORS\/CSRF/);
  assert.match(err, /http:\/\/127\.0\.0\.1:8765\/v1\/chat\/completions/);
  assert.doesNotMatch(err, /^Failed to fetch$/);
  const logText = $("#logView").textContent;
  assert.match(logText, /CORS\/CSRF/);
  assert.equal(w.eval("rapats[0].status"), "error");
  aborted = true;
});

test("manajemen sesi rapat: daftar drawer, pindah, ganti nama, hapus, rapat baru", async () => {
  const fetchMock = async (url, init) => {
    if (String(url).includes("/search")) return jsonRes({ results: [] });
    const body = JSON.parse(init.body);
    const isJudge = /JURI/.test(body.messages[0].content);
    return jsonRes({
      choices: [
        {
          message: {
            role: "assistant",
            content: isJudge ? "## Keputusan\nOke [S1]." : "Argumen [S1].",
          },
        },
      ],
    });
  };
  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, setChecked, w } = a;
  w.prompt = () => "Rapat Dua (rename)";
  w.confirm = () => true;

  async function buatRapat(topic, question) {
    setVal("#rapatTopic", topic);
    setVal("#rapatQuestion", question);
    click("#btnRapatStart");
    assert.equal(await waitFor(a, "rapatRunning === false"), true);
    await a.sleep(20);
  }
  async function bukaDrawer() {
    click("#btnRapatDrawer");
    assert.equal($("#rapatDrawer").classList.contains("on"), true);
  }

  click('nav button[data-tab="rapat"]');
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  setChecked("#rapatWebSearch", false);
  await buatRapat("Rapat Satu", "Pertanyaan satu?");
  assert.equal(w.eval("rapats.length"), 1);
  assert.equal($("#rapatPickLabel").textContent, "Rapat Satu");

  click("#btnRapatClose");
  click("#btnRapatNew");
  assert.equal($("#rapatTopic").value, "");
  await buatRapat("Rapat Dua", "Pertanyaan dua?");
  assert.equal(w.eval("rapats.length"), 2);
  assert.equal($("#rapatPickLabel").textContent, "Rapat Dua");

  await bukaDrawer();
  const rows = d.querySelectorAll("#rapatDlist .ditem");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].querySelector(".dtitle").textContent, "Rapat Dua");
  assert.equal(rows[1].querySelector(".dtitle").textContent, "Rapat Satu");
  assert.equal(rows[0].classList.contains("on"), true);

  // pindah ke sesi lain
  rows[1].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.equal($("#rapatDrawer").classList.contains("on"), false);
  assert.equal($("#rapatRunTopic").textContent, "Rapat Satu");
  assert.equal($("#rapatPickLabel").textContent, "Rapat Satu");

  // ganti nama Rapat Dua lewat menu ⋯
  await bukaDrawer();
  d.querySelectorAll("#rapatDlist .dmore")[0].dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
  assert.equal($("#rapatSessMenu").classList.contains("on"), true);
  assert.equal($("#rapatMenuTitle").textContent, "Rapat Dua");
  click("#rapatActRename");
  await a.sleep(10);
  assert.equal(w.eval("rapats.find(r => r.topic === 'Rapat Dua').title"), "Rapat Dua (rename)");

  // hapus sesi yang sedang dibuka ("Rapat Satu") → lanjut ke sesi tersisa
  await bukaDrawer();
  d.querySelectorAll("#rapatDlist .dmore")[1].dispatchEvent(
    new w.MouseEvent("click", { bubbles: true })
  );
  click("#rapatActDelete");
  await a.sleep(10);
  assert.equal(w.eval("rapats.length"), 1);
  assert.equal($("#rapatPickLabel").textContent, "Rapat Dua (rename)");
  assert.equal($("#rapatRunTopic").textContent, "Rapat Dua");

  // hapus sesi terakhir → kembali ke form kosong
  await bukaDrawer();
  click("#rapatDlist .dmore");
  click("#rapatActDelete");
  await a.sleep(10);
  assert.equal(w.eval("rapats.length"), 0);
  assert.equal($("#rapatSetup").style.display, "");
  assert.equal($("#rapatPickLabel").textContent, "Rapat baru");
  assert.match(d.querySelector("#rapatDlist").textContent, /Belum ada rapat/);
});

test("rapat: pemisah putaran, bubble chat, user ikut nimbrung + URL jadi sumber + lanjutan", async () => {
  const reqs = [];
  const fetchMock = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : {};
    reqs.push({ url: String(url), body });
    const sys = (body.messages && body.messages[0] && body.messages[0].content) || "";
    if (/JURI/.test(sys)) {
      return jsonRes({
        choices: [
          {
            message: {
              role: "assistant",
              content: "## Keputusan\nAwal [S1].\n\n## Sumber yang dipakai\n- [S1] Sumber awal",
            },
          },
        ],
      });
    }
    const u = (body.messages && body.messages[1] && body.messages[1].content) || "";
    const hasUser = /KAMU \(user\)/.test(u);
    return jsonRes({
      choices: [
        {
          message: {
            role: "assistant",
            content: hasUser ? "Oke, aku tanggapi pesanmu [S1]." : "Argumen awal [S1].",
          },
        },
      ],
    });
  };
  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, setChecked, w } = a;

  click('nav button[data-tab="rapat"]');
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "2");
  setChecked("#rapatWebSearch", false);
  setVal("#rapatTopic", "Uji grup");
  setVal("#rapatQuestion", "Apa pendapatmu?");
  setVal("#rapatManual", "Sumber awal | https://contoh.id/awal | catatan");
  click("#btnRapatStart");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);

  // 2 putaran × 2 agent = 4 bubble agent + 2 pemisah putaran
  assert.equal(d.querySelectorAll("#rapatSteps .gmsg.agent").length, 4);
  const seps = d.querySelectorAll("#rapatSteps .roundsep");
  assert.equal(seps.length, 2);
  assert.match(seps[0].textContent, /Putaran 1/);
  assert.match(seps[1].textContent, /Putaran 2/);
  // pertanyaan awal tampil sebagai bubble user (bukan kartu agent)
  const initUser = d.querySelector("#rapatSteps .gmsg.user .userbubble");
  assert.ok(initUser);
  assert.match(initUser.textContent, /Apa pendapatmu/);
  assert.equal(d.querySelectorAll("#rapatSteps .stepcard").length, 4);

  // user ikut nimbrung + tempel URL → sumber baru + putaran lanjutan
  setVal("#rapatMsg", "Eh ini ada sumber baru https://contoh.id/baru gk bilang gitu");
  assert.equal($("#btnRapatSend").disabled, false);
  click("#btnRapatSend");
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(30);

  const seps2 = d.querySelectorAll("#rapatSteps .roundsep");
  assert.equal(seps2.length, 3);
  assert.match(seps2[2].textContent, /Putaran 3/);
  assert.match(seps2[2].textContent, /lanjutan/i);
  const users = d.querySelectorAll("#rapatSteps .gmsg.user");
  assert.equal(users.length, 2);
  assert.match(users[1].textContent, /sumber baru/);
  assert.equal(d.querySelectorAll("#rapatSteps .gmsg.agent").length, 6);

  const srcs = w.eval("rapats[0].sources");
  assert.equal(srcs.length, 2);
  assert.equal(srcs[1].kind, "user");
  assert.equal(srcs[1].url, "https://contoh.id/baru");
  assert.match(d.querySelector("#rapatSources").textContent, /dari kamu/);

  const follow = reqs.filter(
    (r) =>
      !/JURI/.test(r.body.messages[0].content) && /KAMU \(user\)/.test(r.body.messages[1].content)
  );
  assert.ok(follow.length >= 2);
  const lastAgent = follow[follow.length - 1].body.messages[1].content;
  assert.match(lastAgent, /https:\/\/contoh\.id\/baru/);
  assert.match(lastAgent, /tautan dari user/);
  assert.match(lastAgent, /lanjutan diskusi/);

  const judges = reqs.filter((r) => /JURI/.test(r.body.messages[0].content));
  assert.equal(judges.length, 2);
  assert.match(judges[1].body.messages[1].content, /KAMU \(user\)/);
  assert.match(judges[1].body.messages[1].content, /sumber baru/);

  const stored = JSON.parse(w.localStorage.getItem("aipocket.rapat.v1"));
  assert.equal(stored.list[0].steps.filter((s) => s.role === "user").length, 1);
});

test("rapat: user nimbrung saat rapat berjalan — bubble masuk sebelum agent selesai, agent berikutnya membaca pesan & URL", async () => {
  const reqs = [];
  const pending = [];
  let release = null;
  const fetchMock = (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : {};
    reqs.push({ url: String(url), body });
    const sys = (body.messages && body.messages[0] && body.messages[0].content) || "";
    if (/JURI/.test(sys)) {
      return Promise.resolve(
        jsonRes({
          choices: [
            {
              message: {
                role: "assistant",
                content: "## Keputusan\nSelesai [S1].\n\n## Sumber yang dipakai\n- [S1]",
              },
            },
          ],
        })
      );
    }
    return new Promise((resolve) => {
      pending.push(() =>
        resolve(
          jsonRes({
            choices: [
              {
                message: { role: "assistant", content: "Jawaban agent [S1]." },
              },
            ],
          })
        )
      );
    });
  };
  const a = boot({ fetch: fetchMock });
  await a.sleep(25);
  const { $, d, click, setVal, setChecked, w } = a;

  click('nav button[data-tab="rapat"]');
  setVal("#rapatAgents", "2");
  setVal("#rapatRounds", "1");
  setChecked("#rapatWebSearch", false);
  setVal("#rapatTopic", "Interupsi");
  setVal("#rapatQuestion", "Mulai dulu?");
  setVal("#rapatManual", "Awal | https://contoh.id/awal | catatan");
  click("#btnRapatStart");
  assert.equal(
    await waitFor(a, 'document.querySelectorAll("#rapatSteps .stepcard.pending").length === 1'),
    true
  );

  // user kirim saat agent A masih berpikir
  setVal("#rapatMsg", "Tunggu, cek https://contoh.id/interupsi dong");
  click("#btnRapatSend");
  await a.sleep(15);
  assert.equal(d.querySelectorAll("#rapatSteps .gmsg.user").length, 2);
  assert.match(a.toastTxt(), /membacanya di giliran berikutnya/);
  assert.equal(w.eval("rapats[0].sources.length"), 2);
  assert.equal(w.eval("rapats[0].sources[1].kind"), "user");
  // bubble user muncul sebelum bubble pending agent A
  const kids = [...d.querySelector("#rapatSteps").children];
  const userIdx = kids.findIndex(
    (n) =>
      n.classList.contains("gmsg") &&
      n.classList.contains("user") &&
      /interupsi/.test(n.textContent)
  );
  const pendIdx = kids.findIndex((n) => n.querySelector && n.querySelector(".stepcard.pending"));
  assert.ok(userIdx >= 0 && pendIdx > userIdx);

  // selesaikan agent A → agent B dipanggil dan prompt-nya memuat pesan user + URL
  release = pending.shift();
  release();
  assert.equal(
    await waitFor(a, 'document.querySelectorAll("#rapatSteps .stepcard.pending").length === 1'),
    true
  );
  await a.sleep(15);
  const agentCalls = reqs.filter((r) => !/JURI/.test(r.body.messages[0].content));
  assert.equal(agentCalls.length, 2);
  const secondPrompt = agentCalls[1].body.messages[1].content;
  assert.match(secondPrompt, /KAMU \(user\)/);
  assert.match(secondPrompt, /https:\/\/contoh\.id\/interupsi/);
  assert.match(secondPrompt, /tautan dari user/);

  release = pending.shift();
  release();
  assert.equal(await waitFor(a, "rapatRunning === false"), true);
  await a.sleep(20);
  assert.equal(d.querySelectorAll("#rapatSteps .gmsg.agent").length, 2);
  assert.equal(d.querySelectorAll("#rapatSteps .gmsg.user").length, 2);
  assert.equal(d.querySelectorAll("#rapatOut .stepcard.verdict").length, 1);
});

test("rapat: balasan model kosong dicoba ulang, lalu sukses", async () => {
  let calls = 0;
  const a = boot({
    fetch: async () => {
      calls++;
      if (calls === 1) {
        return jsonRes({
          choices: [{ message: { role: "assistant", content: "   " }, finish_reason: "stop" }],
        });
      }
      return jsonRes({
        choices: [
          {
            message: {
              role: "assistant",
              content: [{ type: "text", text: "Jawaban setelah retry" }],
            },
          },
        ],
      });
    },
  });
  await a.sleep(25);
  const out = await a.w.eval(
    'callRapatModel({id:"p",name:"P",baseUrl:"https://contoh.id/v1",apiKey:"k"},"model-uji",[{role:"user",content:"hi"}],null)'
  );
  assert.equal(out, "Jawaban setelah retry");
  assert.equal(calls, 2);
});

test("rapat: balasan kosong terus-menerus error menyebut finish_reason", async () => {
  let calls = 0;
  const a = boot({
    fetch: async () => {
      calls++;
      return jsonRes({
        choices: [{ message: { role: "assistant", content: "" }, finish_reason: "length" }],
      });
    },
  });
  await a.sleep(25);
  const p = a.w.eval(
    'callRapatModel({id:"p",name:"P",baseUrl:"https://contoh.id/v1",apiKey:"k"},"model-uji",[{role:"user",content:"hi"}],null)'
  );
  await assert.rejects(Promise.resolve(p), /Balasan model kosong \(finish_reason: length\)/);
  assert.equal(calls, 2);
});

test("rapat: model mencoba tool_calls → retry dengan instruksi tanpa tool, lalu sukses", async () => {
  let calls = 0;
  const bodies = [];
  const a = boot({
    fetch: async (_url, init) => {
      calls++;
      bodies.push(JSON.parse(init.body));
      if (calls === 1) {
        return jsonRes({
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{ id: "t1", type: "function", function: { name: "shell" } }],
              },
              finish_reason: "tool_calls",
            },
          ],
        });
      }
      return jsonRes({
        choices: [{ message: { role: "assistant", content: "Jawaban teks biasa" } }],
      });
    },
  });
  await a.sleep(25);
  const out = await a.w.eval(
    'callRapatModel({id:"p",name:"P",baseUrl:"https://contoh.id/v1",apiKey:"k"},"model-uji",[{role:"user",content:"hi"}],null)'
  );
  assert.equal(out, "Jawaban teks biasa");
  assert.equal(calls, 2);
  assert.equal(
    bodies[0].messages.some((m) => m.role === "system"),
    false
  );
  assert.equal(bodies[1].messages[0].role, "system");
  assert.match(bodies[1].messages[0].content, /tidak punya tool/i);
});

test("rapat: composer memakai placeholder default Tulis pesan", async () => {
  const a = boot({ fetch: async () => jsonRes({}, 404) });
  await a.sleep(20);
  assert.equal(a.$("#rapatMsg").placeholder, "Tulis pesan…");
});
