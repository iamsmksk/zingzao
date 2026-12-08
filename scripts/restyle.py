"""Apply or remove the ZingZao look in the portable VSCodium only.

    python scripts/restyle.py            # apply (safe to rerun, e.g. after an update)
    python scripts/restyle.py --remove
"""
import base64, hashlib, json, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REL = "vs/code/electron-browser/workbench/workbench.html"
MARK = "<!-- zing-studio -->"
ASSETS = [ROOT / "style" / "zing-workbench.css", ROOT / "style" / "zing-fx.js", ROOT / "style" / "Sora.ttf"]
PRACTICE = ROOT / "kit" / "practice"


def _paths(app_dir):
    # Updated builds may nest resources under a commit-named folder.
    found = sorted(Path(app_dir).glob("**/resources/app/out/" + REL), key=lambda p: p.stat().st_mtime)
    if not found:
        raise FileNotFoundError(f"workbench.html not found under {app_dir}")
    html = found[-1]
    return html, html.parents[len(Path(REL).parts)] / "product.json"


def apply(app_dir):
    html, product = _paths(app_dir)
    for path in (html, product):
        orig = path.with_name(path.name + ".orig")
        # An unmarked html means a fresh install or update: back it up again.
        if MARK.encode() not in html.read_bytes():
            shutil.copyfile(path, orig)
    dest = html.parent
    for f in ASSETS + [PRACTICE / "logo.svg"] + sorted(PRACTICE.glob("fonts/*.ttf")):
        if f.is_file():
            shutil.copyfile(f, dest / f.name)
    text = html.with_name(html.name + ".orig").read_text(encoding="utf-8")
    tags = (f'{MARK}\n<link rel="stylesheet" href="./zing-workbench.css">\n'
            f'<script src="./zing-fx.js" defer></script>\n')
    html.write_bytes(text.replace("</html>", tags + "</html>").encode("utf-8"))
    data = json.loads(product.read_text(encoding="utf-8"))
    digest = base64.b64encode(hashlib.sha256(html.read_bytes()).digest()).decode().rstrip("=")
    data.setdefault("checksums", {})[REL] = digest
    product.write_text(json.dumps(data, indent="\t"), encoding="utf-8")
    return html


def remove(app_dir):
    html, product = _paths(app_dir)
    for path in (html, product):
        orig = path.with_name(path.name + ".orig")
        if orig.is_file():
            shutil.move(str(orig), str(path))


if __name__ == "__main__":
    if "--remove" in sys.argv:
        remove(ROOT / "app")
        print("ZingZao look removed.")
    else:
        print("ZingZao look applied:", apply(ROOT / "app"))
