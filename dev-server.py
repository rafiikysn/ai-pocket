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
import os
import socket
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080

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

    def do_GET(self):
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
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), handler)
    print("AI Pocket dev server")
    print("  folder : %s" % ROOT)
    print("  lokal  : http://127.0.0.1:%d/" % PORT)
    for ip in lan_ips():
        print("  HP/LAN : http://%s:%d/" % (ip, PORT))
    print("  (Ctrl+C untuk stop)")
    sys.stdout.flush()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
