"""Integration test with a disposable, in-process public database. No tunnel or Git pushes."""

import json
import sys
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import host_pages as host


@pytest.fixture()
def request_pages(tmp_path, monkeypatch):
    monkeypatch.setenv("GUIKESONG_SYNC_DB", str(tmp_path / "public.sqlite3"))
    monkeypatch.setattr(host.server, "_SYNC", None)
    with ThreadingHTTPServer(("127.0.0.1", 0), host.PagesAPI) as httpd:
        httpd.endpoint = "reader.example.org"
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()

        def request(method, path, body=None, extra=None):
            headers = {
                "Host": httpd.endpoint,
                "X-Forwarded-Proto": "https",
                "Origin": host.SITE,
                "Content-Type": "application/json",
                "X-Guikesong-Sync": "1",
            }
            headers.update(extra or {})
            client = HTTPConnection(*httpd.server_address, timeout=4)
            try:
                client.request(
                    method,
                    path,
                    body=json.dumps(body) if body else None,
                    headers=headers,
                )
                res = client.getresponse()
                data = res.read()
                return res.status, res.headers, json.loads(data) if data else {}
            finally:
                client.close()

        try:
            yield request
        finally:
            httpd.shutdown()
            worker.join(3)


def test_pages_handshake_and_feed(request_pages):
    assert request_pages("GET", "/ready")[2]["site"] == "sulvji-pages-v1"
    status, headers, body = request_pages("GET", "/api/sync/journal-community/feed")
    assert status == 200 and body["ok"]
    assert headers["Access-Control-Allow-Origin"] == host.SITE
    assert headers["Access-Control-Allow-Credentials"] == "true"


def test_pages_session(request_pages):
    status, headers, _ = request_pages("OPTIONS", "/api/sync/register")
    assert (
        status == 204 and "X-Guikesong-Sync" in headers["Access-Control-Allow-Headers"]
    )
    status, headers, data = request_pages(
        "POST",
        "/api/sync/register",
        {"name": "test_reader", "password": "unit-test-only"},
    )
    assert status == 200 and data["ok"]
    cookie = headers.get("Set-Cookie")
    assert all(
        flag in cookie
        for flag in ("Secure", "HttpOnly", "SameSite=None", "Partitioned")
    )
    _, _, data = request_pages(
        "GET", "/api/sync/session", extra={"Cookie": cookie.split(";")[0]}
    )
    assert data["user"]["name"] == "test_reader"
