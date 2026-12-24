"""Publish only tracked browser assets or update the single public service address."""

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REMOTE = "https://github.com/sunjunjie12323/travel.git"
PAGES = "refs/heads/gh-pages"
TRACKING = "refs/remotes/origin/gh-pages"
FILES = {"index.html", "manifest.webmanifest", "cutout.js", "idb.js", "sw.js"}
DIRS = {"assets", "map", "vendor", "fonts", "journal", "icons", "demo"}
TYPES = {
    ".html",
    ".css",
    ".js",
    ".webmanifest",
    ".json",
    ".png",
    ".webp",
    ".jpg",
    ".jpeg",
    ".svg",
    ".glb",
    ".woff2",
    ".ttf",
    ".mp3",
    ".webm",
    ".mp4",
    ".wasm",
}


def git(*args, stdin=b"", index=None):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never")
    if index:
        env["GIT_INDEX_FILE"] = str(index)
    return (
        subprocess.run(
            ["git", "-c", "http.version=HTTP/1.1", *args],
            input=stdin,
            cwd=ROOT,
            env=env,
            check=True,
            timeout=150,
            stdout=subprocess.PIPE,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        .stdout.decode("utf8")
        .strip()
    )


def publish(url=None):
    if url and not re.fullmatch(r"https://[a-z0-9-]+\.trycloudflare\.com", url):
        raise ValueError("Invalid public service address")
    if (
        git("remote", "get-url", "origin") != REMOTE
        or git("remote", "get-url", "--push", "origin") != REMOTE
    ):
        raise ValueError("Unexpected repository")
    previous = git("ls-remote", "origin", PAGES).split()
    parent = previous[0] if previous else ""
    if parent:
        git("fetch", "--no-tags", "origin", PAGES + ":" + TRACKING)
    elif url:
        raise ValueError("Publish the static site first")
    with tempfile.TemporaryDirectory() as folder:
        index = Path(folder) / "pages.index"

        def blob(path, data):
            sha = git("hash-object", "-w", "--stdin", stdin=data)
            git(
                "update-index", "--add", "--cacheinfo", "100644", sha, path, index=index
            )

        if url:
            git("read-tree", parent, index=index)
            blob("service.json", (json.dumps({"origin": url}) + "\n").encode())
            message = "更新书屋在线服务地址"
        else:
            head = git("rev-parse", "refs/heads/main")
            listing = git("ls-tree", "-rz", head + ":web")
            entries = []
            for item in listing.split("\0"):
                if not item:
                    continue
                mode, name = item.split("\t", 1)
                if not mode.startswith("100644 blob "):
                    continue
                asset = name.split("/")[0] in DIRS and (
                    Path(name).suffix in TYPES or name.endswith("/LICENSE")
                )
                if name in FILES or asset:
                    entries.append((item + "\0").encode())
            git(
                "update-index",
                "-z",
                "--index-info",
                stdin=b"".join(entries),
                index=index,
            )
            blob(".nojekyll", b"")
            service = git("show", parent + ":service.json") if parent else "{}"
            blob("service.json", (service + "\n").encode())
            message = "发布书屋网页 " + head[:8]
        tree = git("write-tree", index=index)
        git("cat-file", "-e", tree + ":index.html")
        if parent and tree == git("rev-parse", parent + "^{tree}"):
            return parent
        commit = git(
            "commit-tree", tree, *(["-p", parent] if parent else []), "-m", message
        )
        git("push", "origin", commit + ":" + PAGES)
        return commit


if __name__ == "__main__":
    if len(sys.argv) != 1:
        raise SystemExit("Run without arguments to publish the main branch")
    print(publish())
