"""Serve the optimized Angular app locally without a production API connection."""
import argparse
from base64 import b64encode
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("build", type=Path)
parser.add_argument("--port", type=int, default=4398)
args = parser.parse_args()
build = args.build.resolve()
runbook = Path(__file__).resolve().parents[1] / "docs" / "production-runbook.md"
policy = next(line for line in runbook.read_text().splitlines() if line.startswith("default-src "))
handler, = re.findall(r' onload="([^"]+)"', (build / "index.html").read_text())
hash_value = "sha256-" + b64encode(sha256(handler.encode()).digest()).decode()
if hash_value not in policy:
    raise SystemExit("The build's stylesheet handler does not match the approved CSP hash.")
policy = policy.replace(" https://betaware-api.onrender.com", "")
policy += "; report-uri /__csp_violation"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *params, **kwargs):
        super().__init__(*params, directory=str(build), **kwargs)

    def send_head(self):
        path = urlsplit(self.path).path
        if not Path(path).suffix and not path.startswith("/api/"):
            self.path = "/index.html"
        return super().send_head()

    def end_headers(self):
        self.send_header("Content-Security-Policy", policy)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.path == "/__csp_violation":
            # The access log records a report without printing its payload.
            self.send_response(204)
            self.end_headers()
        else:
            self.send_error(404)


with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
    print(f"http://127.0.0.1:{server.server_port} — {hash_value}", flush=True)
    server.serve_forever()
