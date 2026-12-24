"""账号闭环：改密、删号、本机管理口令重置。

覆盖：密码校验、会话失效范围、删号连带清理（快照/共享行程/成员/邀请码/会话）。
"""
import importlib.util
import io
import json
from email.message import Message
from pathlib import Path

import pytest

from sync_service import SyncError, SyncStore

SPEC = importlib.util.spec_from_file_location("guike_server_closure", Path(__file__).parents[1] / "web/server.py")
server = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(server)

PASSWORD = "password-12345"
NEW_PASSWORD = "password-67890"


@pytest.fixture(autouse=True)
def _reset_limits():
    server._RATE_BUCKETS.clear()


@pytest.fixture
def store(tmp_path):
    return SyncStore(tmp_path / "sync.sqlite3")


def account(store, name):
    token, user = store.authenticate(name, PASSWORD, True)
    return token, user


def _db(store):
    return store.connect()


# ---------------------------------------------------------------- 改密

def test_change_password_rejects_wrong_old_password(store):
    token, user = account(store, "closure_a")
    with pytest.raises(SyncError) as info:
        store.change_password(user["id"], token, "wrong-password-1", NEW_PASSWORD)
    assert info.value.status == 401


def test_change_password_rejects_short_new_password(store):
    token, user = account(store, "closure_b")
    with pytest.raises(SyncError) as info:
        store.change_password(user["id"], token, PASSWORD, "short")
    assert info.value.status == 400


def test_change_password_keeps_current_session_and_drops_others(store):
    token, user = account(store, "closure_c")
    other_token, _ = store.authenticate("closure_c", PASSWORD, False)

    store.change_password(user["id"], token, PASSWORD, NEW_PASSWORD)

    # 当前会话仍有效，另一台设备的会话被吊销
    assert store.user(token)["id"] == user["id"]
    with pytest.raises(SyncError) as info:
        store.user(other_token)
    assert info.value.status == 401

    # 旧密码不能再登录，新密码可以
    with pytest.raises(SyncError):
        store.authenticate("closure_c", PASSWORD, False)
    fresh, _ = store.authenticate("closure_c", NEW_PASSWORD, False)
    assert fresh


# ---------------------------------------------------------------- 删号

def test_delete_account_requires_password(store):
    token, user = account(store, "closure_d")
    with pytest.raises(SyncError) as info:
        store.delete_account(user["id"], "wrong-password-1")
    assert info.value.status == 401
    assert store.user(token)["id"] == user["id"]


def test_delete_account_removes_snapshot_trips_and_memberships(store):
    token, user = account(store, "closure_e")
    uid = user["id"]
    guest_token, guest = account(store, "closure_guest")

    # 自己的共享行程 + 作为成员参与别人的行程
    mine = store.create_trip(uid, {"title": "我的行程"})
    code = store.invite(uid, mine["id"])["code"]
    store.join_trip(guest["id"], code)

    theirs = store.create_trip(guest["id"], {"title": "同行的行程"})
    other_code = store.invite(guest["id"], theirs["id"])["code"]
    store.join_trip(uid, other_code)

    store.save(uid, 0, {"format": 2, "stickers": [], "ai": {"guides": [], "itineraries": []}})

    store.delete_account(uid, PASSWORD)

    with _db(store) as db:
        assert db.execute("SELECT COUNT(*) FROM accounts WHERE id=?", (uid,)).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM snapshots WHERE uid=?", (uid,)).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM sessions WHERE uid=?", (uid,)).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM trips WHERE owner=?", (uid,)).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM trip_members WHERE uid=?", (uid,)).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM trip_members WHERE trip_id=?", (mine["id"],)).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM trip_invites WHERE trip_id=?", (mine["id"],)).fetchone()[0] == 0

    # 对方的行程不受影响，但成员列表里没有我们了
    with pytest.raises(SyncError) as info:
        store.user(token)
    assert info.value.status == 401
    assert store.trip(guest["id"], theirs["id"])["payload"]["title"] == "同行的行程"


# ---------------------------------------------------------------- 本机重置

def test_reset_password_invalidates_sessions_and_allows_login(store):
    token, _ = account(store, "closure_f")
    store.reset_password("closure_f", NEW_PASSWORD)
    with pytest.raises(SyncError):
        store.user(token)
    assert store.authenticate("closure_f", NEW_PASSWORD, False)


def test_reset_password_unknown_account(store):
    with pytest.raises(SyncError) as info:
        store.reset_password("nobody_here", NEW_PASSWORD)
    assert info.value.status == 404


# ---------------------------------------------------------------- 密码强度

@pytest.mark.parametrize("weak", ["alllettersxxxxx", "1234567890123", "short"])
def test_register_rejects_weak_password(store, weak):
    with pytest.raises(SyncError) as info:
        store.authenticate("weak_user", weak, True)
    assert info.value.status == 400


def test_register_accepts_long_passphrase(store):
    token, user = store.authenticate("longpass_user", "abcdefghijklmnop", True)
    assert user["name"] == "longpass_user"
    assert token


# ---------------------------------------------------------------- Cookie Secure

def test_cookie_not_secure_by_default():
    handler = object.__new__(server.H)
    handler.headers = {"Host": "127.0.0.1:4173"}
    assert handler._cookie_secure() is False


def test_cookie_secure_with_env(monkeypatch):
    monkeypatch.setenv("GUIKESONG_COOKIE_SECURE", "1")
    handler = object.__new__(server.H)
    handler.headers = {"Host": "127.0.0.1:4173"}
    assert handler._cookie_secure() is True


def test_cookie_secure_behind_https_proxy():
    handler = object.__new__(server.H)
    handler.headers = {"Host": "example.test", "X-Forwarded-Proto": "https"}
    assert handler._cookie_secure() is True


# ---------------------------------------------------------------- HTTP 路由

def _call(store, path, body, token):
    handler = object.__new__(server.H)
    handler.path = path
    handler.command = "POST"
    handler.client_address = ("127.0.0.1", 1)
    headers = Message()
    headers["Host"] = "127.0.0.1:4173"
    headers["Origin"] = "http://127.0.0.1:4173"
    headers["Content-Type"] = "application/json"
    headers["X-Guikesong-Sync"] = "1"
    headers["Cookie"] = "gks_session=" + token
    payload = json.dumps(body).encode()
    headers["Content-Length"] = str(len(payload))
    handler.headers = headers
    handler.rfile = io.BytesIO(payload)
    captured = []

    def respond(status, data, cookie=None):
        captured.append({"status": status, "body": data, "cookie": cookie})

    handler._sync_response = respond
    monkeypatch_store(store)
    handler._sync_route()
    assert len(captured) == 1
    return captured[0]


def monkeypatch_store(store):
    server._SYNC = store


def test_http_delete_account_clears_cookie(store):
    token, _ = account(store, "closure_g")
    out = _call(store, "/api/sync/account/delete", {"password": PASSWORD}, token)
    assert out["status"] == 200
    assert "Max-Age=0" in out["cookie"]


def test_http_change_password_route(store):
    token, _ = account(store, "closure_h")
    out = _call(store, "/api/sync/password", {"old": PASSWORD, "new": NEW_PASSWORD}, token)
    assert out["status"] == 200
    assert store.authenticate("closure_h", NEW_PASSWORD, False)
