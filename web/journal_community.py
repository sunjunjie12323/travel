"""Travel stories. Shared tables contain only explicitly published data."""
import base64
import binascii
import io
import json
from pathlib import Path
import re
import secrets
import time
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlsplit

from sync_service import SyncError

CATEGORIES = ("旅行手记", "自然风光", "城市漫步", "当地美食", "路线攻略")
# The same catalogue drives the offline view. Never create accounts, votes
# or posts to seed the feed. Only actual readers contribute to its counts.
EDITION_PATH = Path(__file__).with_name("journal") / "editions.json"
EDITIONS = {p["id"]: p["author"] for p in json.loads(EDITION_PATH.read_text(encoding="utf-8"))}
SCHEMA = """
CREATE TABLE IF NOT EXISTS journal_follows (
    uid TEXT NOT NULL, author TEXT NOT NULL, PRIMARY KEY (uid,author)
);
CREATE TABLE IF NOT EXISTS journal_posts (
    id TEXT PRIMARY KEY, uid TEXT NOT NULL, title TEXT NOT NULL,
    place TEXT NOT NULL, category TEXT NOT NULL, text TEXT NOT NULL,
    created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journal_posts_recent ON journal_posts(created DESC,id DESC);
CREATE TABLE IF NOT EXISTS journal_likes (
    post_id TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (post_id,uid)
);
CREATE TABLE IF NOT EXISTS journal_saves (
    post_id TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (post_id,uid)
);
CREATE TABLE IF NOT EXISTS journal_photos (
    post_id TEXT NOT NULL, seq INTEGER NOT NULL, photo BLOB NOT NULL, thumb BLOB NOT NULL,
    PRIMARY KEY (post_id,seq)
);
CREATE TABLE IF NOT EXISTS journal_comments (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL, uid TEXT NOT NULL,
    text TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journal_thread ON journal_comments(post_id,created);
CREATE TABLE IF NOT EXISTS journal_flags (
    post_id TEXT NOT NULL, uid TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (post_id,uid)
);
"""
SELECT_POSTS = """
SELECT p.id,p.title,p.place,p.category,p.text,p.created,a.name AS author,
    (SELECT count(*) FROM journal_likes l JOIN accounts la ON la.id=l.uid
        WHERE l.post_id=p.id) AS likes,
    (SELECT count(*) FROM journal_comments c JOIN accounts ca ON ca.id=c.uid
        WHERE c.post_id=p.id) AS comments,
    (SELECT count(*) FROM journal_photos i WHERE i.post_id=p.id) AS images,
    EXISTS (SELECT 1 FROM journal_likes WHERE post_id=p.id AND uid=:uid) AS liked,
    EXISTS (SELECT 1 FROM journal_saves WHERE post_id=p.id AND uid=:uid) AS saved,
    p.uid=:uid AS owned
FROM journal_posts p JOIN accounts a ON a.id=p.uid
"""
KEY = r"([0-9a-f]{24})"
NOTE = r"([0-9a-f]{24}|note-[a-z]+)"


def pack(row):
    result = dict(row)
    result["date"] = datetime.fromtimestamp(result.pop("created"), timezone.utc).date().isoformat()
    return result


def field(body, key, label, limit):
    value = body.get(key)
    if not isinstance(value, str) or not 0 < len(value.strip()) <= limit:
        raise SyncError(400, f"{label}需要填写 1–{limit} 个字。")
    return value.strip()


def versions(data):
    """Make fresh RGB JPEGs without source metadata, EXIF or embedded filenames."""
    if not isinstance(data, str) or len(data) > 2_200_000 or not data.startswith("data:image/jpeg;base64,"):
        raise SyncError(400, "请使用小于 1.5 MB 的 JPEG 照片。")
    try:
        from PIL import Image
    except ImportError:
        raise SyncError(503, "服务器暂时无法处理配图，可以先发布文字。")
    try:
        raw = base64.b64decode(data.split(",", 1)[1], validate=True)
        with Image.open(io.BytesIO(raw), formats=("JPEG",)) as src:
            if max(src.size) > 1600 or len(raw) > 1_572_864:
                raise SyncError(400, "照片过大，请重新选择。")
            rgb = src.convert("RGB")
            rgb.info.clear()
            images = []
            for size in (1440, 512):
                rgb.thumbnail((size, size), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                rgb.save(buf, "JPEG", quality=88)
                images.append(buf.getvalue())
            return images
    except (ValueError, OSError, binascii.Error, Image.DecompressionBombError):
        raise SyncError(400, "无法读取这张照片。")


def subscriptions(db, uid):
    return [r[0] for r in db.execute("SELECT author FROM journal_follows WHERE uid=?", (uid,))]


def edition_state(db, uid, pid):
    row = db.execute("""
        SELECT (SELECT count(*) FROM journal_likes WHERE post_id=:pid) likes,
               (SELECT count(*) FROM journal_comments WHERE post_id=:pid) comments,
               EXISTS(SELECT 1 FROM journal_likes WHERE post_id=:pid AND uid=:uid) liked,
               EXISTS(SELECT 1 FROM journal_saves WHERE post_id=:pid AND uid=:uid) saved
        """, {"pid": pid, "uid": uid}).fetchone()
    return dict(row, id=pid, author=EDITIONS[pid], owned=False)


def one(db, uid, post_id):
    if post_id in EDITIONS:
        return edition_state(db, uid, post_id)
    row = db.execute(SELECT_POSTS + " WHERE p.id=:pid", {"uid": uid, "pid": post_id}).fetchone()
    if not row:
        raise SyncError(404, "游记已撤回或不存在。")
    return pack(row)


def feed(db, user, params):
    def value(key):
        return params.get(key, [""])[0].strip()

    group, category = value("tab"), value("category")
    if category and category not in CATEGORIES:
        raise SyncError(400, "分类不存在。")
    uid = user["id"] if user else ""
    if group in ("mine", "saved") and not user:
        raise SyncError(401, "登录后可以查看。")
    q = value("q")[:64]
    page = value("start") or "0"
    if not page.isdecimal() or len(page) > 8:
        raise SyncError(400, "页码无效。")
    offset = min(1000000, int(page))
    rows = db.execute(SELECT_POSTS + """
        WHERE (:category='' OR p.category=:category)
        AND (:tab!='mine' OR p.uid=:uid)
        AND (:author='' OR a.name=:author)
        AND (:tab!='following' OR EXISTS (
            SELECT 1 FROM journal_follows j WHERE j.uid=:uid AND j.author=a.name))
        AND (:tab!='saved' OR EXISTS (SELECT 1 FROM journal_saves s WHERE s.uid=:uid AND s.post_id=p.id))
        AND NOT EXISTS (SELECT 1 FROM journal_flags f WHERE f.uid=:uid AND f.post_id=p.id)
        AND (:q='' OR instr(lower(p.title||' '||p.place||' '||p.text||' '||a.name),lower(:q))>0)
        ORDER BY p.created DESC,p.id DESC LIMIT 19 OFFSET :start""",
        {"category": category, "uid": uid, "tab": group, "author": value("author")[:32], "q": q, "start": offset}).fetchall()
    return {"posts": [pack(r) for r in rows[:18]], "more": len(rows) > 18,
            "viewer": user["name"] if user else "", "version": 2, "social": True,
            "following": subscriptions(db, uid),
            "editions": [edition_state(db, uid, pid) for pid in EDITIONS] if not offset else []}


def route(store, user, method, path, body):
    url = urlsplit(path)
    action = url.path.removeprefix("/api/sync/journal-community/")
    uid = user["id"] if user else ""
    if method == "GET":
        with store.connect() as db:
            db.executescript(SCHEMA)
            if action == "feed":
                return feed(db, user, parse_qs(url.query))
            media = re.fullmatch(KEY + r"/(photo|thumb)/([0-3])", action)
            if media:
                pid, kind, index = media.groups()
                row = db.execute(f"""SELECT i.{kind} FROM journal_photos i
                    JOIN journal_posts p ON p.id=i.post_id JOIN accounts a ON a.id=p.uid
                    WHERE i.post_id=? AND i.seq=?""", (pid, int(index))).fetchone()
                if not row:
                    raise SyncError(404, "图片不存在。")
                return row[0]
            if re.fullmatch(NOTE, action):
                story = one(db, uid, action)
                comments = db.execute("""
                    SELECT c.id,c.text,c.created,a.name AS author,c.uid=? AS owned
                    FROM journal_comments c JOIN accounts a ON c.uid=a.id
                    WHERE c.post_id=? ORDER BY c.created DESC,c.rowid DESC LIMIT 100""",
                    (uid, action)).fetchall()
                return {"post": story, "social": True, "following": subscriptions(db, uid), "comments": [pack(c) for c in comments],
                        "viewer": user["name"] if user else ""}
        raise SyncError(404, "接口不存在。")
    if method != "POST":
        raise SyncError(404, "接口不存在。")
    if not user:
        raise SyncError(401, "请先登录。")
    if action == "publish":
        if "author" in body and body["author"] != user["name"]:
            raise SyncError(409, "账号已变更，请返回并再次预览。")
        title = field(body, "title", "标题", 54)
        place = field(body, "place", "地点", 40)
        text = field(body, "text", "正文", 2400)
        category = body.get("category")
        if category not in CATEGORIES:
            raise SyncError(400, "分类不存在。")
        if body.get("privateOnly"):
            raise SyncError(400, "不能发布私密记录。")
        photos = body.get("images", [])
        if not isinstance(photos, list) or len(photos) > 4:
            raise SyncError(400, "最多选择 4 张照片。")
        pictures = [versions(v) for v in photos]
    now = int(time.time())
    with store.connect() as db:
        db.executescript(SCHEMA)
        db.execute("BEGIN IMMEDIATE")
        if action == "publish":
            if db.execute("SELECT count(*) FROM journal_posts WHERE uid=? AND created>?",
                          (uid, now - 60)).fetchone()[0] >= 6:
                raise SyncError(429, "发布太频繁，请稍后再试。")
            pid = secrets.token_hex(12)
            db.execute("INSERT INTO journal_posts VALUES (?,?,?,?,?,?,?)",
                       (pid, uid, title, place, category, text, now))
            db.executemany("INSERT INTO journal_photos VALUES (?,?,?,?)",
                           [(pid, n, *photo) for n, photo in enumerate(pictures)])
            return {"id": pid}
        if action == "follow":
            author = field(body, "author", "作者", 32)
            enabled = body.get("following")
            if type(enabled) is not bool or author == user["name"]:
                raise SyncError(400, "请确认关注的作者。")
            if enabled:
                if author not in EDITIONS.values() and not db.execute(
                    """SELECT 1 FROM journal_posts p JOIN accounts a ON a.id=p.uid
                       WHERE a.name=? LIMIT 1""", (author,)).fetchone():
                    raise SyncError(404, "作者暂无公开笔记。")
                db.execute("INSERT OR IGNORE INTO journal_follows VALUES (?,?)", (uid, author))
            else:
                db.execute("DELETE FROM journal_follows WHERE uid=? AND author=?", (uid, author))
            return {"following": subscriptions(db, uid)}
        match = re.fullmatch(NOTE + r"/(like|save|withdraw|comment|flag|remove-comment)", action)
        if not match:
            raise SyncError(404, "接口不存在。")
        pid, operation = match.groups()
        post = one(db, uid, pid)
        if pid in EDITIONS and operation == "flag":
            raise SyncError(400, "编辑精选不接受投稿举报。")
        if operation == "withdraw":
            if not post["owned"]:
                raise SyncError(403, "只有作者可以撤回。")
            for table in ("likes", "saves", "comments", "photos", "flags"):
                db.execute(f"DELETE FROM journal_{table} WHERE post_id=?", (pid,))
            db.execute("DELETE FROM journal_posts WHERE id=?", (pid,))
            return {}
        if operation == "comment":
            text = field(body, "text", "评论", 360)
            if db.execute("SELECT count(*) FROM journal_comments WHERE uid=? AND created>?",
                          (uid, now - 60)).fetchone()[0] >= 15:
                raise SyncError(429, "留言太频繁，请稍后再试。")
            db.execute("INSERT INTO journal_comments VALUES (?,?,?,?,?)",
                       (secrets.token_hex(12), pid, uid, text, now))
        elif operation == "remove-comment":
            db.execute("DELETE FROM journal_comments WHERE id=? AND post_id=? AND (uid=? OR ?)",
                       (body.get("id"), pid, uid, post["owned"]))
        elif operation == "flag":
            db.execute("INSERT OR IGNORE INTO journal_flags VALUES (?,?,?)", (pid, uid, now))
        else:
            table, key = ("likes", "liked") if operation == "like" else ("saves", "saved")
            enabled = body.get(key)
            if type(enabled) is not bool:
                raise SyncError(400, "缺少操作状态。")
            if enabled:
                db.execute(f"INSERT OR IGNORE INTO journal_{table} VALUES (?,?)", (pid, uid))
            else:
                db.execute(f"DELETE FROM journal_{table} WHERE post_id=? AND uid=?", (pid, uid))
        return {"post": one(db, uid, pid)}

