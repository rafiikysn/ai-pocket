import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

let app;
let calls;

before(async () => {
  calls = [];
  app = bootApp({
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      return { ok: true, json: async () => ({ data: [{ url: "https://cdn.example/img.png" }] }) };
    },
  });
  await app.sleep(20);
});

after(() => app.w.close());

test("safeImageSrc whitelist: https & data:image raster boleh, skema lain ditolak", () => {
  const { w } = app;
  const ok = [
    "https://blob.core.windows.net/x/img.png?sig=abc",
    "http://127.0.0.1:7860/out/img.png",
    "data:image/png;base64,iVBORw0KGgo=",
    "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    "data:image/webp;base64,UklGRg==",
  ];
  const bad = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "file:///etc/passwd",
    "//evil.test/img.png",
    "https://ok.test/a b.png",
    "",
    null,
    undefined,
  ];
  for (const u of ok) assert.notEqual(w.safeImageSrc(u), "", `harus lolos: ${u}`);
  for (const u of bad) assert.equal(w.safeImageSrc(u), "", `harus ditolak: ${u}`);
});

test("normalizeImageUrl: URL relatif di-resolve ke Base URL, bukan dibiarkan", () => {
  const { w } = app;
  w.eval('activeProvider().baseUrl = "http://127.0.0.1:7860/v1"');
  assert.equal(w.normalizeImageUrl("/out/img.png"), "http://127.0.0.1:7860/out/img.png");
  assert.equal(w.normalizeImageUrl("out/img.png"), "http://127.0.0.1:7860/v1/out/img.png");
  assert.equal(w.normalizeImageUrl("https://a.test/x.png"), "https://a.test/x.png");
  assert.equal(w.normalizeImageUrl("//cdn.test/x.png"), "https://cdn.test/x.png");
});

test("openExternal hanya http/https/blob dan pakai noopener,noreferrer", () => {
  const { w } = app;
  const opened = [];
  w.open = (url, target, features) => {
    opened.push({ url, target, features, opener: {} });
    return {
      set opener(_v) {
        this._cleared = true;
      },
    };
  };
  assert.equal(w.openExternal("javascript:alert(1)"), null);
  assert.equal(w.openExternal("data:text/html,<h1>x</h1>"), null);
  assert.equal(w.openExternal("file:///etc/passwd"), null);
  assert.equal(opened.length, 0);

  w.openExternal("https://example.com/a");
  assert.equal(opened.length, 1);
  assert.equal(opened[0].target, "_blank");
  assert.match(opened[0].features, /noopener/);
  assert.match(opened[0].features, /noreferrer/);
});

test("postImage menolak url gambar berbahaya dari server", async () => {
  const { w } = app;
  const evil = bootApp({
    fetch: async () => ({
      ok: true,
      json: async () => ({ data: [{ url: "javascript:alert(document.cookie)" }] }),
    }),
  });
  try {
    await assert.rejects(
      () => evil.w.postImage("http://localhost/v1/images/generations", { method: "POST" }),
      /tidak valid/
    );
  } finally {
    evil.w.close();
  }
  assert.ok(typeof w.postImage === "function");
});

test("maskSecrets menyembunyikan API key / bearer / token", () => {
  const { w } = app;
  const masked = w.maskSecrets(
    "Authorization: Bearer sk-live-ABCDEF123456 key=rahasia123 ?api_key=zzz9 token=abc sig=xyz"
  );
  for (const secret of ["rahasia123", "zzz9", "abc", "sk-live-ABCDEF123456"]) {
    assert.equal(masked.includes(secret), false, `bocor: ${secret}`);
  }
  assert.match(masked, /Bearer \*\*\*/);
  assert.match(masked, /key=\*\*\*/);
  assert.equal(w.maskSecrets("tidak ada rahasia di sini"), "tidak ada rahasia di sini");
});
