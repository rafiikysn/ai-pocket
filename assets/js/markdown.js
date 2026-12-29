"use strict";

/* ════════════════════════════════════════════════════════════
   RENDERER MARKDOWN (offline, tanpa library)
   - heading, list bertingkat, checklist, tabel GFM, blockquote, hr
   - kode blok (label bahasa), inline code
   - bold / italic / strike / link / URL mentah
   - delimiter rumus \(...\)  \[...\]  $...$  $$...$$ (lihat math.js)
   - blok think…/think (model reasoning) dilipat jadi <details>
   ════════════════════════════════════════════════════════════ */
function inlineMD(text) {
  const codes = [],
    maths = [],
    tags = [];
  let t = esc(text == null ? "" : text);

  // tag HTML ringan yang wajar dikeluarkan model (tanpa script/atribut)
  t = t.replace(/&lt;(\/?)(br|sub|sup)\s*\/?&gt;/gi, "<$1$2>");

  // delimitasi ganda akibat string JSON yang bocor: \\( ... \\)
  t = t.replace(/\\\\\(/g, "\\(").replace(/\\\\\)/g, "\\)");

  t = t.replace(/`([^`\n]+)`/g, (m, c) => {
    codes.push(c);
    return "\u0002" + (codes.length - 1) + "\u0002";
  });

  const stashMath = (m, inner) => {
    maths.push(inner);
    return "\u0003" + (maths.length - 1) + "\u0003";
  };
  t = t.replace(/\\\(([\s\S]*?)\\\)/g, (m, x) => stashMath(m, x));
  t = t.replace(/\\\[([\s\S]*?)\\\]/g, (m, x) => stashMath(m, x));
  t = t.replace(/\$\$([\s\S]*?)\$\$/g, (m, x) => stashMath(m, x));
  t = t.replace(
    /(^|[^\w\\$])\$(?!\s)([^$\n]*?[^\s\\])\$(?!\d)/g,
    (m, pre, x) => pre + stashMath(m, x)
  );

  // \ce{...} (mhchem) yang ditulis di luar mode math → tetap dirender (boleh ada {} bersarang utk muatan)
  t = t.replace(/\\ce\{((?:[^{}]|\{[^{}]*\})*)\}/g, (m, inner) => {
    maths.push("\\ce{" + inner + "}");
    return "\u0003" + (maths.length - 1) + "\u0003";
  });

  const anchor = (href, label) => {
    tags.push(
      '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + "</a>"
    );
    return "\u0004" + (tags.length - 1) + "\u0004";
  };
  t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, href) => anchor(href, label));
  t = t.replace(
    /(^|[\s(])(https?:\/\/[^\s<>")\]]+[^\s<>")\].,;:!?])/g,
    (m, pre, url) => pre + anchor(url, esc(url))
  );

  t = t
    .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
    .replace(/__(?=\S)([\s\S]*?\S)__/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*(?=\S)([^*\n]*?\S)\*/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])_(?=\S)([^_\n]*?\S)_(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");

  t = t.replace(/\u0004(\d+)\u0004/g, (m, i) => tags[+i]);
  t = t.replace(
    /\u0003(\d+)\u0003/g,
    (m, i) => '<span class="math">' + mathHTML(maths[+i]) + "</span>"
  );
  t = t.replace(/\u0002(\d+)\u0002/g, (m, i) => "<code>" + codes[+i] + "</code>");
  return t;
}

/* ── tabel ───────────────────────────────────────────────── */
function splitRow(line) {
  let s = line.trim();
  if (s[0] === "|") s = s.slice(1);
  if (s[s.length - 1] === "|") s = s.slice(0, -1);
  const cells = [];
  let cur = "",
    tick = false,
    mathEnd = null,
    dollar = false;
  for (let k = 0; k < s.length; k++) {
    const ch = s[k];
    // di dalam \( ... \) / \[ ... \] / $ ... $ : pipa bukan pemisah kolom
    if (mathEnd) {
      if (s.substr(k, mathEnd.length) === mathEnd) {
        cur += mathEnd;
        k += mathEnd.length - 1;
        mathEnd = null;
        continue;
      }
      cur += ch;
      continue;
    }
    if (dollar) {
      if (ch === "$" && s[k - 1] !== "\\") dollar = false;
      cur += ch;
      continue;
    }
    if (ch === "\\" && (s[k + 1] === "(" || s[k + 1] === "[")) {
      mathEnd = s[k + 1] === "(" ? "\\)" : "\\]";
      cur += ch + s[k + 1];
      k++;
      continue;
    }
    if (ch === "$") {
      dollar = true;
      cur += ch;
      continue;
    }
    if (ch === "\\" && s[k + 1] === "|") {
      cur += "|";
      k++;
      continue;
    }
    if (ch === "`") {
      tick = !tick;
      cur += ch;
      continue;
    }
    if (ch === "|" && !tick) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSep(line) {
  if (line.indexOf("-") < 0) return false;
  if (!/^\s*\|?[\s:|-]+\|?\s*$/.test(line)) return false;
  const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");
  return cells.length > 0 && cells.every((c) => /^\s*:?-{1,}:?\s*$/.test(c));
}

function renderTable(rows) {
  const head = rows[0],
    sep = rows[1];
  const aligns = sep.map((c) => {
    const c2 = c.trim();
    const l = c2.charAt(0) === ":",
      r = c2.charAt(c2.length - 1) === ":";
    return l && r ? "center" : r ? "right" : l ? "left" : "";
  });
  const n = head.length;
  const al = (k) => (aligns[k] ? ' style="text-align:' + aligns[k] + '"' : "");
  let h = '<div class="tblwrap"><table class="mdtbl"><thead><tr>';
  head.forEach((c, k) => {
    h += "<th" + al(k) + ">" + inlineMD(c) + "</th>";
  });
  h += "</tr></thead><tbody>";
  for (let r = 2; r < rows.length; r++) {
    h += "<tr>";
    for (let k = 0; k < n; k++)
      h += "<td" + al(k) + ">" + inlineMD(rows[r][k] != null ? rows[r][k] : "") + "</td>";
    h += "</tr>";
  }
  return h + "</tbody></table></div>";
}

/* ── list (ul/ol, bertingkat, checklist) ─────────────────── */
function renderList(rows) {
  let html = "";
  const stack = [];
  const closeTop = () => {
    const top = stack.pop();
    html += "</li></" + top.tag + ">";
  };
  rows.forEach((r) => {
    let text = r.text;
    if (/^\[[ xX]\]\s+/.test(text))
      text = (text[1].toLowerCase() === "x" ? "☑ " : "☐ ") + text.slice(4);
    const tag = r.ordered ? "ol" : "ul";
    while (stack.length && r.indent < stack[stack.length - 1].indent) closeTop();
    const top = stack[stack.length - 1];
    if (!top || r.indent > top.indent) {
      html += "<" + tag + ">";
      stack.push({ indent: r.indent, tag });
      html += "<li>" + inlineMD(text);
    } else if (top.tag !== tag) {
      closeTop();
      html += "<" + tag + ">";
      stack.push({ indent: r.indent, tag });
      html += "<li>" + inlineMD(text);
    } else {
      html += "</li><li>" + inlineMD(text);
    }
  });
  while (stack.length) closeTop();
  return html;
}

/* ── blok ────────────────────────────────────────────────── */
function renderMD(src) {
  const thinks = [];
  let s = String(src == null ? "" : src).replace(/\r\n?/g, "\n");

  // reasoning block dari model seperti DeepSeek-R1 → dilipat
  s = s.replace(/<think>([\s\S]*?)<\/think>/g, (m, inner) => {
    thinks.push(inner);
    return "\n\u0005" + (thinks.length - 1) + "\u0005\n";
  });
  s = s.replace(/<think>([\s\S]*)$/, (m, inner) => {
    thinks.push(inner);
    return "\n\u0005" + (thinks.length - 1) + "\u0005\n";
  });

  const lines = s.split("\n");
  let html = "",
    para = [];
  const flushPara = () => {
    if (!para.length) return;
    // satu blok paragraf diproses utuh supaya rumus \( ... \) yang terpotong baris tetap kebaca
    html += '<div class="mdp">' + inlineMD(para.join("\n")).replace(/\n/g, "<br>") + "</div>";
    para = [];
  };

  let i = 0;
  while (i < lines.length) {
    const ln = lines[i];

    // rumus display \; di dalam \begin{...} ... \end{...}
    const envStart = ln.match(
      /^\s*\\begin\{(equation\*?|align\*?|aligned|gather\*?|gathered|multline\*?|displaymath|math|eqnarray\*?)\s*\}/
    );
    if (envStart) {
      flushPara();
      const name = envStart[1];
      const endRe = new RegExp("^\\s*\\\\end\\{" + name.replace("*", "\\*") + "\\}\\s*$");
      const buf = [ln];
      i++;
      while (i < lines.length && !endRe.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        buf.push(lines[i]);
        i++;
      }
      html += '<div class="math mathdisp">' + mathHTML(buf.join("\n")) + "</div>";
      continue;
    }

    // blok reasoning
    const th = ln.match(/^\s*\u0005(\d+)\u0005\s*$/);
    if (th) {
      flushPara();
      html +=
        '<details class="think"><summary>Proses berpikir</summary>' +
        renderMD(thinks[+th[1]]) +
        "</details>";
      i++;
      continue;
    }

    // kode blok
    const fence = ln.match(/^\s*(```+|~~~+)\s*([\w+#.-]*)\s*$/);
    if (fence) {
      flushPara();
      const mark = fence[1].charAt(0),
        lang = fence[2] || "";
      const closeRe = mark === "`" ? /^\s*```/ : /^\s*~~~/;
      const buf = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      html +=
        '<div class="codewrap">' +
        (lang ? '<div class="codelang">' + esc(lang) + "</div>" : "") +
        "<pre><code>" +
        esc(buf.join("\n")) +
        "</code></pre></div>";
      continue;
    }

    // rumus display satu baris: $$...$$ atau \[...\]
    const dmath = ln.match(/^\s*(\$\$|\\\[)([\s\S]*?)(\$\$|\\\])\s*$/);
    if (dmath && dmath[2].trim()) {
      flushPara();
      html += '<div class="math mathdisp">' + mathHTML(dmath[2]) + "</div>";
      i++;
      continue;
    }
    // rumus display multi-baris
    if (/^\s*(\$\$|\\\[)\s*$/.test(ln)) {
      flushPara();
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*(\$\$|\\\])\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      html += '<div class="math mathdisp">' + mathHTML(buf.join("\n")) + "</div>";
      continue;
    }

    // tabel
    if (ln.indexOf("|") >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      flushPara();
      const rows = [splitRow(ln), splitRow(lines[i + 1])];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].indexOf("|") >= 0) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      html += renderTable(rows);
      continue;
    }

    // heading
    const h = ln.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      flushPara();
      const lv = Math.min(h[1].length + 2, 6);
      html += "<h" + lv + ' class="mdh">' + inlineMD(h[2]) + "</h" + lv + ">";
      i++;
      continue;
    }

    // garis pemisah
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(ln)) {
      flushPara();
      html += "<hr>";
      i++;
      continue;
    }

    // blockquote
    if (/^\s*>\s?/.test(ln)) {
      flushPara();
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      html += '<blockquote class="mdq">' + renderMD(buf.join("\n")) + "</blockquote>";
      continue;
    }

    // list
    const li0 = ln.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li0) {
      flushPara();
      const rows = [];
      while (i < lines.length) {
        const l = lines[i];
        if (!l.trim()) {
          if (i + 1 < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i + 1])) {
            i++;
            continue;
          }
          break;
        }
        const m = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m) {
          rows.push({
            indent: m[1].replace(/\t/g, "  ").length,
            ordered: /\d/.test(m[2]),
            text: m[3],
          });
          i++;
          continue;
        }
        if (rows.length && /^\s{2,}\S/.test(l)) {
          rows[rows.length - 1].text += " " + l.trim();
          i++;
          continue;
        }
        break;
      }
      html += renderList(rows);
      continue;
    }

    if (!ln.trim()) {
      flushPara();
      i++;
      continue;
    }
    para.push(ln);
    i++;
  }
  flushPara();
  return html;
}
