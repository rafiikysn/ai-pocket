import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { gunzipSync } from "node:zlib";
import http from "node:http";
import net from "node:net";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () =>
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        })
      );
    });
    req.on("error", reject);
    req.setTimeout(3000, () => req.destroy(new Error("timeout")));
  });
}

async function waitReady(base, proc) {
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error("server exited early");
    try {
      await get(base + "/__mtime");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  throw new Error("server tidak siap");
}

test("server: HTML gzip, aset ber-versi di-cache immutable, tanpa auto-reload", async () => {
  const port = await freePort();
  const proc = spawn("python3", ["dev-server.py", String(port)], {
    cwd: ROOT,
    env: {
      ...process.env,
      AIPOCKET_HOST: "127.0.0.1",
      AIPOCKET_NO_RELOAD: "1",
    },
    stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitReady(base, proc);

    const html = await get(base + "/", { "Accept-Encoding": "gzip" });
    assert.equal(html.status, 200);
    assert.equal(html.headers["content-encoding"], "gzip");
    assert.match(html.headers["cache-control"], /no-store/);
    const text = gunzipSync(html.body).toString("utf8");
    assert.match(text, /assets\/js\/chat\.js\?v=/);
    assert.doesNotMatch(text, /__mtime/);

    const assetPath = text.match(/src="(assets\/js\/rapat\.js\?v=[^"]+)"/)[1];
    const js = await get(`${base}/${assetPath}`, { "Accept-Encoding": "gzip" });
    assert.equal(js.headers["content-encoding"], "gzip");
    assert.match(js.headers["cache-control"], /immutable/);
    assert.match(gunzipSync(js.body).toString("utf8"), /chatMessageText/);

    const plain = await get(`${base}/assets/js/rapat.js`);
    assert.equal(plain.headers["content-encoding"], undefined);
    assert.match(plain.headers["cache-control"], /no-store/);
    assert.ok(plain.body.length > 50_000);
  } finally {
    proc.kill();
  }
});
