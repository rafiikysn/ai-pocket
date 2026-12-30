import test from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

function mockOkFetch(url, init, reqs) {
  reqs.push({
    url: String(url),
    auth: (init.headers || {}).Authorization || "",
    body: init.body,
  });
  return Promise.resolve({
    ok: true,
    json: async () => ({
      choices: [{ message: { role: "assistant", content: "Oke dari mode uji coba." } }],
    }),
  });
}

test("pengguna baru langsung mendapat mode uji coba yang bisa chat", async () => {
  const reqs = [];
  const app = bootApp({
    fetch: (url, init) => mockOkFetch(url, init, reqs),
    beforeParse(w) {
      w.confirm = () => true;
    },
  });
  try {
    await app.sleep(30);
    const { $, click, setVal, sleep, w, d } = app;
    assert.equal(w.eval("activeProvider().name"), "Uji Coba");
    assert.equal(w.eval("activeProvider().baseUrl"), "/demo/v1");
    assert.equal(w.eval("isDemoProvider(activeProvider())"), true);
    assert.equal($("#demoNoteChat").hidden, false);
    assert.equal($("#demoNoteRapat").hidden, false);
    assert.match(d.querySelector("#msgs").textContent, /Mode Uji Coba/);
    assert.equal(w.eval('normBase("/demo/v1")'), "http://localhost/demo/v1");

    setVal("#chatInput", "halo mode uji coba");
    click("#btnSend");
    await sleep(80);

    assert.equal(reqs.length, 1);
    assert.equal(reqs[0].url, "http://localhost/demo/v1/chat/completions");
    assert.equal(reqs[0].auth, "Bearer demo");
    assert.equal(JSON.parse(reqs[0].body).model, "Model Demo");
    assert.equal(app.errs.length, 0);
  } finally {
    app.w.close();
  }
});

test("nama model demo lama dimigrasi ke Model Demo", async () => {
  const old = "Model Demo (Uji Coba)";
  const app = bootApp({
    beforeParse(w) {
      w.localStorage.setItem(
        "aipocket.config.v1",
        JSON.stringify({
          curProvider: "demo",
          theme: "auto",
          providers: [
            {
              id: "demo",
              name: "Uji Coba",
              baseUrl: "/demo/v1",
              apiKey: "demo",
              chatModels: [old],
              imgModels: ["Gambar tidak tersedia di mode uji coba"],
              curChat: old,
              curImg: "Gambar tidak tersedia di mode uji coba",
            },
          ],
        })
      );
    },
  });
  try {
    await app.sleep(30);
    const { $, w } = app;
    assert.equal(w.eval("activeProvider().chatModels[0]"), "Model Demo");
    assert.equal(w.eval("activeProvider().curChat"), "Model Demo");
    assert.equal($("#chatModel").value, "Model Demo");
    const saved = JSON.parse(w.localStorage.getItem("aipocket.config.v1"));
    assert.equal(saved.providers[0].chatModels[0], "Model Demo");
  } finally {
    app.w.close();
  }
});

test("ganti Base URL dan API key sendiri menghilangkan peringatan uji coba", async () => {
  const reqs = [];
  const app = bootApp({
    fetch: (url, init) => mockOkFetch(url, init, reqs),
    beforeParse(w) {
      w.confirm = () => true;
    },
  });
  try {
    await app.sleep(30);
    const { $, click, setVal, sleep, w } = app;
    click("#btnSettings");
    setVal("#setBase", "https://api.contoh.id/v1");
    setVal("#setKey", "sk-user-sendiri");
    click("#btnSave");
    await sleep(30);

    assert.equal(w.eval("isDemoProvider(activeProvider())"), false);
    assert.equal($("#demoNoteChat").hidden, true);
    assert.equal($("#demoNoteRapat").hidden, true);

    setVal("#chatInput", "pakai api sendiri");
    click("#btnSend");
    await sleep(80);
    assert.equal(reqs.length, 1);
    assert.equal(reqs[0].url, "https://api.contoh.id/v1/chat/completions");
    assert.equal(reqs[0].auth, "Bearer sk-user-sendiri");
  } finally {
    app.w.close();
  }
});

test("pemberitahuan mode uji coba bisa ditutup dan tetap tertutup saat dibuka lagi", async () => {
  const app = bootApp();
  try {
    await app.sleep(20);
    const { $, click } = app;
    assert.equal($("#demoNoteChat").hidden, false);
    assert.equal($("#demoNoteImg").hidden, false);
    assert.equal($("#demoNoteRapat").hidden, false);
    click("#demoNoteChat [data-close-demo]");
    assert.equal($("#demoNoteChat").hidden, true);
    assert.equal($("#demoNoteImg").hidden, true);
    assert.equal($("#demoNoteRapat").hidden, true);
    assert.equal(app.w.localStorage.getItem("aipocket.demoDismissed.v1"), "1");
  } finally {
    app.w.close();
  }

  const again = bootApp({
    beforeParse(w) {
      w.localStorage.setItem("aipocket.demoDismissed.v1", "1");
    },
  });
  try {
    await again.sleep(20);
    assert.equal(again.$("#demoNoteChat").hidden, true);
    assert.equal(again.$("#demoNoteRapat").hidden, true);
  } finally {
    again.w.close();
  }
});

test("config pengguna lama tidak diganti mode uji coba", async () => {
  const app = bootApp({
    beforeParse(w) {
      w.localStorage.setItem(
        "aipocket.config.v1",
        JSON.stringify({
          providers: [
            {
              id: "p-lama",
              name: "Subgate",
              baseUrl: "https://ai-pocket.tail4e8cee.ts.net/proxy/v1",
              apiKey: "sk-lama",
              chatModels: ["subgate-auto"],
              imgModels: ["gpt-image-1"],
            },
          ],
          curProvider: "p-lama",
        })
      );
    },
  });
  try {
    await app.sleep(30);
    assert.equal(app.w.eval("activeProvider().name"), "Subgate");
    assert.equal(app.w.eval("isDemoProvider(activeProvider())"), false);
    assert.equal(app.$("#demoNoteChat").hidden, true);
    assert.equal(app.$("#demoNoteRapat").hidden, true);
  } finally {
    app.w.close();
  }
});
