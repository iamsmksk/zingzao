import json, sys, tempfile, unittest
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import brand

FILES = ["resources/app/resources/win32/code.ico", "resources/app/resources/win32/code_70x70.png",
         "resources/app/out/media/code-icon.svg", "resources/app/out/media/letterpress-dark.svg"]


class BrandTest(unittest.TestCase):
    def test_apply_twice_then_remove_restores_originals(self):
        app = Path(tempfile.mkdtemp())
        for rel in FILES:
            (app / rel).parent.mkdir(parents=True, exist_ok=True)
            (app / rel).write_bytes(b"original")
        brand.apply(app)
        brand.apply(app)
        self.assertEqual(Image.open(app / FILES[1]).size, (70, 70))
        self.assertIn(b"zg", (app / FILES[2]).read_bytes())
        self.assertTrue(all((app / r).read_bytes() != b"original" for r in FILES))
        brand.remove(app)
        self.assertTrue(all((app / r).read_bytes() == b"original" for r in FILES))
        self.assertEqual(list(app.rglob("*.orig")), [])

    def test_rename_and_restore_keeps_other_product_settings(self):
        app = Path(tempfile.mkdtemp())
        product = app / "resources/app/product.json"
        product.parent.mkdir(parents=True)
        before = {"nameShort": "VSCodium", "nameLong": "VSCodium", "applicationName": "codium"}
        product.write_text(json.dumps(before), encoding="utf-8")
        brand.apply(app)
        brand.apply(app)
        now = json.loads(product.read_text(encoding="utf-8"))
        self.assertEqual((now["nameShort"], now["nameLong"], now["applicationName"]), ("ZingZao", "ZingZao", "codium"))
        brand.remove(app)
        self.assertEqual(json.loads(product.read_text(encoding="utf-8")), before)

    def test_version_text_is_replaced_without_changing_length(self):
        raw = "FileDescription\0VSCodium\0ProductName\0VSCodium\0".encode("utf-16-le")
        out = brand.rename_version(raw)
        self.assertEqual(len(out), len(raw))
        self.assertNotIn("VSCodium", out.decode("utf-16-le"))
        self.assertIn("ProductName\0ZingZao\0", out.decode("utf-16-le"))


if __name__ == "__main__":
    unittest.main()
