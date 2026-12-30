import test from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

async function setup(fetch) {
  const app = bootApp({
    fetch,
    beforeParse(w) {
      w.confirm = () => true;
      w.prompt = () => "Nama baru";
    },
  });
  await app.sleep(30);
  app.click("#btnSettings");
  app.setVal("#setBase", "http://127.0.0.1:8765/v1");
  app.setVal("#setKey", "sk-test-123");
  app.click("#btnSave");
  await app.sleep(20);
  return app;
}

test("chat: balasan kosong dicoba ulang, lalu sukses (content array didukung)", async () => {
  let calls = 0;
  const app = await setup(async () => {
    calls++;
    if (calls === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { role: "assistant", content: "   " }, finish_reason: "stop" }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              role: "assistant",
              content: [{ type: "text", text: "Jawaban setelah retry" }],
            },
          },
        ],
      }),
    };
  });

  app.setVal("#chatInput", "halo");
  app.click("#btnSend");
  await app.sleep(750);
  assert.equal(calls, 2);
  assert.equal(app.w.eval("curSession().messages.at(-1).content"), "Jawaban setelah retry");
  assert.equal(app.errs.length, 0, app.errs.join("\n"));
  app.w.close();
});

test("chat: balasan kosong terus-menerus error menyebut finish_reason dan input dikembalikan", async () => {
  let calls = 0;
  const app = await setup(async () => {
    calls++;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { role: "assistant", content: "" }, finish_reason: "length" }],
      }),
    };
  });

  app.setVal("#chatInput", "halo");
  app.click("#btnSend");
  await app.sleep(750);
  assert.equal(calls, 2);
  assert.match(app.toastTxt(), /Respons kosong dari model \(finish_reason: length\)/);
  assert.equal(app.w.eval("curSession().messages.length"), 0);
  assert.equal(app.$("#chatInput").value, "halo");
  app.w.close();
});

test("chat: model mencoba tool_calls → retry dengan instruksi tanpa tool, lalu sukses", async () => {
  let calls = 0;
  const bodies = [];
  const app = await setup(async (_url, init) => {
    calls++;
    bodies.push(JSON.parse(init.body));
    if (calls === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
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
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { role: "assistant", content: "Jawaban teks biasa" } }],
      }),
    };
  });

  app.setVal("#chatInput", "cari berita");
  app.click("#btnSend");
  await app.sleep(750);
  assert.equal(calls, 2);
  assert.equal(
    bodies[0].messages.some((m) => m.role === "system"),
    false
  );
  assert.equal(bodies[1].messages[0].role, "system");
  assert.match(bodies[1].messages[0].content, /tidak punya tool/i);
  assert.equal(bodies[1].messages.at(-1).content, "cari berita");
  assert.equal(app.w.eval("curSession().messages.at(-1).content"), "Jawaban teks biasa");
  app.w.close();
});

test("chat: retry tool_calls mempertahankan System Prompt custom", async () => {
  let calls = 0;
  const bodies = [];
  const app = await setup(async (_url, init) => {
    calls++;
    bodies.push(JSON.parse(init.body));
    if (calls === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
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
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { role: "assistant", content: "Jawaban dengan persona" } }],
      }),
    };
  });

  app.click("#btnSettings");
  app.setVal("#setSys", "Kamu guru yang ringkas.");
  app.click("#btnSave");
  await app.sleep(20);

  app.setVal("#chatInput", "cari berita");
  app.click("#btnSend");
  await app.sleep(750);
  assert.equal(calls, 2);
  const systems = bodies[1].messages.filter((m) => m.role === "system");
  assert.equal(systems.length, 1);
  assert.match(systems[0].content, /^Kamu guru yang ringkas\./);
  assert.match(systems[0].content, /tidak punya tool/i);
  assert.equal(app.w.eval("curSession().messages.at(-1).content"), "Jawaban dengan persona");
  app.w.close();
});

test("chat: tool_calls terus-menerus error menyebut tool dan input dikembalikan", async () => {
  let calls = 0;
  const app = await setup(async () => {
    calls++;
    return {
      ok: true,
      status: 200,
      json: async () => ({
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
      }),
    };
  });

  app.setVal("#chatInput", "jalankan perintah");
  app.click("#btnSend");
  await app.sleep(750);
  assert.equal(calls, 2);
  assert.match(
    app.toastTxt(),
    /Model mencoba memanggil tool yang tidak didukung \(finish_reason: tool_calls\)/
  );
  assert.equal(app.w.eval("curSession().messages.length"), 0);
  assert.equal(app.$("#chatInput").value, "jalankan perintah");
  app.w.close();
});
