
"""Static regression for Web backup import/export guardrails."""
from pathlib import Path
import unittest

APP = Path(__file__).parents[1] / 'web/app.js'
CORE = Path(__file__).parents[1] / 'web/core.js'

class BackupGuardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # 备份上限常量与导入实现分居 core.js / app.js，断言必须跨两个文件
        cls.text = APP.read_text(encoding='utf-8')
        cls.core = CORE.read_text(encoding='utf-8')
        cls.both = cls.core + cls.text

    def test_import_validates_schema_version_and_size(self):
        # 导入上限收敛为常量 BACKUP_MAX_BYTES（core.js），app.js 的导入/导出都用它，
        # 避免「导得出、导不回」
        self.assertIn('const BACKUP_MAX_BYTES = 128 * 1024 * 1024', self.both)
        self.assertIn('if (f.size > BACKUP_MAX_BYTES)', self.text)
        self.assertIn('blob.size > BACKUP_MAX_BYTES', self.text)
        self.assertIn('dump.app !== "guikesong-web"', self.text)
        self.assertIn('dump.version !== 2', self.text)
        self.assertIn('备份结构无效', self.text)

    def test_import_rejects_duplicate_or_external_media(self):
        self.assertRegex(self.text, r'incoming\.has\(item\.id\)')
        self.assertRegex(self.text, r'!incoming\.has\(id\)')
        self.assertIn('备份媒体归属无效', self.text)
        self.assertIn('await MediaDB.putMany(writes.map', self.text)

    def test_export_waits_media_and_warns_about_plaintext(self):
        self.assertIn('await Promise.all([...Store.data.stickers, ...(Store.data.trash || [])].map(item => MediaDB.put(item)))', self.text)
        self.assertIn('Store.saveNow();', self.text)
        self.assertIn('MediaDB.putMany(writes.map', self.text)
        self.assertIn('文件未加密', self.text)
        self.assertIn('不要发送给他人', self.text)

    def test_media_put_is_awaitable_transaction(self):
        idb = (Path(__file__).parents[1] / 'web/idb.js').read_text(encoding='utf-8')
        self.assertIn('async function put', idb)
        self.assertIn('async function putMany', idb)
        self.assertIn('records.forEach(rec => store.put(rec))', idb)
        self.assertIn('transaction.oncomplete = () => resolve()', idb)
        self.assertIn('transaction.onerror = () => reject', idb)
        self.assertIn('transaction.onabort = () => reject', idb)
        self.assertIn('async function clear', idb)

if __name__ == '__main__':
    unittest.main(verbosity=2)

