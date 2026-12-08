import base64, hashlib, json, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import restyle

REL = "vs/code/electron-browser/workbench/workbench.html"


class RestyleTest(unittest.TestCase):
    def setUp(self):
        self.app = Path(tempfile.mkdtemp())
        base = self.app / "resources" / "app"
        self.html = base / "out" / REL
        self.html.parent.mkdir(parents=True)
        self.html.write_bytes(b"<html><head></head><body></body>\n</html>\n")
        self.product = base / "product.json"
        self.product.write_text(json.dumps({"checksums": {REL: "old"}}), encoding="utf-8")

    def test_apply_twice_injects_once(self):
        restyle.apply(self.app)
        out = restyle.apply(self.app)
        self.assertEqual(out.read_text(encoding="utf-8").count("<!-- zing-studio -->"), 1)
        want = base64.b64encode(hashlib.sha256(out.read_bytes()).digest()).decode().rstrip("=")
        self.assertEqual(json.loads(self.product.read_text(encoding="utf-8"))["checksums"][REL], want)

    def test_remove_restores_original(self):
        before = self.html.read_bytes(), self.product.read_bytes()
        restyle.apply(self.app)
        restyle.remove(self.app)
        self.assertEqual((self.html.read_bytes(), self.product.read_bytes()), before)

    def test_missing_workbench_raises(self):
        self.html.unlink()
        with self.assertRaises(FileNotFoundError):
            restyle.apply(self.app)


if __name__ == "__main__":
    unittest.main()
