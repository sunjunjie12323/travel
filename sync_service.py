
"""Local-development account and versioned snapshot service. No external calls."""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time

MAX_BYTES = 32 * 1024 * 1024
ALLOWED = {'id','title','note','message','province','city','place','style','cutout','placed','page','x','y','rot','scale','favorite','takenAt','date','muted','persons','frame','photo','video','frames','privateOnly','text','builtin'}
MEDIA = {'frame','photo','video','frames'}
AI_LISTS = ('guides','itineraries')
AI_MAX_RECORDS = 500
AI_MAX_RECORD_BYTES = 200 * 1024
AI_MAX_BYTES = 2 * 1024 * 1024

# 共享行程独立于个人快照：载荷上限更小，邀请码 24 小时有效。
TRIP_PAYLOAD_MAX = 2 * 1024 * 1024
TRIP_NAME_MAX = 80
INVITE_TTL = 24 * 3600
# base32（RFC 4648 去掉 0/O/1/I 易混字符）共 32 个符号，6 位约 10 亿组合。
INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
INVITE_PATTERN = re.compile(r'[%s]{6}' % INVITE_ALPHABET)

class SyncError(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message
        super().__init__(message)

def _reject_media(value, message='行程快照不能包含媒体'):
    if isinstance(value, str):
        if value.startswith('data:'): raise SyncError(400, message)
    elif isinstance(value, dict):
        for key, val in value.items():
            _reject_media(key, message); _reject_media(val, message)
    elif isinstance(value, list):
        for item in value: _reject_media(item, message)

def _trip_name(payload):
    for key in ('title', 'city'):
        value = payload.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()[:TRIP_NAME_MAX]
    return '未命名行程'

def validate_trip_payload(payload):
    """共享行程载荷：dict、序列化后 ≤2MiB、递归禁止任何内嵌媒体。"""
    if not isinstance(payload, dict): raise SyncError(400, '共享行程数据格式无效')
    _reject_media(payload, '共享行程不能包含媒体')
    try:
        encoded = json.dumps(payload, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise SyncError(400, '共享行程数据格式无效')
    if len(encoded.encode()) > TRIP_PAYLOAD_MAX: raise SyncError(413, '共享行程数据超过2MiB')
    return encoded

def _validate_ai(ai):
    if not isinstance(ai, dict) or set(ai) - set(AI_LISTS):
        raise SyncError(400, 'AI 数据包含不支持的字段')
    for name in AI_LISTS:
        records = ai.get(name, [])
        if not isinstance(records, list) or len(records) > AI_MAX_RECORDS:
            raise SyncError(400, '每类AI记录最多500条')
        seen = set()
        for record in records:
            if not isinstance(record, dict):
                raise SyncError(400, 'AI 记录格式无效')
            ident = record.get('id')
            if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', ident) or ident in seen:
                raise SyncError(400, 'AI 记录ID无效或重复')
            seen.add(ident)
            _reject_media(record)
            if len(json.dumps(record, ensure_ascii=False, allow_nan=False).encode()) > AI_MAX_RECORD_BYTES:
                raise SyncError(413, '行程数据过大')
    if len(json.dumps(ai, ensure_ascii=False, allow_nan=False).encode()) > AI_MAX_BYTES:
        raise SyncError(413, '行程数据过大')

def validate_snapshot(payload):
    if not isinstance(payload, dict): raise SyncError(400, '同步快照格式无效')
    if payload.get('format') == 1:
        if set(payload) != {'format','stickers'}: raise SyncError(400, '同步快照格式无效')
    elif payload.get('format') == 2:
        if set(payload) - {'format','stickers','ai'} or 'stickers' not in payload:
            raise SyncError(400, '同步快照格式无效')
        if 'ai' in payload: _validate_ai(payload['ai'])
    else:
        raise SyncError(400, '同步快照格式无效')
    items = payload['stickers']
    if not isinstance(items, list) or len(items) > 2000:
        raise SyncError(400, '每份快照最多2000张贴纸')
    seen = set()
    for item in items:
        if not isinstance(item, dict) or set(item) - ALLOWED:
            raise SyncError(400, '贴纸包含不支持的字段')
        ident = item.get('id')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', ident) or ident in seen:
            raise SyncError(400, '贴纸ID无效或重复')
        seen.add(ident)
        if item.get('privateOnly') not in (None, False):
            raise SyncError(400, '私密贴纸不能上传')
        for key, val in item.items():
            if key in MEDIA:
                urls = val if key == 'frames' else [val]
                if urls is None: continue
                if not isinstance(urls, list) or len(urls) > 120: raise SyncError(400, '媒体格式无效')
                for url in urls:
                    if url is None: continue
                    if not isinstance(url, str): raise SyncError(400, '媒体格式无效')
                    match = re.fullmatch(r'data:(?:image/(?:png|jpeg|webp)|video/(?:mp4|webm)(?:;codecs=[\w.,-]+)?);base64,([A-Za-z0-9+/=\s]+)', url)
                    if not match: raise SyncError(400, '仅支持内嵌照片和Live，不支持外部媒体地址')
                    try: base64.b64decode(match[1], validate=True)
                    except ValueError: raise SyncError(400, '媒体编码无效')
            elif key == 'persons':
                if not isinstance(val, list) or len(val)>3 or any(not isinstance(v,str) or len(v)>100 for v in val): raise SyncError(400, '人物字段无效')
            elif val is not None and not isinstance(val, (str, int, float, bool)):
                raise SyncError(400, '贴纸字段无效')
            elif isinstance(val, str) and len(val) > 10000:
                raise SyncError(400, '文本过长')
    encoded = json.dumps(payload, ensure_ascii=False, allow_nan=False)
    if len(encoded.encode()) > MAX_BYTES: raise SyncError(413, '快照超过32MiB，请减少照片或Live数量')
    return encoded

class _StoreConnection(sqlite3.Connection):
    """Commit or roll back first, then release file handles on every request."""
    def __exit__(self, *args):
        try:
            return super().__exit__(*args)
        finally:
            self.close()


class SyncStore:
    def __init__(self, path):
        self.path = Path(path).resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with self.connect() as db:
            db.executescript('''
            CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, salt BLOB NOT NULL, secret BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS snapshots (uid TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, payload TEXT, updated INTEGER);
            CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS trip_members (trip_id TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY(trip_id, uid));
            CREATE TABLE IF NOT EXISTS trip_invites (code TEXT PRIMARY KEY, trip_id TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS trip_members_uid ON trip_members(uid);
            CREATE INDEX IF NOT EXISTS trip_invites_trip ON trip_invites(trip_id);
            ''')
        os.chmod(self.path, 0o600)
    def connect(self):
        db=sqlite3.connect(self.path, timeout=10, factory=_StoreConnection)
        db.row_factory=sqlite3.Row
        return db
    def authenticate(self, name, password, register=False):
        if not isinstance(name,str) or not re.fullmatch(r'[a-zA-Z0-9_]{3,32}',name) or not isinstance(password,str) or not 10<=len(password)<=128:
            raise SyncError(400,'账号为3–32位字母数字下划线，密码为10–128位')
        name=name.lower()
        with self.connect() as db:
            if register:
                salt=secrets.token_bytes(16)
                secret=hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1)
                uid=secrets.token_hex(16)
                try:
                    db.execute('INSERT INTO accounts VALUES (?,?,?,?)',(uid,name,salt,secret))
                    db.execute('INSERT INTO snapshots(uid) VALUES (?)',(uid,))
                except sqlite3.IntegrityError: raise SyncError(409,'账号已存在，请登录或换一个名称')
            else:
                row=db.execute('SELECT * FROM accounts WHERE name=?',(name,)).fetchone()
                salt=row['salt'] if row else b'constant-dummy-16'
                secret=hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1)
                if not row or not hmac.compare_digest(row['secret'],secret): raise SyncError(401,'账号或密码错误')
                uid=row['id']
            token=secrets.token_urlsafe(32)
            db.execute('DELETE FROM sessions WHERE expires < ?',(int(time.time()),))
            db.execute('INSERT INTO sessions VALUES (?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),uid,int(time.time())+86400))
        return token, {'id':uid,'name':name}
    def user(self, token):
        with self.connect() as db:
            row=db.execute('SELECT a.id,a.name FROM sessions s JOIN accounts a ON a.id=s.uid WHERE s.token=? AND s.expires>?',(hashlib.sha256(token.encode()).hexdigest(),int(time.time()))).fetchone()
        if not row: raise SyncError(401,'请先登录，或重新登录已过期的会话')
        return dict(row)
    def logout(self, token):
        with self.connect() as db: db.execute('DELETE FROM sessions WHERE token=?',(hashlib.sha256(token.encode()).hexdigest(),))
    def snapshot(self, uid):
        with self.connect() as db: row=db.execute('SELECT * FROM snapshots WHERE uid=?',(uid,)).fetchone()
        return {'revision':row['revision'],'updated':row['updated'],'snapshot':json.loads(row['payload']) if row['payload'] else None}
    def save(self, uid, revision, payload):
        if type(revision) is not int or revision<0: raise SyncError(400,'版本号无效')
        encoded=validate_snapshot(payload) if payload is not None else None
        now=int(time.time())
        with self.connect() as db:
            result=db.execute('UPDATE snapshots SET revision=revision+1,payload=?,updated=? WHERE uid=? AND revision=?',(encoded,now,uid,revision))
            if result.rowcount!=1: raise SyncError(409,'另一台设备已更新快照，请先读取云端版本再确认操作')
        return {'revision':revision+1,'updated':now}

    # ---- 共享行程 ------------------------------------------------------
    def trips(self, uid):
        with self.connect() as db:
            rows=db.execute('''SELECT t.id,t.name,t.revision,t.updated,m.role,a.name AS owner_name
                FROM trips t JOIN trip_members m ON m.trip_id=t.id AND m.uid=?
                JOIN accounts a ON a.id=t.owner ORDER BY t.updated DESC''',(uid,)).fetchall()
        return {'trips':[{'id':r['id'],'name':r['name'],'revision':r['revision'],'updated':r['updated'],'role':r['role'],'ownerName':r['owner_name']} for r in rows]}

    def create_trip(self, uid, payload):
        encoded=validate_trip_payload(payload)
        now=int(time.time()); trip_id=secrets.token_hex(12)
        with self.connect() as db:
            db.execute('INSERT INTO trips VALUES (?,?,?,?,?,?)',(trip_id,uid,_trip_name(payload),encoded,1,now))
            db.execute('INSERT INTO trip_members VALUES (?,?,?,?)',(trip_id,uid,'owner',now))
        return {'id':trip_id,'revision':1}

    def trip(self, uid, trip_id):
        with self.connect() as db:
            row,role=self._member(db,trip_id,uid)
            members=db.execute('''SELECT m.uid AS id,a.name,m.role FROM trip_members m
                JOIN accounts a ON a.id=m.uid WHERE m.trip_id=? ORDER BY m.joined''',(trip_id,)).fetchall()
        return {'id':row['id'],'name':row['name'],'revision':row['revision'],'updated':row['updated'],'role':role,
                'payload':json.loads(row['payload']),'members':[{'id':m['id'],'name':m['name'],'role':m['role']} for m in members]}

    def save_trip(self, uid, trip_id, revision, payload):
        if type(revision) is not int or revision<1: raise SyncError(400,'版本号无效')
        encoded=validate_trip_payload(payload)
        now=int(time.time())
        with self.connect() as db:
            self._member(db,trip_id,uid)
            result=db.execute('UPDATE trips SET payload=?,revision=revision+1,updated=? WHERE id=? AND revision=?',(encoded,now,trip_id,revision))
            if result.rowcount!=1: raise SyncError(409,'行程已被同行更新')
        return {'revision':revision+1}

    def invite(self, uid, trip_id):
        now=int(time.time())
        with self.connect() as db:
            _row,role=self._member(db,trip_id,uid)
            if role!='owner': raise SyncError(403,'只有创建者可以邀请成员')
            # 同一条行程只保留一个有效码：先吊销旧码再签发新码。
            db.execute('DELETE FROM trip_invites WHERE trip_id=?',(trip_id,))
            for _ in range(10):
                code=''.join(secrets.choice(INVITE_ALPHABET) for _ in range(6))
                try:
                    db.execute('INSERT INTO trip_invites VALUES (?,?,?,?)',(code,trip_id,now,now+INVITE_TTL))
                    return {'code':code,'expires':now+INVITE_TTL}
                except sqlite3.IntegrityError: continue
        raise SyncError(503,'邀请码生成失败，请稍后重试')

    def join_trip(self, uid, code):
        code=code.strip().upper() if isinstance(code,str) else ''
        now=int(time.time())
        with self.connect() as db:
            if not INVITE_PATTERN.fullmatch(code): raise SyncError(404,'邀请码无效或已过期')
            invite=db.execute('SELECT trip_id FROM trip_invites WHERE code=? AND expires>?',(code,now)).fetchone()
            if not invite: raise SyncError(404,'邀请码无效或已过期')
            trip_id=invite['trip_id']
            trip=db.execute('SELECT * FROM trips WHERE id=?',(trip_id,)).fetchone()
            if not trip: raise SyncError(404,'邀请码无效或已过期')
            if self._role(db,trip_id,uid) is None:
                db.execute('INSERT INTO trip_members VALUES (?,?,?,?)',(trip_id,uid,'editor',now))
                # 一次性：加入成功即吊销，其他人无法再用同一码。
                db.execute('DELETE FROM trip_invites WHERE code=?',(code,))
        return {'id':trip['id'],'name':trip['name'],'revision':trip['revision'],'payload':json.loads(trip['payload'])}

    def leave_trip(self, uid, trip_id):
        with self.connect() as db:
            _row,role=self._member(db,trip_id,uid)
            if role=='owner': raise SyncError(400,'创建者不能退出，只能移除成员或删除行程')
            db.execute('DELETE FROM trip_members WHERE trip_id=? AND uid=?',(trip_id,uid))
        return {}

    def remove_member(self, uid, trip_id, member):
        with self.connect() as db:
            row,role=self._member(db,trip_id,uid)
            if role!='owner': raise SyncError(403,'只有创建者可以移除成员')
            if not isinstance(member,str) or not member: raise SyncError(400,'成员ID无效')
            if member==row['owner']: raise SyncError(400,'不能移除创建者')
            result=db.execute('DELETE FROM trip_members WHERE trip_id=? AND uid=?',(trip_id,member))
            if result.rowcount!=1: raise SyncError(404,'成员不存在')
        return {}

    def delete_trip(self, uid, trip_id, revision):
        if type(revision) is not int or revision<1: raise SyncError(400,'版本号无效')
        with self.connect() as db:
            _row,role=self._member(db,trip_id,uid)
            if role!='owner': raise SyncError(403,'只有创建者可以删除行程')
            result=db.execute('DELETE FROM trips WHERE id=? AND revision=?',(trip_id,revision))
            if result.rowcount!=1: raise SyncError(409,'行程已被同行更新')
            db.execute('DELETE FROM trip_members WHERE trip_id=?',(trip_id,))
            db.execute('DELETE FROM trip_invites WHERE trip_id=?',(trip_id,))
        return {}

    def _role(self, db, trip_id, uid):
        row=db.execute('SELECT role FROM trip_members WHERE trip_id=? AND uid=?',(trip_id,uid)).fetchone()
        return row['role'] if row else None

    def _member(self, db, trip_id, uid):
        """非成员与不存在的行程统一 404，避免泄露行程存在性。"""
        row=db.execute('SELECT * FROM trips WHERE id=?',(trip_id,)).fetchone()
        role=self._role(db,trip_id,uid) if row else None
        if not row or not role: raise SyncError(404,'行程不存在')
        return row,role

