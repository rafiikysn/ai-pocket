#!/usr/bin/env python3
"""Dev server lokal untuk AI Pocket (stdlib saja, tanpa dependensi).

- Menyajikan folder proyek di 0.0.0.0:<port> (default 8080) supaya bisa dibuka dari HP di Wi-Fi yang sama.
- Cache-Control: no-store untuk HTML/API; aset statis ber-?v= di-cache lama.
- Respons teks (HTML/CSS/JS) dikompres gzip bila browser mendukung.
- Untuk HTML, disuntik skrip auto-reload kecil (polling /__mtime tiap 1.5 detik).
  Tambahkan ?noreload=1 di URL atau set AIPOCKET_NO_RELOAD=1 untuk mematikannya.

Pakai:  python3 dev-server.py [port]
"""
import functools
import gzip
import html
import io
import json
import os
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
# Di VPS di belakang reverse proxy (Caddy/Nginx), set AIPOCKET_HOST=127.0.0.1
BIND_HOST = os.environ.get("AIPOCKET_HOST", "0.0.0.0")
NO_RELOAD = os.environ.get("AIPOCKET_NO_RELOAD") == "1"
# Proxy opsional untuk provider yang menolak CORS/CSRF browser (mis. Subgate).
# Default upstream tetap https://subgate.web.id; bisa diganti lewat env.
PROXY_PREFIX = "/proxy"
UPSTREAM = os.environ.get("AIPOCKET_PROXY_TARGET", "https://subgate.web.id").rstrip("/")
UPSTREAM_TIMEOUT = float(os.environ.get("AIPOCKET_PROXY_TIMEOUT", "180"))
# Pencarian sumber web tanpa API key: SearXNG publik + fallback Wikipedia.
# Bisa diganti lewat env kalau instance publik berubah/limit, mis.
# AIPOCKET_SEARX_URLS=https://searxng.world,https://instance.lain
SEARX_URLS = [
    u.strip().rstrip("/")
    for u in os.environ.get("AIPOCKET_SEARX_URLS", "https://searxng.world").split(",")
    if u.strip()
]
SEARCH_TIMEOUT = float(os.environ.get("AIPOCKET_SEARCH_TIMEOUT", "8"))
SEARCH_CACHE_TTL = int(os.environ.get("AIPOCKET_SEARCH_CACHE_TTL", "600"))
SEARCH_CACHE_MAX = 64
_SEARCH_CACHE = {}
_SEARCH_LOCK = threading.Lock()
# Relay opsional untuk Tavily (kalau browser/adblock memblokir api.tavily.com langsung).
# Key tetap dikirim dari browser lewat header Authorization dan tidak pernah dicatat server.
TAVILY_URL = os.environ.get("AIPOCKET_TAVILY_URL", "https://api.tavily.com/search")
TAVILY_TIMEOUT = float(os.environ.get("AIPOCKET_TAVILY_TIMEOUT", "25"))
TAVILY_MAX_BODY = 262144

# Mode uji coba tanpa akun/key: endpoint publik OpenAI-compatible, dikunci ke satu model
# di sisi server supaya frontend netral dan kuota/batas pemakaian bisa dijaga.
DEMO_PREFIX = "/demo"
DEMO_UPSTREAM = os.environ.get("AIPOCKET_DEMO_UPSTREAM", "https://api.apisfreellm.com/v1").rstrip("/")
DEMO_MODEL = os.environ.get("AIPOCKET_DEMO_MODEL", "free-ai")
DEMO_KEY = os.environ.get("AIPOCKET_DEMO_KEY", "").strip()
DEMO_TIMEOUT = float(os.environ.get("AIPOCKET_DEMO_TIMEOUT", "90"))
DEMO_MAX_BODY = int(os.environ.get("AIPOCKET_DEMO_MAX_BODY", "262144"))
DEMO_MAX_TOKENS = int(os.environ.get("AIPOCKET_DEMO_MAX_TOKENS", "1200"))
DEMO_RPM = int(os.environ.get("AIPOCKET_DEMO_RPM", "30"))
DEMO_DAILY_PER_IP = int(os.environ.get("AIPOCKET_DEMO_DAILY_PER_IP", "300"))
DEMO_DAILY_TOTAL = int(os.environ.get("AIPOCKET_DEMO_DAILY_TOTAL", "2000"))
_DEMO_HITS = {}
_DEMO_DAILY = {}
_DEMO_TOTAL = {"day": "", "count": 0}
_DEMO_LOCK = threading.Lock()

_WORD_RE = re.compile(r"[a-z0-9]+", re.I)
_STOPWORDS = set(
    (
        "yang dan di ke dari untuk pada dalam dengan atau agar tidak bukan ini itu "
        "adalah apa bagaimana kenapa kapan siapa suruh boleh harus saja saja juga "
        "the a an and or of to in for on with is are be by as at from how should what "
        "when where who why can could would will do does did have has had about into "
        "before after than then against between"
    ).split()
)
_SPAM_RE = re.compile(
    r"\b(?:judi|slot|gacor|togel|maxwin|pelangi4d|pinjol|pinjaman online|casino|kasino|betting|taruhan|parlay)\b",
    re.I,
)
_SHOP_QUERY_RE = re.compile(
    r"\b(harga|price|beli|buy|murah|diskon|promo|cashback|review|spesifikasi)\b", re.I
)
_SHOP_TITLE_RE = re.compile(
    r"\b(?:daftar harga|harga\s+\w+|spesifikasi dan harga|review harga|promo|cashback)\b",
    re.I,
)
_LOW_DOMAINS = (
    "youtube.com",
    "youtu.be",
    "tiktok.com",
    "instagram.com",
    "facebook.com",
    "linkedin.com",
    "x.com",
    "twitter.com",
    "threads.net",
    "t.me",
    "quora.com",
    "slideshare.net",
    "scribd.com",
)
_TRUST_DOMAINS = (
    "wikipedia.org",
    "wikimedia.org",
    "arxiv.org",
    "nature.com",
    "science.org",
    "reuters.com",
    "apnews.com",
    "bbc.com",
    "bbc.co.uk",
    "theguardian.com",
    "nytimes.com",
    "wsj.com",
    "bloomberg.com",
    "kompas.com",
    "tempo.co",
    "antaranews.com",
    "cnnindonesia.com",
    "cnbcindonesia.com",
    "openrouter.ai",
    "tailscale.com",
)
_TRUST_SUFFIXES = (".gov", ".go.id", ".edu", ".ac.id", ".mil", ".int", ".europa.eu", ".un.org")


def _clean_text(s):
    text = html.unescape(re.sub(r"<[^>]+>", " ", str(s or "")))
    return re.sub(r"\s+", " ", text).strip()


def _query_tokens(text):
    return [
        t
        for t in _WORD_RE.findall((text or "").lower())
        if len(t) >= 3 and t not in _STOPWORDS
    ][:12]


def _host_of(url):
    try:
        host = urllib.parse.urlparse(url).netloc.lower().split("@")[-1].split(":")[0]
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return ""


def _domain_match(host, domain):
    return host == domain or host.endswith("." + domain)


def _filter_sources(raw, query):
    qtokens = _query_tokens(query)
    qtokens_set = set(qtokens)
    shop_query = bool(_SHOP_QUERY_RE.search((query or "").lower()))
    seen = set()
    out = []
    min_hits = 2 if len(qtokens_set) >= 3 else 1
    for rank, r in enumerate(raw):
        if not isinstance(r, dict):
            continue
        url = str(r.get("url") or "").strip()
        title = _clean_text(r.get("title"))[:160]
        snippet = _clean_text(r.get("content") or r.get("snippet") or "")[:700]
        if not re.match(r"^https?://", url, re.I) or len(title) < 3 or len(snippet) < 50:
            continue
        host = _host_of(url)
        blob = (title + " " + snippet + " " + url).lower()
        if _SPAM_RE.search(blob) or host.startswith("pinterest."):
            continue
        if any(_domain_match(host, d) for d in _LOW_DOMAINS):
            continue
        if not shop_query and _SHOP_TITLE_RE.search(title):
            continue
        hits = sum(1 for t in qtokens_set if t in blob)
        rel = (hits / len(qtokens_set)) if qtokens_set else 0.5
        if qtokens_set and hits < min_hits:
            continue
        trust = 0
        if host.endswith(_TRUST_SUFFIXES) or any(_domain_match(host, d) for d in _TRUST_DOMAINS):
            trust += 3
        if host.endswith((".blogspot.com", ".wordpress.com")):
            trust -= 1
        score = rel * 8 + trust + min(len(snippet), 500) / 250.0 + max(0.0, 3.0 - rank * 0.25)
        norm = url.rstrip("/").lower()
        if norm in seen:
            continue
        seen.add(norm)
        out.append(
            {
                "title": title,
                "url": url,
                "snippet": snippet,
                "_host": host,
                "_score": score,
                "_trust": trust,
                "_rel": rel,
            }
        )
    return out


def _has_strong_sources(cands):
    strong = sum(1 for c in cands if c.get("_trust", 0) >= 3 or c.get("_rel", 0) >= 0.6)
    return strong >= 2


def _pick_sources(cands, limit=8):
    """Utamakan sumber berbeda domain supaya klaim bisa saling diperiksa."""
    cands = sorted(cands, key=lambda x: x["_score"], reverse=True)
    picked, count, seen = [], {}, set()
    for c in cands:
        if len(picked) >= limit:
            break
        host = c["_host"]
        if host not in count:
            picked.append(c)
            count[host] = 1
            seen.add(c["url"].rstrip("/").lower())
    if len(picked) < limit:
        for c in cands:
            key = c["url"].rstrip("/").lower()
            if key in seen or count.get(c["_host"], 0) >= 2:
                continue
            picked.append(c)
            count[c["_host"]] = count.get(c["_host"], 0) + 1
            seen.add(key)
            if len(picked) >= limit:
                break
    return [
        {"title": c["title"], "url": c["url"], "snippet": c["snippet"]}
        for c in picked[:limit]
    ]


def _http_json(url):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "AIPocketSearch/1.0 (personal; no API key)",
            "Accept": "application/json",
            "Accept-Encoding": "identity",
        },
    )
    with urllib.request.urlopen(req, timeout=SEARCH_TIMEOUT) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def _fetch_searx(query):
    raw = []
    for base in SEARX_URLS:
        url = base + "/search?" + urllib.parse.urlencode({"q": query, "format": "json"})
        try:
            data = _http_json(url)
        except Exception as e:
            sys.stderr.write("  search: SearXNG gagal (%s): %s\n" % (base, e))
            continue
        items = data.get("results") if isinstance(data, dict) else None
        if isinstance(items, list):
            raw.extend(items)
            if raw:
                break
    return raw


def _fetch_wikipedia(query):
    raw = []
    for lang in ("en", "id"):
        url = "https://%s.wikipedia.org/w/api.php?%s" % (
            lang,
            urllib.parse.urlencode(
                {
                    "action": "query",
                    "list": "search",
                    "srsearch": query,
                    "format": "json",
                    "origin": "*",
                    "srlimit": "3",
                }
            ),
        )
        try:
            data = _http_json(url)
        except Exception as e:
            sys.stderr.write("  search: Wikipedia %s gagal: %s\n" % (lang, e))
            continue
        for it in ((data.get("query") or {}).get("search") or []):
            title = _clean_text(it.get("title"))
            snippet = _clean_text(it.get("snippet"))
            if not title or not snippet:
                continue
            raw.append(
                {
                    "title": title,
                    "url": "https://%s.wikipedia.org/wiki/%s"
                    % (lang, urllib.parse.quote(title.replace(" ", "_"))),
                    "content": snippet,
                }
            )
    return raw


def search_web(query):
    """Cari + filter sumber relevan/kredibel, tanpa API key."""
    q = re.sub(r"\s+", " ", str(query or "")).strip()[:380]
    if not q:
        return {"query": "", "provider": "none", "results": []}
    now = time.time()
    with _SEARCH_LOCK:
        hit = _SEARCH_CACHE.get(q.lower())
        if hit and (now - hit[0]) < SEARCH_CACHE_TTL:
            return hit[1]
        if len(_SEARCH_CACHE) >= SEARCH_CACHE_MAX:
            for k in [k for k, v in _SEARCH_CACHE.items() if now - v[0] >= SEARCH_CACHE_TTL]:
                _SEARCH_CACHE.pop(k, None)
            if len(_SEARCH_CACHE) >= SEARCH_CACHE_MAX:
                _SEARCH_CACHE.clear()

    providers = []
    raw = _fetch_searx(q)
    if raw:
        providers.append("searxng")
    cands = _filter_sources(raw, q)
    picked = _pick_sources(cands)

    refined = " ".join(_query_tokens(q)[:8])
    if (len(picked) < 3 or not _has_strong_sources(cands)) and refined and refined.lower() != q.lower():
        raw2 = _fetch_searx(refined)
        if raw2:
            raw = raw + raw2
            cands = _filter_sources(raw, q)
            picked = _pick_sources(cands)

    if len(picked) < 3:
        wiki = _fetch_wikipedia(refined or q)
        if wiki:
            providers.append("wikipedia")
            picked = _pick_sources(cands + _filter_sources(wiki, q))

    out = {
        "query": q,
        "provider": "+".join(dict.fromkeys(providers)) or "none",
        "results": picked,
    }
    with _SEARCH_LOCK:
        _SEARCH_CACHE[q.lower()] = (now, out)
    return out


RELOAD_SNIPPET = b"""
<script>
/* injected by dev-server.py (dev only) - auto reload kalau file di laptop berubah */
(function(){
  if (location.search.indexOf("noreload=1") >= 0) return;
  var cur = null;
  function tick(){
    fetch("/__mtime", {cache: "no-store"}).then(function(r){ return r.text(); }).then(function(t){
      if (cur === null) { cur = t; return; }
      if (t !== cur) { location.reload(); }
    }).catch(function(){});
  }
  setInterval(tick, 1500);
  tick();
})();
</script>
"""


TEXT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
}
ASSET_REF_RE = re.compile(rb'((?:href|src)=")(assets/[^"?]+)(")')


def mtime_stamp():
    """Cap waktu gabungan index.html + seluruh assets/ (perubahan file apa pun memicu reload)."""
    newest, total, count = 0, 0, 0
    paths = [os.path.join(ROOT, "index.html")]
    for base, _dirs, files in os.walk(os.path.join(ROOT, "assets")):
        paths += [os.path.join(base, f) for f in files]
    for p in paths:
        try:
            st = os.stat(p)
        except OSError:
            continue
        newest = max(newest, int(st.st_mtime))
        total += st.st_size
        count += 1
    return "assets:%d:%d:%d" % (newest, total, count)


def _demo_client_ip(handler):
    xff = handler.headers.get("X-Forwarded-For") or ""
    for part in xff.split(","):
        cand = part.strip()
        if cand:
            return cand[:64]
    return (handler.client_address[0] if handler.client_address else "unknown")[:64]


def _demo_allow(ip):
    now = time.time()
    day = time.strftime("%Y-%m-%d", time.gmtime(now))
    with _DEMO_LOCK:
        hits = [t for t in _DEMO_HITS.get(ip, []) if now - t < 60]
        if len(hits) >= DEMO_RPM:
            return (
                False,
                "Batas kecepatan mode uji coba tercapai. Tunggu sebentar atau gunakan API key sendiri di Settings.",
            )
        if _DEMO_TOTAL["day"] != day:
            _DEMO_TOTAL["day"] = day
            _DEMO_TOTAL["count"] = 0
        key = (ip, day)
        day_count = _DEMO_DAILY.get(key, 0)
        if day_count >= DEMO_DAILY_PER_IP or _DEMO_TOTAL["count"] >= DEMO_DAILY_TOTAL:
            return (
                False,
                "Kuota mode uji coba hari ini sudah habis. Tambahkan API key sendiri di Settings untuk melanjutkan.",
            )
        hits.append(now)
        _DEMO_HITS[ip] = hits
        _DEMO_DAILY[key] = day_count + 1
        _DEMO_TOTAL["count"] += 1
        if len(_DEMO_DAILY) > 5000:
            for k in list(_DEMO_DAILY):
                if k[1] != day:
                    _DEMO_DAILY.pop(k, None)
        return True, ""


class Handler(SimpleHTTPRequestHandler):
    server_version = "AIPocketDev/1.0"

    def end_headers(self):
        path, _, query = self.path.partition("?")
        immutable = path.startswith("/assets/") and any(
            part.startswith("v=") for part in query.split("&")
        )
        if immutable:
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-store, must-revalidate")
            self.send_header("Pragma", "no-cache")
        super().end_headers()

    def _is_proxy(self):
        path = self.path.split("?", 1)[0]
        return path == PROXY_PREFIX or path.startswith(PROXY_PREFIX + "/")

    def _is_demo(self):
        path = self.path.split("?", 1)[0]
        return path == DEMO_PREFIX or path.startswith(DEMO_PREFIX + "/")

    def _is_tavily(self):
        return self.path.split("?", 1)[0] == "/tavily/search"

    def _tavily(self):
        length = 0
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > TAVILY_MAX_BODY:
            data = json.dumps(
                {"error": {"message": "Body kosong atau terlalu besar", "type": "tavily_relay"}}
            ).encode()
            self.send_response(400)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        body = self.rfile.read(length)
        auth = (self.headers.get("Authorization") or "").strip()
        m = re.match(r"^bearer\s+(\S+)$", auth, re.I)
        if not m:
            data = json.dumps(
                {"error": {"message": "Authorization: Bearer <key> wajib diisi", "type": "tavily_relay"}}
            ).encode()
            self.send_response(401)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        headers = {
            "User-Agent": "AIPocketTavily/1.0",
            "Accept": "application/json",
            "Accept-Encoding": "identity",
            "Content-Type": "application/json",
            "Authorization": "Bearer " + m.group(1),
        }
        req = urllib.request.Request(TAVILY_URL, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=TAVILY_TIMEOUT) as r:
                data = r.read()
                status = r.status
                resp_ctype = r.headers.get("Content-Type") or "application/json"
        except urllib.error.HTTPError as e:
            data = e.read()
            status = e.code
            resp_ctype = (e.headers.get("Content-Type") if e.headers else None) or "application/json"
        except Exception as e:
            data = json.dumps(
                {"error": {"message": "Relay Tavily gagal: %s" % e, "type": "tavily_relay"}}
            ).encode()
            status = 502
            resp_ctype = "application/json"
        self.send_response(status)
        self.send_header("Content-Type", resp_ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        sys.stderr.write("  tavily relay -> %s\n" % status)

    def _demo_json(self, status, obj, extra=None):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self._proxy_cors()
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _demo(self, method):
        path = self.path.split("?", 1)[0]
        sub = path[len(DEMO_PREFIX) :] if path.startswith(DEMO_PREFIX) else path
        if method == "GET" and sub in ("/v1/models", "/models"):
            self._demo_json(
                200,
                {
                    "object": "list",
                    "data": [{"id": DEMO_MODEL, "object": "model", "owned_by": "demo"}],
                },
            )
            return
        if method != "POST" or sub not in ("/v1/chat/completions", "/chat/completions"):
            self._demo_json(
                404,
                {"error": {"message": "Endpoint mode uji coba tidak tersedia.", "type": "demo_404"}},
            )
            return

        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > DEMO_MAX_BODY:
            self._demo_json(
                413,
                {
                    "error": {
                        "message": "Permintaan uji coba terlalu besar atau kosong.",
                        "type": "demo_size",
                    }
                },
            )
            return
        try:
            incoming = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            incoming = None
        messages = incoming.get("messages") if isinstance(incoming, dict) else None
        if not isinstance(messages, list) or not messages:
            self._demo_json(
                422,
                {"error": {"message": "Format pesan uji coba tidak valid.", "type": "demo_format"}},
            )
            return

        ip = _demo_client_ip(self)
        ok, why = _demo_allow(ip)
        if not ok:
            extra = {"Retry-After": "60"} if "kecepatan" in why else None
            self._demo_json(
                429, {"error": {"message": why, "type": "demo_limit"}}, extra
            )
            return

        payload = {"model": DEMO_MODEL, "messages": messages, "stream": False}
        if DEMO_MAX_TOKENS > 0:
            payload["max_tokens"] = DEMO_MAX_TOKENS
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "AIPocketDemo/1.0",
        }
        if DEMO_KEY:
            headers["Authorization"] = "Bearer " + DEMO_KEY
        target = DEMO_UPSTREAM.rstrip("/") + "/chat/completions"
        req = urllib.request.Request(
            target, data=json.dumps(payload).encode(), headers=headers, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=DEMO_TIMEOUT) as r:
                raw = r.read()
                status = r.status
        except urllib.error.HTTPError as e:
            status = e.code
            e.read(500)
            sys.stderr.write("  demo chat -> upstream %s\n" % status)
            msg = (
                "Kuota layanan uji coba sedang penuh. Tambahkan API key sendiri di Settings."
                if status == 429
                else "Layanan uji coba sedang tidak tersedia. Tambahkan API key sendiri di Settings."
            )
            self._demo_json(
                429 if status == 429 else 503,
                {"error": {"message": msg, "type": "demo_unavailable"}},
                {"Retry-After": "60"} if status == 429 else None,
            )
            return
        except Exception as e:
            sys.stderr.write("  demo chat -> gagal: %s\n" % e)
            self._demo_json(
                503,
                {
                    "error": {
                        "message": "Layanan uji coba sedang tidak tersedia. Tambahkan API key sendiri di Settings.",
                        "type": "demo_unavailable",
                    }
                },
            )
            return
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-AIPocket-Demo", "1")
        self._proxy_cors()
        self.end_headers()
        self.wfile.write(raw)
        sys.stderr.write("  demo chat -> %s (%s)\n" % (status, DEMO_MODEL))

    def _proxy_cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "authorization, content-type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def _proxy(self, method):
        if not self._is_proxy():
            self.send_error(404)
            return
        path, _, query = self.path.partition("?")
        suffix = path[len(PROXY_PREFIX) :]
        if not suffix.startswith("/"):
            suffix = "/" + suffix
        target = UPSTREAM + suffix + (("?" + query) if query else "")

        body = None
        if method in ("POST", "PUT", "PATCH"):
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            if length > 0:
                body = self.rfile.read(length)

        headers = {
            "User-Agent": "AIPocketProxy/1.0",
            "Accept": self.headers.get("Accept") or "application/json",
            "Accept-Encoding": "identity",
        }
        ctype = self.headers.get("Content-Type")
        if ctype:
            headers["Content-Type"] = ctype
        auth = self.headers.get("Authorization")
        if auth:
            headers["Authorization"] = auth
        # Sengaja tidak meneruskan Origin/Referer/Cookie dan tidak mencatat header/body.
        req = urllib.request.Request(
            target,
            data=body if method in ("POST", "PUT", "PATCH") else None,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=UPSTREAM_TIMEOUT) as r:
                data = r.read()
                status = r.status
                resp_ctype = r.headers.get("Content-Type") or "application/json"
        except urllib.error.HTTPError as e:
            data = e.read()
            status = e.code
            resp_ctype = (e.headers.get("Content-Type") if e.headers else None) or "application/json"
        except Exception as e:
            data = json.dumps(
                {"error": {"message": "Proxy gagal menghubungi upstream: %s" % e, "type": "proxy_error"}}
            ).encode()
            status = 502
            resp_ctype = "application/json"

        self.send_response(status)
        self.send_header("Content-Type", resp_ctype)
        self.send_header("Content-Length", str(len(data)))
        self._proxy_cors()
        self.end_headers()
        self.wfile.write(data)
        sys.stderr.write(
            "  proxy %s -> %s %s\n" % (method, suffix, status)
        )

    def do_OPTIONS(self):
        if self._is_demo() or self._is_proxy() or self._is_tavily():
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self._proxy_cors()
            self.end_headers()
            return
        self.send_error(501, "Unsupported method (%r)" % self.command)

    def do_POST(self):
        if self._is_tavily():
            self._tavily()
            return
        if self._is_demo():
            self._demo("POST")
            return
        if self._is_proxy():
            self._proxy("POST")
            return
        self.send_error(404)

    def _search(self):
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("q", [""])[0]
        try:
            result = search_web(query)
        except Exception as e:
            data = json.dumps(
                {"error": {"message": "Pencarian gagal: %s" % e, "type": "search_error"}},
                ensure_ascii=False,
            ).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            sys.stderr.write("  search %r -> 502\n" % query[:80])
            return
        data = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        sys.stderr.write(
            "  search %r -> %d hasil (%s)\n"
            % (query[:80], len(result["results"]), result["provider"])
        )

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/search":
            self._search()
            return
        if self._is_demo():
            self._demo("GET")
            return
        if self._is_proxy():
            self._proxy("GET")
            return
        if path == "/__mtime":
            body = mtime_stamp().encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def _accepts_gzip(self):
        return "gzip" in (self.headers.get("Accept-Encoding") or "").lower()

    def _versioned_html(self, data):
        def repl(m):
            rel = m.group(2).decode("utf-8")
            try:
                st = os.stat(os.path.join(ROOT, *rel.split("/")))
            except OSError:
                return m.group(0)
            version = ("%x-%x" % (st.st_mtime_ns, st.st_size)).encode()
            return m.group(1) + m.group(2) + b"?v=" + version + m.group(3)

        return ASSET_REF_RE.sub(repl, data)

    def _send_text(self, data, content_type):
        if self._accepts_gzip() and len(data) > 256:
            data = gzip.compress(data, compresslevel=6, mtime=0)
            encoding = "gzip"
        else:
            encoding = None
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        if encoding:
            self.send_header("Content-Encoding", encoding)
        self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        return io.BytesIO(data)

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        ext = os.path.splitext(path)[1].lower()
        content_type = TEXT_TYPES.get(ext)
        if content_type and os.path.isfile(path):
            try:
                with open(path, "rb") as f:
                    data = f.read()
            except OSError:
                return super().send_head()
            if ext in (".html", ".htm"):
                data = self._versioned_html(data)
                if not NO_RELOAD:
                    marker = b"</body>"
                    if marker in data:
                        data = data.replace(marker, RELOAD_SNIPPET + marker, 1)
                    else:
                        data += RELOAD_SNIPPET
            return self._send_text(data, content_type)
        return super().send_head()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s  %s\n" % (time.strftime("%H:%M:%S"), fmt % args))


def lan_ips():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))  # tidak mengirim paket, cuma buat cari IP interface
        ips.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in ips and not ip.startswith("127."):
                ips.append(ip)
    except OSError:
        pass
    return ips


if __name__ == "__main__":
    os.chdir(ROOT)
    handler = functools.partial(Handler, directory=ROOT)
    srv = ThreadingHTTPServer((BIND_HOST, PORT), handler)
    print("AI Pocket dev server")
    print("  folder : %s" % ROOT)
    print("  lokal  : http://127.0.0.1:%d/" % PORT)
    for ip in lan_ips():
        print("  HP/LAN : http://%s:%d/" % (ip, PORT))
    print("  proxy  : /proxy/v1  ->  %s/v1" % UPSTREAM)
    print("           Base URL provider lewat proxy: http://<ip-pc>:%d/proxy/v1" % PORT)
    print("  demo   : /demo/v1   ->  %s (model: %s)" % (DEMO_UPSTREAM, DEMO_MODEL))
    print("           Base URL uji coba: /demo/v1")
    print("  search : /search?q=... -> %s (+ Wikipedia fallback)" % ", ".join(SEARX_URLS))
    print("  (Ctrl+C untuk stop)")
    sys.stdout.flush()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
