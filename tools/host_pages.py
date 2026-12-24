"""Run the optional API for the fixed Pages URL. No local files are served."""

import logging
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer
from logging.handlers import RotatingFileHandler
from pathlib import Path
from urllib.parse import urlsplit

from publish_pages import ROOT, publish

SITE = "https://sunjunjie12323.github.io"
log = logging.getLogger("travel")
BRIDGE_PORT = 17483
DATA = ROOT / ".local-data" / "online"
STOP = DATA / "STOP"
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
AI = re.compile(r"/api/ai/(?:offers|guide(?:/followup)?|travel-chat|explore|storybook)")
MEDIA = re.compile(r"/api/sync/journal-community/[a-f0-9]{24}/(?:thumb|photo)/[0-3]")
TUNNEL = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")
sys.path.insert(0, str(ROOT / "web"))
sys.path.insert(0, str(ROOT))
import server


class PagesAPI(server.H):
    timeout = 35

    def _origin_allowed(self):
        return self.headers.get("Origin") == SITE

    def _sync_allowed(self):
        if self._origin_allowed():
            return True, ""
        if (
            self.command == "GET"
            and MEDIA.fullmatch(self.path)
            and not self.headers.get("Origin")
        ):
            return True, ""
        return False, "仅允许来自旅行书屋网页的请求"

    def parse_request(self):
        if not super().parse_request():
            return False
        if not self.server.endpoint or self.headers.get("Host") != self.server.endpoint:
            self.send_error(403)
            return False
        if self.headers.get("X-Forwarded-Proto") != "https":
            self.send_error(403)
            return False
        if self.command not in ("GET", "POST", "OPTIONS"):
            self.send_error(405)
            return False
        if not self._sync_allowed()[0]:
            self.send_error(403)
            return False
        if (
            self.headers.get("Transfer-Encoding")
            or len(self.headers.get_all("Content-Length", [])) > 1
        ):
            self.send_error(400)
            return False
        return True

    def end_headers(self):
        if hasattr(self, "headers") and self._origin_allowed():
            self.send_header("Access-Control-Allow-Origin", SITE)
            self.send_header("Access-Control-Allow-Credentials", "true")
            self.send_header("Vary", "Origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _sync_response(self, status, body, cookie=None):
        if cookie:
            cookie = cookie.replace(
                "SameSite=Strict", "SameSite=None; Secure; Partitioned"
            )
        super()._sync_response(status, body, cookie)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers", "Content-Type, X-Guikesong-Sync"
        )
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if self.path == "/ready":
            return self._sync_response(200, {"site": "sulvji-pages-v1"})
        if self.path.startswith("/api/sync/"):
            return self._sync_route()
        if self.path == "/api/ai/health":
            return self._ai_route()
        self.send_error(404)

    def do_POST(self):
        if self.path.startswith("/api/sync/") or AI.fullmatch(self.path):
            return super().do_POST()
        self.send_error(404)


def launch(args, **kwargs):
    return subprocess.Popen(
        args,
        cwd=ROOT,
        creationflags=HIDDEN,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        **kwargs,
    )


def stop(proc):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(8)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def ai_worker(stop_event):
    # The AI service is private to this instance and stays on an OS-assigned local port.
    while not stop_event.is_set():
        proc = None
        try:
            with socket.socket() as local:
                local.bind(("127.0.0.1", 0))
                port = local.getsockname()[1]
            server.AI_SERVICE_URL = f"http://127.0.0.1:{port}"
            proc = launch(
                [
                    sys.executable.removesuffix("pythonw.exe") + "python.exe"
                    if sys.executable.endswith("pythonw.exe")
                    else sys.executable,
                    "-m",
                    "uvicorn",
                    "web.ai_service:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(port),
                    "--log-level",
                    "warning",
                    "--no-use-colors",
                ],
                stderr=subprocess.DEVNULL,
            )
            while proc.poll() is None:
                if stop_event.wait(3):
                    return
            log.warning("AI exited. Restarting.")
        except OSError:
            log.exception("AI launch failed")
        finally:
            stop(proc)
        stop_event.wait(15)


def healthy(url):
    try:
        req = urllib.request.Request(url + "/ready", headers={"Origin": SITE})
        with urllib.request.urlopen(req, timeout=10) as response:
            return (
                response.geturl() == req.full_url
                and b"sulvji-pages-v1" in response.read(150)
            )
    except (OSError, ValueError):
        return False


def connect_existing(httpd):
    # Only reuse a local deployment that explicitly routes the Pages API here.
    source = DATA / "shared-url.txt"
    if not source.exists():
        return False
    with socket.socket() as sock:
        sock.settimeout(2)
        if sock.connect_ex(("127.0.0.1", 4173)) != 0:
            return False
    path = Path(source.read_text(encoding="utf8").strip())
    previous = None
    if not path.is_file():
        return False
    while not STOP.exists() and path.exists():
        address = path.read_text(encoding="utf8").strip()
        if TUNNEL.fullmatch(address) and address != previous:
            httpd.endpoint = urlsplit(address).hostname
            if healthy(address):
                try:
                    rev = publish(address)
                    previous = address
                    log.info("Shared API published at %s", rev[:9])
                except (OSError, ValueError, subprocess.SubprocessError) as exc:
                    log.warning("Update failed (%s)", type(exc).__name__)
            else:
                log.warning("Shared site is not yet ready")
        for _ in range(6):
            if STOP.exists():
                return True
            time.sleep(4)
        with socket.socket() as sock:
            sock.settimeout(1)
            if sock.connect_ex(("127.0.0.1", 4173)) != 0:
                return True
    return True


def run_tunnel(httpd, binary):
    args = [
        binary,
        "tunnel",
        "--url",
        f"http://127.0.0.1:{BRIDGE_PORT}",
        "--no-autoupdate",
        "--protocol",
        "http2",
        "--region",
        "us",
    ]
    proc = launch(
        args, stderr=subprocess.PIPE, text=True, encoding="utf8", errors="replace"
    )
    ready = threading.Event()
    address = []

    def read():
        for line in proc.stderr:
            match = TUNNEL.search(line)
            if match and not address:
                address.append(match.group())
                ready.set()
        ready.set()

    threading.Thread(target=read, daemon=True).start()
    try:
        if not ready.wait(70) or not address:
            log.warning("No tunnel address")
            return
        url = address[0]
        httpd.endpoint = urlsplit(url).hostname
        log.info("Connecting %s", url)
        for _ in range(12):
            if healthy(url):
                break
            if proc.poll() is not None:
                return
            time.sleep(5)
        else:
            log.warning("Tunnel did not become ready")
            return
        sent = False
        while proc.poll() is None and not STOP.exists():
            if not sent:
                try:
                    rev = publish(url)
                    log.info("Published %s at %s", url, rev[:9])
                    sent = True
                except (OSError, ValueError, subprocess.SubprocessError) as exc:
                    log.warning(
                        "Address publication failed (%s), retrying", type(exc).__name__
                    )
            for _ in range(12 if sent else 10):
                if STOP.exists() or proc.poll() is not None:
                    return
                time.sleep(4)
    finally:
        httpd.endpoint = ""
        stop(proc)


def main():
    local = DATA / "cloudflared.exe"
    binary = (
        str(local)
        if os.name == "nt" and local.is_file()
        else shutil.which("cloudflared")
    )
    if not binary:
        raise SystemExit("cloudflared required")
    DATA.mkdir(parents=True, exist_ok=True)
    os.environ["GUIKESONG_SYNC_DB"] = str(DATA / "public.sqlite3")
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(message)s",
        handlers=[
            RotatingFileHandler(
                DATA / "host.log", maxBytes=350000, backupCount=1, encoding="utf8"
            )
        ],
    )
    with ThreadingHTTPServer(("127.0.0.1", BRIDGE_PORT), PagesAPI) as httpd:
        httpd.endpoint = ""
        stop_event = threading.Event()
        worker = threading.Thread(target=ai_worker, args=(stop_event,), daemon=True)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        worker.start()
        log.info("Starting travel API")
        try:
            while not STOP.exists():
                try:
                    if not connect_existing(httpd):
                        run_tunnel(httpd, binary)
                except OSError:
                    log.exception("Tunnel error")
                if not STOP.exists():
                    for _ in range(60):
                        if STOP.exists():
                            break
                        time.sleep(5)
        finally:
            stop_event.set()
            httpd.shutdown()
            worker.join(12)


if __name__ == "__main__":
    main()
