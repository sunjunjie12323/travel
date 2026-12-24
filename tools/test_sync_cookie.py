"""同步路由的 Cookie 流程：Set-Cookie 属性、会话失效、登出清 Cookie、未登录不读 body。

不启动服务器：直接构造 H 实例调用 _sync_route，并截获响应头。
"""
import importlib.util
import io
import json
from email.message import Message
from pathlib import Path

import pytest

from sync_service import SyncStore

SPEC = importlib.util.spec_from_file_location("guike_server_cookie", Path(__file__).parents[1] / "web/server.py")
server = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(server)

PASSWORD = "password-12345"


@pytest.fixture(autouse=True)
def _reset_limits():
    server._RATE_BUCKETS.clear()


@pytest.fixture
def store(tmp_path, monkeypatch):
    database = SyncStore(tmp_path / "sync.sqlite3")
    monkeypatch.setattr(server, "_SYNC", database)
    return database


def call(path, command="GET", body=None, token=None, content_length=None, extra_headers=None):
    handler = object.__new__(server.H)
    handler.path = path
    handler.command = command
    handler.client_address = ("127.0.0.1", 1)
    headers = Message()
    headers["Host"] = "127.0.0.1:4173"
    headers["Origin"] = "http://127.0.0.1:4173"
    if token:
        headers["Cookie"] = "gks_session=" + token
    payload = b""
    if body is not None:
        payload = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
        headers["X-Guikesong-Sync"] = "1"
    headers["Content-Length"] = str(len(payload) if content_length is None else content_length)
    for key, value in (extra_headers or {}).items():
        if key in headers:
            headers.replace_header(key, value)
        else:
            headers[key] = value
    handler.headers = headers
    handler.rfile = io.BytesIO(payload)
    captured = []

    def respond(status, data, cookie=None):
        captured.append({"status": status, "body": data, "cookie": cookie})

    handler._sync_response = respond
    handler._sync_route()
    assert len(captured) == 1
    return captured[0]


def test_register_sets_hardened_cookie(store):
    result = call("/api/sync/register", "POST", {"name": "cookie_user", "password": PASSWORD})
    assert result["status"] == 200
    cookie = result["cookie"]
    assert cookie.startswith("gks_session=")
    assert "HttpOnly" in cookie
    assert "SameSite=Strict" in cookie
    assert "Path=/api/sync" in cookie
    assert "Max-Age=86400" in cookie


def test_session_get_reports_logged_in_user(store):
    token = call("/api/sync/register", "POST", {"name": "cookie_user2", "password": PASSWORD})["cookie"]
    token = token.split(";")[0].split("=", 1)[1]
    assert call("/api/sync/session", token=token)["body"]["user"]["name"] == "cookie_user2"


def test_logout_clears_cookie_and_session(store):
    raw = call("/api/sync/register", "POST", {"name": "cookie_user3", "password": PASSWORD})["cookie"]
    token = raw.split(";")[0].split("=", 1)[1]
    out = call("/api/sync/logout", "POST", {}, token)
    assert out["status"] == 200
    assert "Max-Age=0" in out["cookie"]
    # 登出后旧 Cookie 不再有效：会话探测按契约返回 401（前端把它当预期噪声）
    assert call("/api/sync/session", token=token)["status"] == 401


def test_unauthenticated_post_returns_401_without_reading_body(store):
    result = call("/api/sync/snapshot", "POST", {"revision": 1, "snapshot": {"format": 2}})
    assert result["status"] == 401
    assert result["body"]["ok"] is False


def test_unauthenticated_post_does_not_consume_giant_body(store):
    """声明 32MiB 但没有会话：必须在读 body 之前拒绝（否则线程会被慢速上传占住）。"""
    handler = object.__new__(server.H)
    handler.path = "/api/sync/snapshot"
    handler.command = "POST"
    handler.client_address = ("127.0.0.1", 1)
    headers = Message()
    headers["Host"] = "127.0.0.1:4173"
    headers["Content-Type"] = "application/json"
    headers["X-Guikesong-Sync"] = "1"
    headers["Content-Length"] = str(server.MAX_BYTES)
    handler.headers = headers
    handler.rfile = io.BytesIO(b"")
    captured = []
    handler._sync_response = lambda status, data, cookie=None: captured.append(status)
    handler._sync_route()
    assert captured == [401]


def test_missing_sync_header_rejected(store):
    handler = object.__new__(server.H)
    handler.path = "/api/sync/register"
    handler.command = "POST"
    handler.client_address = ("127.0.0.1", 1)
    headers = Message()
    headers["Host"] = "127.0.0.1:4173"
    headers["Content-Type"] = "application/json"
    payload = json.dumps({"name": "cookie_user4", "password": PASSWORD}).encode()
    headers["Content-Length"] = str(len(payload))
    handler.headers = headers
    handler.rfile = io.BytesIO(payload)
    captured = []
    handler._sync_response = lambda status, data, cookie=None: captured.append(status)
    handler._sync_route()
    assert captured == [403]


def test_cross_origin_rejected(store):
    result = call("/api/sync/session", extra_headers={"Origin": "https://evil.example"})
    assert result["status"] == 403
