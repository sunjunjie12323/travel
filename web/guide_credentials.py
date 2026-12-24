"""Host-only API configuration. No model secret is shipped with the web application."""

from __future__ import annotations

import ctypes
import os
from ctypes import wintypes
from pathlib import Path

HOME = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Sulvji" / "Guide"
SECRET = HOME / "responses.dpapi"
BASE = "https://ai.724codes.com/v1"


class Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]


def protect(data: bytes, *, decrypt=False) -> bytes:
    if os.name != "nt":
        raise OSError("DPAPI is only available on Windows")
    buf = ctypes.create_string_buffer(data)
    src = Blob(len(data), ctypes.addressof(buf))
    dst = Blob()
    method = (
        ctypes.windll.crypt32.CryptUnprotectData
        if decrypt
        else ctypes.windll.crypt32.CryptProtectData
    )
    if not method(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dst)):
        raise OSError("Windows account protection failed")
    try:
        return ctypes.string_at(dst.data, dst.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dst.data))


def read_key():
    value = os.environ.get("SULVJI_GUIDE_API_KEY", "").strip()
    if value:
        return value
    if os.name == "nt" and SECRET.is_file():
        return protect(SECRET.read_bytes(), decrypt=True).decode("ascii")
    return ""


def install(value):
    if (
        not value.startswith("sk-")
        or not value.isascii()
        or len(value) < 24
        or any(ch.isspace() for ch in value)
    ):
        raise ValueError("Invalid key format")
    payload = protect(value.encode("ascii"))
    if protect(payload, decrypt=True).decode("ascii") != value:
        raise ValueError("Failed to verify")
    HOME.mkdir(parents=True, exist_ok=True)
    tmp = SECRET.with_suffix(".new")
    tmp.write_bytes(payload)
    tmp.replace(SECRET)


if __name__ == "__main__":
    import getpass

    install(getpass.getpass("Guide API key (hidden): ").strip())
    print("Configured with Windows account protection.")
