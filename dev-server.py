#!/usr/bin/env python3
"""Dev server lokal untuk AI Pocket (stdlib saja, tanpa dependensi).

- Menyajikan folder proyek di 0.0.0.0:<port> (default 8080) supaya bisa dibuka dari HP di Wi-Fi yang sama.
- Cache-Control: no-store, jadi refresh HP selalu ambil versi terbaru.
- Untuk HTML, disuntik skrip auto-reload kecil (polling /__mtime tiap 1.5 detik).
  Tambahkan ?noreload=1 di URL kalau tidak mau auto-reload.

Pakai:  python3 dev-server.py [port]
"""
import functools
import io
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
# Di VPS di belakang reverse proxy (Caddy/Nginx), set AIPOCKET_HOST=127.0.0.1
BIND_HOST = os.environ.get("AIPOCKET_HOST", "0.0.0.0")
# Proxy opsional untuk provider yang menolak CORS/CSRF browser (mis. Subgate).
# Default upstream tetap https://subgate.web.id; bisa diganti lewat env.
PROXY_PREFIX = "/proxy"
UPSTREAM = os.environ.get("AIPOCKET_PROXY_TARGET", "https://subgate.web.id").rstrip("/")
UPSTREAM_TIMEOUT = float(os.environ.get("AIPOCKET_PROXY_TIMEOUT", "180"))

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


class Handler(SimpleHTTPRequestHandler):
    server_version = "AIPocketDev/1.0"

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def _is_proxy(self):
        path = self.path.split("?", 1)[0]
        return path == PROXY_PREFIX or path.startswith(PROXY_PREFIX + "/")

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
        if self._is_proxy():
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self._proxy_cors()
            self.end_headers()
            return
        self.send_error(501, "Unsupported method (%r)" % self.command)

    def do_POST(self):
        if self._is_proxy():
            self._proxy("POST")
            return
        self.send_error(404)

    def do_GET(self):
        if self._is_proxy():
            self._proxy("GET")
            return
        if self.path.split("?")[0] == "/__mtime":
            body = mtime_stamp().encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if os.path.isfile(path) and path.lower().endswith((".html", ".htm")):
            try:
                with open(path, "rb") as f:
                    data = f.read()
            except OSError:
                return super().send_head()
            marker = b"</body>"
            if marker in data:
                data = data.replace(marker, RELOAD_SNIPPET + marker, 1)
            else:
                data += RELOAD_SNIPPET
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            return io.BytesIO(data)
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
    print("  (Ctrl+C untuk stop)")
    sys.stdout.flush()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
