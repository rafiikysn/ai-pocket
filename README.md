# AI Pocket

Chat AI + generator gambar **OpenAI-compatible** dalam satu halaman web statis, dioptimalkan untuk browser HP.
Tanpa framework, tanpa CDN, tanpa build step — cukup HTML, CSS, dan JavaScript biasa.

API key disimpan **hanya di browser pengguna** (localStorage). Proyek ini tidak punya backend dan tidak pernah
mengirim key ke mana pun selain endpoint yang diisi pengguna sendiri.

## Fitur

- **Chat multi-sesi** — riwayat tersimpan lokal, judul otomatis, ganti nama, hapus, drawer sesi dengan grup waktu.
- **Renderer lengkap tanpa library**
  - Markdown: heading, list bertingkat, checklist, tabel GFM, blockquote, hr, kode blok dengan label bahasa,
    bold/italic/strike/link, URL mentah.
  - LaTeX ringan: `\(...\)`, `\[...\]`, `$...$`, `$$...$$`; pecahan, akar, pangkat, sub/sup, matriks, `cases`,
    `aligned`, simbol, aksen, operator (lim/sum/int), `\ce{...}` untuk kimia.
  - Blok reasoning model (`think` … `/think`) dilipat otomatis.
  - Semua HTML dari model di-escape; URL hanya `http(s)` atau `data:image` raster.
- **Rapat multi-agent ala chat grup** — beberapa AI (provider & model bisa beda per agent) saling menanggapi
  selama 1–3 putaran dengan pemisah per putaran, lalu juri menyimpulkan keputusan akhir dengan alasan,
  perbedaan pendapat, sumber yang dipakai, dan klaim tanpa sumber. User bisa ikut nimbrung kapan saja lewat
  composer: pesan dibaca agent di giliran berikutnya, URL yang ditempel otomatis jadi sumber `[S#]` baru,
  dan pesan setelah rapat selesai memicu putaran lanjutan + pembaruan keputusan juri. Respons non-streaming,
  bisa dihentikan, sesi rapat punya drawer (pindah, ganti nama, hapus), riwayat tersimpan lokal (20 terakhir).
- **Sumber & sitasi** — sumber manual (tempel teks atau `judul | URL | catatan`) dan opsional pencarian web
  lewat Tavily API Key. Sumber diberi nomor `[S1]`, `[S2]`, …, ditampilkan judul + URL + cuplikan, dan
  sitasi di jawaban bisa diklik untuk membuka URL aslinya. Prompt melarang mengarang sumber; sitasi yang
  tidak ada di daftar ditandai merah "tidak dikenal".
- **Bikin Gambar** — text-to-image & edit/referensi gambar, ukuran preset + custom (`64–4096` px per sisi),
  format output PNG/JPEG/WebP, fallback konversi saat download.
- **Lampiran chat** — gambar & file teks (dipotong otomatis), draft tetap ada saat pindah sesi.
- **Tema Auto / Gelap / Terang** — Auto mengikuti pengaturan gelap-terang HP secara langsung; pilihan
  tersimpan dan dipasang sebelum halaman dilukis (tanpa kedipan tema).
- **Banyak provider** — simpan beberapa Base URL + API key sekaligus (mis. OpenAI, OpenRouter, server lokal).
  Tiap provider punya nama, Base URL, API key, daftar model chat & gambar, dan pilihan model sendiri; ganti
  provider aktif lewat dropdown di Pengaturan. Permintaan selalu dikirim ke provider aktif saja.
- **Pengaturan bertab** — Umum (tema, fitur, system prompt), Provider (koneksi & model), Rapat (tab
  Rapat, Tavily key, default agent/putaran), dan Log. Tombol Simpan menempel di footer.
- **Log debug** — ring buffer 150 entri di Pengaturan (metadata saja, rahasia dimasking), tombol Salin & Hapus.
- **Dev server** — auto-reload saat file berubah, bisa dibuka dari HP di Wi-Fi yang sama.

## Struktur proyek

```
.
├── index.html                  # struktur halaman saja (tanpa CSS/JS inline)
├── assets/
│   ├── css/
│   │   ├── base.css            # variabel tema, reset, kontrol form
│   │   ├── layout.css          # top bar, view, composer, nav, toast
│   │   ├── chat.css            # bubble chat, markdown, tabel, kode
│   │   ├── math.css            # tampilan rumus (pecahan, matriks, aksen, ...)
│   │   └── components.css      # tab gambar, settings sheet, drawer, sheet aksi, lampiran
│   └── js/                     # script klasik, dimuat berurutan (defer) — urutan = dependensi
│       ├── theme.js            # Auto/Gelap/Terang, dipasang di <head> sebelum render
│       ├── config.js           # konstanta, daftar provider, state (cfg/sessions), localStorage
│       ├── dom.js              # helper DOM ($, el, toast, esc)
│       ├── log.js              # log debug, masking rahasia, util URL/error
│       ├── math.js             # renderer LaTeX + kimia
│       ├── markdown.js         # parser markdown & blok think
│       ├── navigation.js       # tab & feature flag
│       ├── settings.js         # settings sheet + log viewer
│       ├── chat.js             # state chat, lampiran, render bubble
│       ├── sessions.js         # drawer sesi, rename, hapus, switch
│       ├── composer.js         # kirim chat (fetch /chat/completions)
│       ├── image.js            # bikin gambar, validasi URL, konversi format
│       ├── rapat.js            # rapat multi-agent, sumber/sitasi, riwayat
│       └── main.js             # inisialisasi + error handler global
├── tests/                      # uji jsdom (node:test)
├── dev-server.py               # server lokal stdlib + auto-reload
├── package.json
├── LICENSE                     # MIT
└── README.md
```

Semua JavaScript memakai `"use strict"` dan berbagi scope global yang sama (script klasik). Urutan `<script defer>`
di `index.html` adalah urutan dependensi — jangan diacak tanpa memeriksa rujukan antar-file.

## Menjalankan lokal

Butuh Python 3 (stdlib saja):

```bash
python3 dev-server.py          # default port 8080
# buka http://127.0.0.1:8080/
```

Atau server statis lain:

```bash
npx serve .                    # atau: python3 -m http.server 8080
```

Lalu buka Pengaturan → pilih/tambah provider, isi Base URL (mis. `https://api.openai.com/v1`), API key, pilih model → Simpan.

## Deploy ke Vercel

Situs ini murni statis, tidak perlu build command:

1. Import repo ini di Vercel.
2. Framework preset: **Other**; Build Command kosong; Output Directory: `.` (root).
3. Jangan menambahkan environment variable berisi API key. Key adalah milik pengunjung masing-masing.

Tidak perlu `vercel.json`. Kalau mau hardening tambahan, CSP bisa dipasang lewat header dengan
`connect-src *` (karena Base URL ditentukan pengguna) dan `img-src https: data: blob:`.

## Privasi & keamanan (BYOK)

- **Tidak ada server API.** Permintaan `fetch` dikirim langsung dari browser ke Base URL yang diisi pengguna.
- API key, riwayat chat/rapat, dan pengaturan tersimpan di `localStorage` perangkat pengguna
  (`aipocket.config.v1`, `aipocket.sessions.v2`, `aipocket.logs.v1`, `aipocket.rapat.v1`).
- Kalau Tavily API Key diisi dan "Cari sumber web" aktif, topik + pertanyaan rapat dikirim ke
  `https://api.tavily.com/search` (tanpa API key provider). Tanpa key, pencarian web dilewati.
- Log debug hanya metadata; `maskSecrets()` menyamarkan pola `sk-…`, `Bearer …`, `key=…`, `token=…`.
- URL gambar dari respons server divalidasi (`safeImageSrc`): hanya `http(s)` atau `data:image/(png|jpeg|webp|gif|avif|bmp);base64`.
- Tautan eksternal dibuka dengan `noopener,noreferrer`.
- Jangan pernah menaruh API key di kode, `.env`, atau serverless function publik — itu bisa dikuras orang lain.

Detail pelaporan kerentanan ada di [SECURITY.md](SECURITY.md).

## Pengembangan

```bash
npm install
npm test              # node --test tests/*.test.mjs (jsdom)
npm run format        # prettier --write .
npm run format:check  # cek format
```

Tes berjalan di jsdom tanpa jaringan: `tests/helpers/app.mjs` meng-inline seluruh CSS/JS dari `index.html`
lalu mem-boot aplikasi, dengan `fetch` dimock.

## Proxy untuk provider yang menolak CORS/CSRF

Frontend tetap 100% statis; proxy hanya lapisan tambahan supaya browser bisa memakai provider yang menolak
origin aplikasi (mis. Subgate yang membalas `403` pada preflight `OPTIONS`). `dev-server.py` sudah menyertakan
proxy opsional:

```bash
python3 dev-server.py 8080
# proxy: /proxy/v1 -> https://subgate.web.id/v1 (default upstream)
```

Di Pengaturan → Provider, isi Base URL dengan alamat proxy dari perangkat yang dipakai:

- di PC yang sama: `http://127.0.0.1:8080/proxy/v1`
- dari HP di Wi-Fi yang sama: `http://<ip-pc>:8080/proxy/v1` (lihat baris `HP/LAN` saat dev-server start)

API key tetap disimpan di browser dan dikirim sebagai header `Authorization`; proxy hanya meneruskan ke
upstream tetap (`AIPOCKET_PROXY_TARGET`, default `https://subgate.web.id`), tidak menyimpan/mencatat key atau
body, dan menambahkan header CORS untuk WebView. Untuk upstream lain, jalankan dengan env tersebut. Proxy ini
untuk jaringan lokal/tepercaya — jangan diekspos ke internet tanpa autentikasi/rate limit. Kalau frontend
dihosting statis di tempat lain, siapkan proxy kecil dengan perilaku yang sama di depan provider.

### VPS sendiri + HTTPS (Caddy)

Kalau punya VPS dan domain, frontend statis dan proxy bisa dijalankan sekaligus di VPS itu tanpa Vercel
dan tanpa Cloudflare:

1. Arahkan A record domain ke IP VPS.
2. Salin folder ini ke VPS, lalu jalankan server di localhost saja:
   `AIPOCKET_HOST=127.0.0.1 python3 dev-server.py 8080` (atau lewat systemd).
3. Pasang Caddy dan arahkan domain ke `127.0.0.1:8080`; Caddy mengurus sertifikat HTTPS otomatis:

```text
ai.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

4. Buka `https://ai.example.com`, lalu isi Base URL provider Subgate dengan
   `https://ai.example.com/proxy/v1`. Browser, proxy, dan upstream jadi satu alur HTTPS; API key tetap
   tersimpan di browser.

Cloudflare tidak wajib; kalau domainnya kebetulan di Cloudflare, cukup pakai DNS-only (atau SSL Full
strict) supaya Caddy bisa menerbitkan sertifikat.

## Batasan

- Hanya endpoint kompatibel OpenAI (`/chat/completions`, `/images/generations`, `/images/edits`).
- Tidak ada streaming respons (menunggu JSON lengkap), termasuk saat rapat multi-agent.
- Pencarian web butuh Tavily API Key milik pengguna; tanpa itu rapat hanya memakai sumber manual.
- Karena request dikirim langsung dari browser, provider harus mengizinkan CORS/Origin aplikasi. Server yang
  menolak origin (mis. membalas 403 CSRF saat preflight `OPTIONS`) akan muncul sebagai "Failed to fetch"; pakai
  provider yang mengizinkan atau lewatkan lewat proxy `dev-server.py` (`/proxy/v1`, lihat bagian di atas).
  Pesan error rapat sekarang menyertakan URL endpoint dan petunjuk CORS/CSRF.
- Pembersihan sitasi bergantung pada kepatuhan model menulis `[S1]`; sitasi yang tidak ada di daftar
  ditandai "tidak dikenal" dan tidak dijadikan tautan.
- Renderer LaTeX adalah subset ringan, bukan KaTeX/MathJax penuh.
- Konversi format gambar memakai `<canvas>`; kalau browser tidak mendukung, file asli yang diunduh.

## Lisensi

[MIT](LICENSE)
