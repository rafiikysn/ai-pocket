"use strict";

function chatMessageText(msg) {
  if (!msg) return "";
  if (typeof msg.content === "string") return msg.content.trim();
  if (Array.isArray(msg.content)) {
    return msg.content
      .map((part) => {
        if (typeof part === "string") return part;
        return part && typeof part.text === "string" ? part.text : "";
      })
      .join("")
      .trim();
  }
  return "";
}

const CHAT_NO_TOOLS_NOTE =
  "Kamu tidak punya tool, fungsi, shell, atau akses file di percakapan ini. " +
  "Jangan memanggil tool/fungsi atau menulis tag tool call; jawab langsung dalam teks biasa.";

function chatMessagesNoTools(messages) {
  const next = messages.map((m) => ({ ...m }));
  if (next[0] && next[0].role === "system") {
    next[0].content = String(next[0].content || "") + "\n\n" + CHAT_NO_TOOLS_NOTE;
  } else {
    next.unshift({ role: "system", content: CHAT_NO_TOOLS_NOTE });
  }
  return next;
}

function chatToolCalled(choice) {
  const msg = choice && choice.message;
  return (
    (msg && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) ||
    (choice && (choice.finish_reason === "tool_calls" || choice.finish_reason === "function_call"))
  );
}

async function sendChat() {
  const sess = curSession();
  const sid = sess.id;
  const prov = activeProvider();
  if (busy.has(sid)) return;

  const text = chatInput.value.trim();
  if (!text && !pending.length) return;

  if (!prov.baseUrl) {
    toast("Base URL belum diatur. Buka Pengaturan.");
    return;
  }
  if (!prov.apiKey) {
    toast("API Key belum diatur. Buka Pengaturan.");
    return;
  }

  const msgs = sess.messages; // array milik sesi ini (bukan global chat)
  const isCurrent = () => sessions.includes(sess) && curId === sid;

  busy.add(sid);
  updateSendState();

  const atts = pending.slice();
  pending = [];
  renderAttbar();

  msgs.push({ role: "user", content: text, atts: atts });
  saveStore(sess);
  chatInput.value = "";
  autoGrow();
  renderChat();

  const messages = [];
  if (cfg.system.trim()) messages.push({ role: "system", content: cfg.system.trim() });
  msgs.slice(-40).forEach((m) => messages.push({ role: m.role, content: outgoingContent(m) }));

  const url = endpoint(prov.baseUrl, "/chat/completions");
  const t0 = performance.now();
  log(
    "chat",
    "→ " +
      prov.name +
      " · " +
      prov.curChat +
      " · " +
      messages.length +
      " pesan" +
      (atts.length ? " · " + atts.length + " lampiran" : "")
  );

  try {
    let content = "";
    let retryMessages = null;
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + prov.apiKey,
        },
        body: JSON.stringify({
          model: prov.curChat,
          messages: attempt > 0 && retryMessages ? retryMessages : messages,
        }),
      });

      if (!res.ok) throw new Error(await readError(res));

      let data;
      try {
        data = await res.json();
      } catch {
        throw new Error(
          "Respons bukan JSON valid — Base URL kemungkinan salah atau server bukan OpenAI-compatible."
        );
      }

      const choice = data && data.choices && data.choices[0];
      content = chatMessageText(choice && choice.message);
      if (!content && choice && typeof choice.text === "string") content = choice.text.trim();

      if (content) break;

      const em = data && data.error && (data.error.message || data.error);
      if (em) throw new Error(em);
      const finish =
        choice && choice.finish_reason ? " (finish_reason: " + choice.finish_reason + ")" : "";
      const toolCalled = chatToolCalled(choice);
      if (attempt === 0) {
        if (toolCalled) {
          retryMessages = chatMessagesNoTools(messages);
          log(
            "chat",
            "← 200 · model mencoba memanggil tool" + finish + " — coba ulang tanpa tool",
            "warn"
          );
        } else {
          log("chat", "← 200 · model balas kosong" + finish + " — coba ulang", "warn");
        }
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      throw new Error(
        (toolCalled
          ? "Model mencoba memanggil tool yang tidak didukung"
          : "Respons kosong dari model") +
          finish +
          ". Coba kirim ulang atau ganti model di Pengaturan."
      );
    }

    if (!sessions.includes(sess)) {
      toast("Sesi ini sudah dihapus — balasan dari server dibuang.");
      log("chat", "← balasan masuk tapi sesi sudah dihapus (dibuang)", "warn");
      return;
    }
    log(
      "chat",
      "← 200 · " + Math.round(performance.now() - t0) + " ms · " + content.length + " char"
    );
    msgs.push({ role: "assistant", content: content });
    saveStore(sess);
    if (isCurrent()) renderChat();
    else toast('Balasan masuk di sesi "' + (sess.title || "Sesi baru") + '".', "ok");
  } catch (err) {
    let msg = err && err.message ? err.message : String(err);
    if (err instanceof TypeError) {
      msg =
        "Tidak bisa terhubung ke server — cek Base URL, koneksi, atau CORS server. (" + url + ")";
    }
    // kirim gagal → tarik kembali pesan terakhir supaya bisa di-edit & dikirim ulang
    if (sessions.includes(sess)) {
      const last = msgs[msgs.length - 1];
      if (last && last.role === "user") {
        msgs.pop();
        saveStore(sess);
        if (isCurrent()) {
          renderChat();
          if (!chatInput.value.trim()) {
            chatInput.value = last.content || "";
            autoGrow();
          }
          if (last.atts && last.atts.length) {
            pending = last.atts.concat(pending);
            renderAttbar();
          }
        }
      }
    }
    toast("Error: " + msg);
    log("chat", "✖ " + msg, "err");
  } finally {
    busy.delete(sid);
    updateSendState();
    if (isCurrent()) renderChat();
  }
}

function retryLastAssistant() {
  const sess = curSession();
  if (!sess || busy.has(sess.id)) return;
  const msgs = sess.messages;
  const last = msgs[msgs.length - 1];
  if (!last || last.role !== "assistant") return;
  msgs.pop();
  const u = msgs[msgs.length - 1];
  if (!u || u.role !== "user") {
    saveStore(sess);
    renderChat();
    return;
  }
  msgs.pop();
  saveStore(sess);
  chatInput.value = u.content || "";
  pending = (u.atts || []).concat(pending);
  renderAttbar();
  autoGrow();
  updateSendState();
  renderChat();
  sendChat();
}

btnSend.addEventListener("click", sendChat);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendChat();
  }
});
