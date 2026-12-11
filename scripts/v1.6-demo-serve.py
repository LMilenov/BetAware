"""Serve the isolated optimized harness on loopback with enforcing CSP."""
from base64 import b64encode
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

build = Path(sys.argv[1]).resolve()
runbook = Path(__file__).resolve().parents[1] / "docs" / "production-runbook.md"
policy = next(line for line in runbook.read_text().splitlines() if line.startswith("default-src "))
handler, = re.findall(r' onload="([^"]+)"', (build / "index.html").read_text())
hash_value = "sha256-" + b64encode(sha256(handler.encode()).digest()).decode()
if hash_value not in policy:
    raise SystemExit("The harness handler hash differs from the accepted CSP.")
policy = policy.replace(" https://betaware-api.onrender.com", "")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(build), **kwargs)

    def send_head(self):
        path = urlsplit(self.path).path
        if not Path(path).suffix and (path == "/" or path.startswith("/fixture")):
            self.path = "/index.html"
        return super().send_head()

    def end_headers(self):
        self.send_header("Content-Security-Policy", policy)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


with ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2]) if len(sys.argv) > 2 else 4396), Handler) as server:
    print(f"http://127.0.0.1:{server.server_port} — {hash_value}", flush=True)
    server.serve_forever()
