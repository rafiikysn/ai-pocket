import test from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

const IMG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function bootWithImage() {
  return bootApp({
    beforeParse(w) {
      w.localStorage.setItem(
        "aipocket.sessions.v2",
        JSON.stringify({
          currentId: "s1",
          sessions: [
            {
              id: "s1",
              title: "Gambar",
              createdAt: 1,
              updatedAt: 2,
              messages: [
                {
                  role: "user",
                  content: "lihat screenshot ini",
                  atts: [{ kind: "image", name: "foto.png", url: IMG }],
                },
                { role: "assistant", content: "Oke, sudah saya lihat." },
              ],
            },
          ],
        })
      );
    },
  });
}

test("chat: gambar terkirim bisa dibuka di lightbox, tutup via Esc / klik", async () => {
  const a = bootWithImage();
  await a.sleep(30);
  const { $, d, w } = a;

  const im = $("#msgs .uimg");
  assert.ok(im, "gambar user harus ter-render di riwayat");
  assert.equal(im.getAttribute("role"), "button");
  assert.equal($("#imgLightbox"), null, "lightbox belum dibuat sebelum diklik");

  a.click("#msgs .uimg");
  const box = $("#imgLightbox");
  assert.ok(box);
  assert.equal(box.classList.contains("on"), true);
  assert.equal(box.querySelector(".lbimg").getAttribute("src"), IMG);
  assert.equal(d.body.classList.contains("lb-open"), true);

  // tombol tutup
  a.click("#imgLightbox .lbclose");
  assert.equal(box.classList.contains("on"), false);
  assert.equal(d.body.classList.contains("lb-open"), false);

  // buka lagi lewat keyboard (Enter), tutup via Esc
  im.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  assert.equal(box.classList.contains("on"), true);
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(box.classList.contains("on"), false);

  // buka lagi, klik backdrop menutup
  a.click("#msgs .uimg");
  assert.equal(box.classList.contains("on"), true);
  box.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.equal(box.classList.contains("on"), false);

  assert.equal(a.errs.length, 0, a.errs.join("\n"));
  w.close();
});
