"""静态服务不得暴露后端源码；代理令牌比较对非 ASCII 输入要返回 401 而不是抛异常。"""
import importlib.util
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import pytest

SPEC = importlib.util.spec_from_file_location("guike_server_static", Path(__file__).parents[1] / "web/server.py")
server = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(server)

WEB = Path(__file__).parents[1] / "web"


@pytest.fixture(scope="module")
def base_url():
    class Handler(server.H):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(WEB), **kwargs)

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield "http://127.0.0.1:%d" % httpd.server_address[1]
    httpd.shutdown()
    httpd.server_close()


def _status(url, method="GET"):
    request = urllib.request.Request(url, method=method)
    try:
        with urllib.request.urlopen(request, timeout=5) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


@pytest.mark.parametrize("path", [
    "/server.py",
    "/ai_config.py",
    "/providers/openai_compatible.py",
    "/providers/",
    "/providers",
    "/__pycache__/server.cpython-310.pyc",
    "/%73erver.py",
    "/SERVER.PY",
    "/vendor/",
])
def test_backend_files_and_listings_are_hidden(base_url, path):
    assert _status(base_url + path) == 404


def test_head_hides_backend_files(base_url):
    assert _status(base_url + "/server.py", "HEAD") == 404


@pytest.mark.parametrize("path", ["/index.html", "/app.js", "/design.css"])
def test_static_assets_still_served(base_url, path):
    assert _status(base_url + path) == 200


def _headers(url):
    request = urllib.request.Request(url)
    with urllib.request.urlopen(request, timeout=5) as response:
        return dict(response.headers)


def test_security_headers_present(base_url):
    headers = _headers(base_url + "/index.html")
    assert headers.get("X-Content-Type-Options") == "nosniff"
    assert headers.get("X-Frame-Options") == "DENY"
    assert headers.get("Referrer-Policy") == "same-origin"
    csp = headers.get("Content-Security-Policy", "")
    assert "default-src 'self'" in csp
    assert "frame-ancestors 'none'" in csp
    assert "object-src 'none'" in csp


@pytest.mark.parametrize("raw,expected", [
    ("/server.py", True),
    ("/a/b/__pycache__/x.pyc", True),
    ("/providers/ark.py", True),
    ("/x.SQLITE3", True),
    ("/..%5Cserver.py", True),
    ("/app.js", False),
    ("/index.html?v=1", False),
    ("/vendor/aholo-viewer/index.js", False),
])
def test_is_backend_path(raw, expected):
    assert server._is_backend_path(raw) is expected


def test_non_ascii_authorization_is_rejected_not_raised():
    handler = object.__new__(server.H)
    handler.client_address = ("127.0.0.1", 1)
    handler.command = "POST"
    handler.headers = {"Host": "127.0.0.1:4173", "Authorization": "Bearer é"}
    errors = []
    handler._json_error = lambda status, message: errors.append(status)
    with patch.object(server, "PROXY_TOKEN", "synthetic-test-token"):
        assert handler._authorize(server.IMAGES_PATH, server.PROXY_TOKEN, server.IMAGE_LIMIT) is False
    assert errors == [401]
