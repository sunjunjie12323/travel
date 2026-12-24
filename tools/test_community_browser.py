"""Run the real community UI against an isolated HTTP fixture and disposable accounts."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from http.server import ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import server
from sync_service import SyncStore


class JournalHandler(server.H):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web"), **kwargs)

    def log_message(self, *args):
        pass


def run():
    with TemporaryDirectory() as folder, ThreadingHTTPServer(("127.0.0.1", 4194), JournalHandler) as httpd:
        server._SYNC = SyncStore(Path(folder) / "community.sqlite3")
        thread = Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            for name in ["study-community", "study-feed"]:
                subprocess.run(["node", f"tools/webprobe/{name}.cjs"], check=True, cwd=ROOT,
                               env=dict(os.environ, ISOLATED_PORT="4194", STUDIO_URL="http://127.0.0.1:4194/"))
        finally:
            httpd.shutdown()
            thread.join()


if __name__ == "__main__":
    run()
