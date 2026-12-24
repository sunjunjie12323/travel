
"""Isolated persistence, credentials and optimistic concurrency tests."""
import concurrent.futures
from contextlib import closing
import hashlib
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]))
from sync_service import SyncStore, SyncError, validate_snapshot

class SyncTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=Path(self.temp.name)/'data.sqlite3'
        self.store=SyncStore(self.path)
        self.token,self.user=self.store.authenticate('testuser','test-password-123',True)
    def tearDown(self): self.temp.cleanup()
    def test_persistence_and_secret_storage(self):
        self.store.save(self.user['id'],0,{'format':1,'stickers':[]})
        restarted=SyncStore(self.path)
        self.assertEqual(restarted.user(self.token),self.user)
        self.assertEqual(restarted.snapshot(self.user['id'])['revision'],1)
        with closing(sqlite3.connect(self.path)) as db:
            secret=db.execute('SELECT secret FROM accounts').fetchone()[0]
            token=db.execute('SELECT token FROM sessions').fetchone()[0]
        self.assertNotIn(b'test-password',secret)
        self.assertEqual(token,hashlib.sha256(self.token.encode()).hexdigest())
    def test_concurrent_updates_only_one_wins(self):
        def attempt(_):
            try: self.store.save(self.user['id'],0,{'format':1,'stickers':[]}); return 200
            except SyncError as e: return e.status
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(attempt,range(2))),[200,409])
    def test_wrong_password_expiration_and_logout(self):
        with self.assertRaises(SyncError): self.store.authenticate('testuser','wrong-password-123')
        with self.store.connect() as db: db.execute('UPDATE sessions SET expires=0')
        with self.assertRaises(SyncError): self.store.user(self.token)
        token,_=self.store.authenticate('testuser','test-password-123')
        self.store.logout(token)
        with self.assertRaises(SyncError): self.store.user(token)
    def test_reject_private_external_duplicate_and_unknown_fields(self):
        cases=[[{'id':'a','privateOnly':True}],[{'id':'a','photo':'https://example.com/p.jpg'}],[{'id':'a'},{'id':'a'}],[{'id':'a','password':'secret'}]]
        for items in cases:
            with self.subTest(items=items), self.assertRaises(SyncError):
                validate_snapshot({'format':1,'stickers':items})
    def test_delete_does_not_reset_revision(self):
        self.store.save(self.user['id'],0,{'format':1,'stickers':[{'id':'a'}]})
        self.store.save(self.user['id'],1,None)
        self.assertIsNone(self.store.snapshot(self.user['id'])['snapshot'])
        with self.assertRaises(SyncError): self.store.save(self.user['id'],0,{'format':1,'stickers':[]})

if __name__=='__main__': unittest.main(verbosity=2)

