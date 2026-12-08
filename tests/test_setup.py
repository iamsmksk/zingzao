import json, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import setup


class SetupTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp()) / "app-folder"
        (self.root / "kit" / "tools").mkdir(parents=True)
        (self.root / "kit" / "tools" / "judge.py").write_text("shipped")

    def test_lessons_are_created_once_and_never_overwritten(self):
        kit, new = setup.place_kit(self.root)
        self.assertTrue(new)
        (kit / "tools" / "judge.py").write_text("mine")
        self.assertEqual(setup.place_kit(self.root), (kit, False))
        self.assertEqual((kit / "tools" / "judge.py").read_text(), "mine")

    def test_a_new_install_uses_the_new_name_and_an_old_folder_is_kept(self):
        self.assertEqual(setup.place_kit(self.root)[0].name, "zingzao-lessons")
        earlier = self.root.parent / "zing" / "tools"
        earlier.mkdir(parents=True)
        (earlier / "judge.py").write_text("x")
        self.assertEqual(setup.place_kit(self.root), (self.root.parent / "zing", False))

    def test_an_unrelated_folder_called_zing_is_left_alone(self):
        other = self.root.parent / "zingzao-lessons"
        other.mkdir()
        (other / "holiday.txt").write_text("x")
        with self.assertRaises(SystemExit):
            setup.place_kit(self.root)
        self.assertEqual([p.name for p in other.iterdir()], ["holiday.txt"])

    def test_existing_settings_are_kept(self):
        app = self.root / "app"
        setup.write_settings(app)
        path = app / "data" / "user-data" / "User" / "settings.json"
        self.assertEqual(json.loads(path.read_text())["workbench.colorTheme"], "ZingZao")
        path.write_text("{}")
        setup.write_settings(app)
        self.assertEqual(path.read_text(), "{}")

    def test_the_shipped_kit_holds_no_learner_data(self):
        kit = ROOT / "kit"
        self.assertTrue((kit / "tools" / "judge.py").is_file())
        self.assertFalse((kit / "problems" / "my_questions").exists())
        self.assertFalse((kit / "progress" / "learner-memory.json").exists())
        self.assertNotIn("my_questions", (kit / "progress" / "review-queue.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
