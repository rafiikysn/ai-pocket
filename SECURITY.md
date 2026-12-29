# Security Policy

## Model keamanan

AI Pocket adalah aplikasi statis **BYOK (Bring Your Own Key)**:

- Tidak ada backend, database, atau environment variable berisi rahasia.
- API key pengguna hanya ada di `localStorage` browser masing-masing dan dikirim langsung ke Base URL
  yang diisi pengguna.
- Tidak ada skrip pihak ketiga, analytics, atau request ke domain lain selain endpoint pilihan pengguna.

Karena itu, jangan pernah meng-host versi yang menyisipkan API key milikmu sendiri di kode atau
serverless function publik — key tersebut bisa diambil dan dikuras siapa pun.

## Pertahanan di sisi klien

- Semua HTML yang berasal dari model di-escape sebelum dirender (`esc()`); tidak ada `innerHTML` berisi
  data mentah dari API tanpa escape.
- URL gambar divalidasi whitelist (`safeImageSrc`): `http(s)` atau `data:image/(png|jpeg|webp|gif|avif|bmp);base64`.
  Skema `javascript:`, `data:text/html`, `data:image/svg+xml`, `file:`, dan URL protocol-relative ditolak.
- URL relatif dari server di-resolve ke Base URL pengguna (`normalizeImageUrl`).
- Tautan keluar selalu `noopener,noreferrer`.
- Log debug dimasking (`maskSecrets`) dan hanya menyimpan metadata, bukan isi percakapan.

## Melaporkan kerentanan

Jangan buka issue publik untuk masalah keamanan. Laporkan lewat
[GitHub Security Advisories](../../security/advisories/new) pada repo ini (atau DM pemilik repo),
sertakan langkah reproduksi dan dampaknya. Target respons: 7 hari.
