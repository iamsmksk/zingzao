import json, sys, tempfile, unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import update


def app(folder, version, marker):
    inner = folder / "abc123" / "resources" / "app"
    inner.mkdir(parents=True)
    (inner / "package.json").write_text(json.dumps({"version": version}), encoding="utf-8")
    (folder / "data").mkdir()
    (folder / "data" / "settings").write_text(marker, encoding="utf-8")
    return folder


class UpdateTest(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp())

    def test_reads_version_even_in_a_commit_folder(self):
        self.assertEqual(update.installed(app(self.home / "app", "1.2.3", "x")), "1.2.3")

    def test_versions_compare_as_numbers(self):
        self.assertTrue(update.newer("1.143.17232", "1.99.1"))
        self.assertFalse(update.newer("1.2.3", "1.2.3"))

    def test_checks_once_a_month(self):
        today = date(2026, 12, 8)
        self.assertTrue(update.due({}, today))
        self.assertFalse(update.due({"checked": "2026-11-20"}, today))
        self.assertTrue(update.due({"checked": "2026-11-08"}, today))

    def test_swap_keeps_the_old_one_and_rollback_brings_it_back(self):
        app(self.home / "app", "1.0.0", "old")
        app(self.home / "app.new", "2.0.0", "new")
        update.swap(self.home)
        self.assertEqual(update.installed(self.home / "app"), "2.0.0")
        self.assertEqual(update.installed(self.home / "app.previous"), "1.0.0")
        update.rollback(self.home)
        self.assertEqual(update.installed(self.home / "app"), "1.0.0")
        self.assertEqual((self.home / "app" / "data" / "settings").read_text(), "old")

    def test_a_failed_build_leaves_the_working_editor_alone(self):
        app(self.home / "app", "1.0.0", "old")
        def broken(staging):
            app(staging, "2.0.0", "new")
            raise RuntimeError("the look no longer fits")
        with self.assertRaises(RuntimeError):
            update.upgrade(self.home, broken)
        self.assertEqual(update.installed(self.home / "app"), "1.0.0")
        self.assertFalse((self.home / "app.new").exists())


if __name__ == "__main__":
    unittest.main()
