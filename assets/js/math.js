"use strict";

/* ════════════════════════════════════════════════════════════
   RENDERER RUMUS (LaTeX ringan + kimia mhchem) — offline
   - simbol, operator, fungsi, aksen, font (\mathbf, \mathbb, ...)
   - pecahan, akar, pangkat, sub/sup, binom, overline/underline, boxed
   - lingkungan: matrix/pmatrix/bmatrix/vmatrix, cases, aligned/align*,
     gathered, equation*, array
   - \ce{...} untuk reaksi kimia (butuh esc() dari dom.js)
   ════════════════════════════════════════════════════════════ */
/* ── LaTeX ringan → HTML ─────────────────────────────────── */
const TEX_SYM = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  omicron: "ο",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  times: "×",
  div: "÷",
  cdot: "·",
  pm: "±",
  mp: "∓",
  ast: "∗",
  star: "⋆",
  circ: "∘",
  bullet: "•",
  oplus: "⊕",
  ominus: "⊖",
  otimes: "⊗",
  odot: "⊙",
  le: "≤",
  leq: "≤",
  leqslant: "≤",
  ge: "≥",
  geq: "≥",
  geqslant: "≥",
  ne: "≠",
  neq: "≠",
  approx: "≈",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  equiv: "≡",
  propto: "∝",
  ll: "≪",
  gg: "≫",
  prec: "≺",
  succ: "≻",
  asymp: "≍",
  doteq: "≐",
  in: "∈",
  notin: "∉",
  ni: "∋",
  subset: "⊂",
  subseteq: "⊆",
  supset: "⊃",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  emptyset: "∅",
  varnothing: "∅",
  setminus: "∖",
  forall: "∀",
  exists: "∃",
  nexists: "∄",
  neg: "¬",
  lnot: "¬",
  land: "∧",
  wedge: "∧",
  lor: "∨",
  vee: "∨",
  implies: "⟹",
  impliedby: "⟸",
  iff: "⟺",
  to: "→",
  rightarrow: "→",
  longrightarrow: "⟶",
  leftarrow: "←",
  longleftarrow: "⟵",
  gets: "←",
  leftrightarrow: "↔",
  longleftrightarrow: "⟷",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  rightleftharpoons: "⇌",
  mapsto: "↦",
  uparrow: "↑",
  downarrow: "↓",
  updownarrow: "↕",
  nearrow: "↗",
  searrow: "↘",
  partial: "∂",
  nabla: "∇",
  infty: "∞",
  sum: "∑",
  prod: "∏",
  int: "∫",
  iint: "∬",
  iiint: "∭",
  oint: "∮",
  bigcup: "⋃",
  bigcap: "⋂",
  angle: "∠",
  perp: "⊥",
  parallel: "∥",
  triangle: "△",
  square: "□",
  therefore: "∴",
  because: "∵",
  ldots: "…",
  dots: "…",
  cdots: "⋯",
  vdots: "⋮",
  ddots: "⋱",
  ddots: "⋱",
  prime: "′",
  degree: "°",
  deg: "°",
  ell: "ℓ",
  hbar: "ℏ",
  aleph: "ℵ",
  Re: "ℜ",
  Im: "ℑ",
  wp: "℘",
  mid: "|",
  vert: "|",
  Vert: "‖",
  langle: "⟨",
  rangle: "⟩",
  lbrace: "{",
  rbrace: "}",
  lbrack: "[",
  rbrack: "]",
  lceil: "⌈",
  rceil: "⌉",
  lfloor: "⌊",
  rfloor: "⌋",
  checkmark: "✓",
  bigcirc: "◯",
  dagger: "†",
  ddagger: "‡",
  S: "§",
  P: "¶",
  copyright: "©",
};
const TEX_FONT_UP = [
  "mathrm",
  "text",
  "textup",
  "textrm",
  "textnormal",
  "textsf",
  "operatorname",
  "mathsf",
  "mathtt",
  "rm",
  "mathnormal",
  "textrm",
];
const TEX_FONT_B = ["mathbf", "textbf", "bf", "boldsymbol", "bm"];
const TEX_FONT_I = ["mathit", "textit", "it", "emph"];
const TEX_BB = {
  A: "𝔸",
  B: "𝔹",
  C: "ℂ",
  D: "𝔻",
  E: "𝔼",
  F: "𝔽",
  G: "𝔾",
  H: "ℍ",
  I: "𝕀",
  J: "𝕁",
  K: "𝕂",
  L: "𝕃",
  M: "𝕄",
  N: "ℕ",
  O: "𝕆",
  P: "ℙ",
  Q: "ℚ",
  R: "ℝ",
  S: "𝕊",
  T: "𝕋",
  U: "𝕌",
  V: "𝕍",
  W: "𝕎",
  X: "𝕏",
  Y: "𝕐",
  Z: "ℤ",
};
const TEX_CAL = {
  A: "𝒜",
  B: "ℬ",
  C: "𝒞",
  D: "𝒟",
  E: "ℰ",
  F: "ℱ",
  G: "𝒢",
  H: "ℋ",
  I: "ℐ",
  J: "𝒥",
  K: "𝒦",
  L: "ℒ",
  M: "ℳ",
  N: "𝒩",
  O: "𝒪",
  P: "𝒫",
  Q: "𝒬",
  R: "ℛ",
  S: "𝒮",
  T: "𝒯",
  U: "𝒰",
  V: "𝒱",
  W: "𝒲",
  X: "𝒳",
  Y: "𝒴",
  Z: "𝒵",
};
const TEX_FRAK = {
  A: "𝔄",
  B: "𝔅",
  C: "ℭ",
  D: "𝔇",
  E: "𝔈",
  F: "𝔉",
  G: "𝔊",
  H: "ℌ",
  I: "ℑ",
  J: "𝔍",
  K: "𝔎",
  L: "𝔏",
  M: "𝔐",
  N: "𝔑",
  O: "𝔒",
  P: "𝔓",
  Q: "𝔔",
  R: "ℜ",
  S: "𝔖",
  T: "𝔗",
  U: "𝔘",
  V: "𝔙",
  W: "𝔚",
  X: "𝔛",
  Y: "𝔜",
  Z: "ℨ",
};
const TEX_FUNCS = [
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "coth",
  "log",
  "ln",
  "lg",
  "exp",
  "lim",
  "limsup",
  "liminf",
  "max",
  "min",
  "sup",
  "inf",
  "det",
  "gcd",
  "deg",
  "dim",
  "ker",
  "hom",
  "arg",
  "Pr",
  "mod",
  "bmod",
];
const TEX_ACCENT = {
  hat: "\u0302",
  widehat: "\u0302",
  tilde: "\u0303",
  widetilde: "\u0303",
  dot: "\u0307",
  ddot: "\u0308",
  vec: "\u20d7",
  check: "\u030c",
  breve: "\u0306",
  acute: "\u0301",
  grave: "\u0300",
  mathring: "\u030a",
};
const TEX_MATRIX_DELIM = {
  pmatrix: ["(", ")"],
  bmatrix: ["[", "]"],
  Bmatrix: ["{", "}"],
  vmatrix: ["|", "|"],
  Vmatrix: ["‖", "‖"],
  matrix: ["", ""],
  smallmatrix: ["", ""],
  array: ["", ""],
};

/* Pecah isi environment: mode "row" (\\), mode "cell" (&) — hanya di level kurung 0 */
function texSplit(body, mode) {
  const out = [];
  let cur = "",
    depth = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "\\") {
      const nx = body[i + 1];
      if (mode === "row" && nx === "\\" && depth === 0) {
        out.push(cur);
        cur = "";
        i++;
        continue;
      }
      cur += ch;
      if (nx != null && !/[a-zA-Z]/.test(nx)) {
        cur += nx;
        i++;
      }
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (mode === "cell" && ch === "&" && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function mathHTML(tex) {
  // teks sudah di-escape oleh inlineMD → kembalikan dulu supaya & < > bisa diproses
  // (split sel environment pakai &, lalu di-escape lagi saat dirender)
  tex = String(tex == null ? "" : tex)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
  function parse(input) {
    const s = String(input == null ? "" : input);
    let i = 0,
      out = "";

    function group() {
      // { ... } kurung seimbang
      if (s[i] !== "{") return "";
      let d = 0,
        j = i;
      for (; j < s.length; j++) {
        if (s[j] === "\\") {
          j++;
          continue;
        }
        if (s[j] === "{") d++;
        else if (s[j] === "}") {
          d--;
          if (!d) break;
        }
      }
      const inner = s.slice(i + 1, j);
      i = j + 1;
      return inner;
    }
    function arg() {
      // {..} atau satu token
      while (s[i] === " ") i++;
      if (s[i] === "{") return group();
      if (s[i] === "\\") {
        const m = /^\\([a-zA-Z]+|[\s\S])/.exec(s.slice(i));
        i += m[0].length;
        return m[0];
      }
      const c = s[i] || "";
      i += c ? 1 : 0;
      return c;
    }
    function delim() {
      // pembatas setelah \left / \right
      while (s[i] === " ") i++;
      if (!s[i]) return "";
      if (s[i] === "\\") {
        const m = /^\\([a-zA-Z]+|[\s\S])/.exec(s.slice(i));
        i += m[0].length;
        const d = TEX_SYM[m[1]];
        return d || (m[1] === "." ? "" : m[1]);
      }
      const c = s[i];
      i++;
      return c === "." ? "" : c;
    }
    function envCols(env) {
      // {ccc} setelah \begin{array}
      while (s[i] === " ") i++;
      if (s[i] !== "{") return;
      const spec = group(); // abaikan spesifikasi kolom, cukup buang
      void spec;
    }

    function renderEnv(env, body) {
      const name = env.replace(/\*$/, "");
      const rows = texSplit(body, "row");
      const isMatrix =
        Object.prototype.hasOwnProperty.call(TEX_MATRIX_DELIM, name) || name === "cases";

      if (isMatrix) {
        const dl = name === "cases" ? ["{", ""] : TEX_MATRIX_DELIM[name] || ["", ""];
        let h = '<span class="mwrap">';
        if (dl[0]) h += '<span class="mdel">' + esc(dl[0]) + "</span>";
        h += '<span class="mtable">';
        rows.forEach((r) => {
          h +=
            '<span class="mrow">' +
            texSplit(r, "cell")
              .map((c) => '<span class="mcell">' + parse(c) + "</span>")
              .join("") +
            "</span>";
        });
        h += "</span>";
        if (dl[1]) h += '<span class="mdel">' + esc(dl[1]) + "</span>";
        return h + "</span>";
      }

      if (
        [
          "aligned",
          "align",
          "alignat",
          "split",
          "eqnarray",
          "gathered",
          "gather",
          "multline",
        ].indexOf(name) >= 0
      ) {
        let h = '<span class="mtable malign">';
        rows.forEach((r) => {
          h +=
            '<span class="mrow">' +
            texSplit(r, "cell")
              .map(
                (c, k) =>
                  '<span class="mcell ' + (k % 2 === 0 ? "mr" : "ml") + '">' + parse(c) + "</span>"
              )
              .join("") +
            "</span>";
        });
        return h + "</span>";
      }

      // equation / displaymath / math / lainnya → susun per baris
      return rows.map((r) => parse(r)).join("<br>");
    }

    while (i < s.length) {
      const c = s[i];
      if (c === "}") {
        i++;
        break;
      }
      if (c === "{") {
        out += parse(group());
        continue;
      }

      if (c === "\\") {
        const m = /^\\([a-zA-Z]+|[\s\S])/.exec(s.slice(i));
        if (!m) break;
        const cmd = m[1];
        i += m[0].length;

        if (cmd === "\\") {
          out += "<br>";
          continue;
        }

        // ── environment: \begin{matrix} ... \end{matrix}
        if (cmd === "begin") {
          const env = group().trim();
          if (env === "array") envCols(env);
          const rest = s.slice(i);
          const re = /\\begin\{([a-zA-Z*]+)\}|\\end\{([a-zA-Z*]+)\}/g;
          let depth = 1,
            mm,
            endIdx = -1,
            endLen = 0;
          while ((mm = re.exec(rest))) {
            if (mm[1]) depth++;
            else {
              depth--;
              if (!depth) {
                endIdx = mm.index;
                endLen = mm[0].length;
                break;
              }
            }
          }
          if (endIdx < 0) {
            out += parse(rest);
            i = s.length;
            break;
          }
          const body = rest.slice(0, endIdx);
          i += endIdx + endLen;
          out += renderEnv(env, body);
          continue;
        }
        if (cmd === "end") {
          group();
          continue;
        }

        if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac" || cmd === "cfrac") {
          const a = arg(),
            b = arg();
          out +=
            '<span class="frc"><span class="fnum">' +
            parse(a) +
            '</span><span class="fden">' +
            parse(b) +
            "</span></span>";
          continue;
        }
        if (cmd === "binom" || cmd === "dbinom" || cmd === "tbinom") {
          const a = arg(),
            b = arg();
          out +=
            '(<span class="binom"><span>' +
            parse(a) +
            "</span><span>" +
            parse(b) +
            "</span></span>)";
          continue;
        }
        if (cmd === "sqrt") {
          let deg = "";
          if (s[i] === "[") {
            const j = s.indexOf("]", i);
            if (j > 0) {
              deg = s.slice(i + 1, j);
              i = j + 1;
            }
          }
          const a = arg();
          out +=
            '<span class="sqt">' +
            (deg ? "<sup>" + parse(deg) + "</sup>" : "") +
            '√<span class="srad">' +
            parse(a) +
            "</span></span>";
          continue;
        }
        if (cmd === "left" || cmd === "right") {
          const d = delim();
          if (d) out += '<span class="mdel">' + esc(d) + "</span>";
          continue;
        }
        if (
          cmd === "big" ||
          cmd === "Big" ||
          cmd === "bigg" ||
          cmd === "Bigg" ||
          cmd === "bigl" ||
          cmd === "bigr" ||
          cmd === "Bigl" ||
          cmd === "Bigr" ||
          cmd === "displaystyle" ||
          cmd === "textstyle" ||
          cmd === "limits" ||
          cmd === "nolimits" ||
          cmd === "mathstrut" ||
          cmd === "strut"
        )
          continue;

        if (cmd === "mathbb" || cmd === "mathcal" || cmd === "mathscr" || cmd === "mathfrak") {
          const map = cmd === "mathbb" ? TEX_BB : cmd === "mathfrak" ? TEX_FRAK : TEX_CAL;
          const raw = arg();
          let res = "";
          for (const ch of raw) res += map[ch] || ch;
          out += res;
          continue;
        }
        if (cmd === "ce" || cmd === "pu") {
          out += chemHTML(arg());
          continue;
        }
        if (TEX_FONT_UP.indexOf(cmd) >= 0) {
          out += parse(arg());
          continue;
        }
        if (TEX_FONT_B.indexOf(cmd) >= 0) {
          out += "<b>" + parse(arg()) + "</b>";
          continue;
        }
        if (TEX_FONT_I.indexOf(cmd) >= 0) {
          out += "<i>" + parse(arg()) + "</i>";
          continue;
        }

        if (cmd === "overline" || cmd === "bar") {
          out += '<span class="ovl">' + parse(arg()) + "</span>";
          continue;
        }
        if (cmd === "underline") {
          out += '<span class="unl">' + parse(arg()) + "</span>";
          continue;
        }
        if (cmd === "boxed" || cmd === "fbox") {
          out += '<span class="boxed">' + parse(arg()) + "</span>";
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(TEX_ACCENT, cmd)) {
          out += '<span class="acc">' + parse(arg()) + TEX_ACCENT[cmd] + "</span>";
          continue;
        }
        if (cmd === "textcolor" || cmd === "color") {
          arg();
          if (cmd === "textcolor") out += parse(arg());
          continue;
        }
        if (cmd === "operatorname" || cmd === "operatorname*") {
          out += '<span class="mop">' + parse(arg()) + "</span>";
          continue;
        }
        if (TEX_FUNCS.indexOf(cmd) >= 0) {
          out += '<span class="mop">' + cmd + "</span>";
          continue;
        }
        if (cmd === "pmod") {
          out += ' <span class="mop">(mod</span> ' + parse(arg()) + ")";
          continue;
        }
        if (cmd === "bmod") {
          out += ' <span class="mop">mod</span> ';
          continue;
        }
        if (cmd === "hspace" || cmd === "hspace*" || cmd === "kern" || cmd === "mkern") {
          arg();
          out += " ";
          continue;
        }
        if (cmd === "phantom" || cmd === "hphantom" || cmd === "vphantom") {
          arg();
          continue;
        }
        if (cmd === "quad" || cmd === "qquad" || cmd === "enspace") {
          out += "  ";
          continue;
        }
        if (cmd === " " || cmd === "," || cmd === ";" || cmd === ":" || cmd === "!") continue;
        if ("%&#_{}$".indexOf(cmd) >= 0) {
          out += esc(cmd);
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(TEX_SYM, cmd)) {
          out += TEX_SYM[cmd];
          continue;
        }
        if (/^[a-zA-Z]+$/.test(cmd)) {
          out += cmd;
          continue;
        } // perintah tak dikenal → namanya saja
        out += esc(cmd);
        continue;
      }

      if (c === "^" || c === "_") {
        // superskrip / subskrip
        i++;
        const a = arg();
        const tag = c === "^" ? "sup" : "sub";
        out += "<" + tag + ">" + parse(a) + "</" + tag + ">";
        continue;
      }
      if (c === "&" || c === "~") {
        i++;
        out += " ";
        continue;
      }
      if (c === "\n" || c === "\r" || c === "\t") {
        i++;
        continue;
      }
      out += esc(c);
      i++;
    }
    return out;
  }
  return parse(tex);
}

/* Kimia ringan (\ce{H2SO4}, \ce{2H2 + O2 -> 2H2O}) */
function chemHTML(src) {
  let t = String(src || "");
  t = t
    .replace(/<->|\\leftrightarrow|\\rightleftharpoons|<=>/g, "⇌")
    .replace(/->|\\rightarrow|\\to/g, "→")
    .replace(/<-|\\leftarrow/g, "←")
    .replace(/=>|\\Rightarrow/g, "⇒");
  let out = "";
  let k = 0;
  while (k < t.length) {
    const ch = t[k];
    // elemen: huruf besar (+ huruf kecil kecil opsional) lalu angka → subskrip
    if (/[A-Za-z]/.test(ch)) {
      let j = k + 1;
      if (/[A-Z]/.test(ch)) while (j < t.length && /[a-z]/.test(t[j])) j++;
      else while (j < t.length && /[a-z]/.test(t[j])) j++;
      const sym = t.slice(k, j);
      let d = j;
      while (d < t.length && /[0-9]/.test(t[d])) d++;
      const num = t.slice(j, d);
      out += esc(sym) + (num ? "<sub>" + num + "</sub>" : "");
      k = d;
      continue;
    }
    if (ch === "^") {
      // muatan
      let j = k + 1,
        charge = "";
      if (t[j] === "{") {
        const e = t.indexOf("}", j);
        charge = t.slice(j + 1, e);
        j = e + 1;
      } else {
        while (j < t.length && /[0-9+-]/.test(t[j])) {
          charge += t[j];
          j++;
        }
      }
      out += "<sup>" + esc(charge) + "</sup>";
      k = j;
      continue;
    }
    if (/[0-9]/.test(ch) && /[\)\]]/.test(t[k - 1] || "")) {
      // H2O)2 → subskrip
      let j = k;
      while (j < t.length && /[0-9]/.test(t[j])) j++;
      out += "<sub>" + t.slice(k, j) + "</sub>";
      k = j;
      continue;
    }
    out += esc(ch);
    k++;
  }
  return out;
}
/* ── format inline ───────────────────────────────────────── */
