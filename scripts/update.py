"""Monthly care for ZingZao: bring the VSCodium underneath up to date without breaking it.

    python scripts/update.py             what the scheduled task runs (acts once every 28 days)
    python scripts/update.py --now       check right away
    python scripts/update.py --force     rebuild even if already on the latest version
    python scripts/update.py --rollback  go back to the version before the last update

The new editor is built in app.new and only swapped in when every step works.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

from setup import lessons

ROOT = Path(__file__).resolve().parent.parent
RELEASES = "https://api.github.com/repos/VSCodium/vscodium/releases/latest"
STATUS = lessons(ROOT) / "progress" / "zing-update.json"
LOG = ROOT / "logs" / "update.log"
# Parts of the editor the ZingZao look attaches to. If an update drops one, the look needs adapting.
HOOKS = ["window-appicon", "titlebar-left", "monaco-workbench", "pane-header", "editor-group-container"]
# Windows' own copy by full path: another program on PATH may ship a file with the same name.
POWERSHELL = os.path.join(os.environ.get("SystemRoot", "C:/Windows"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def installed(app):
    found = sorted(Path(app).glob("**/resources/app/package.json"), key=lambda p: len(p.parts))
    if not found:
        raise FileNotFoundError(f"No editor found in {app}")
    return json.loads(found[0].read_text(encoding="utf-8"))["version"]


def newer(latest, current):
    numbers = lambda v: [int(x) for x in v.split(".")]
    return numbers(latest) > numbers(current)


def due(status, today):
    return "checked" not in status or (today - date.fromisoformat(status["checked"])).days >= 28


def swap(home):
    old, new, previous = home / "app", home / "app.new", home / "app.previous"
    shutil.rmtree(previous, ignore_errors=True)
    old.rename(previous)
    try:
        new.rename(old)
    except OSError:
        previous.rename(old)
        raise


def rollback(home):
    previous = home / "app.previous"
    if not previous.exists():
        raise FileNotFoundError("There is no earlier version to go back to.")
    shutil.rmtree(home / "app.broken", ignore_errors=True)
    (home / "app").rename(home / "app.broken")
    previous.rename(home / "app")


def upgrade(home, build):
    staging = home / "app.new"
    shutil.rmtree(staging, ignore_errors=True)
    try:
        build(staging)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        raise
    swap(home)


def log(message):
    LOG.parent.mkdir(exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(f"{date.today().isoformat()}  {message}\n")
    if sys.stdout:
        print(message)


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "zing-studio-updater"}), timeout=600)


def release():
    with fetch(RELEASES) as res:
        data = json.load(res)
    assets = {a["name"]: a["browser_download_url"] for a in data["assets"]}
    version = data["tag_name"]
    name = f"VSCodium-win32-x64-{version}.zip"
    if name not in assets or name + ".sha256" not in assets:
        raise RuntimeError(f"Release {version} has no Windows zip with a checksum yet.")
    return version, name, assets[name], assets[name + ".sha256"]


def download(name, url, sha_url):
    out = ROOT / "download" / name
    out.parent.mkdir(exist_ok=True)
    with fetch(sha_url) as res:
        want = res.read().decode().split()[0].lower()
    if not (out.exists() and sha256(out) == want):
        with fetch(url) as res, out.open("wb") as f:
            shutil.copyfileobj(res, f)
    if sha256(out) != want:
        out.unlink()
        raise RuntimeError("The download did not match its checksum, so it was thrown away.")
    return out


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def missing_hooks(app):
    text = ""
    for pattern in ("**/out/vs/workbench/workbench.desktop.main.js", "**/out/vs/workbench/workbench.desktop.main.css"):
        for path in Path(app).glob(pattern):
            text += path.read_text(encoding="utf-8", errors="ignore")
    return [hook for hook in HOOKS if hook not in text]


def build_from(archive):
    sys.path.insert(0, str(ROOT / "scripts"))
    import brand
    import restyle

    def build(staging):
        with zipfile.ZipFile(archive) as z:
            z.extractall(staging)
        lost = missing_hooks(staging)
        if lost:
            raise RuntimeError("The new editor changed parts the ZingZao look uses: " + ", ".join(lost))
        shutil.copytree(ROOT / "app" / "data", staging / "data")
        restyle.apply(staging)
        brand.apply(staging)
        subprocess.run([sys.executable, str(ROOT / "scripts" / "install_extension.py"), str(staging)],
                       check=True, capture_output=True, creationflags=NO_WINDOW)
        listed = subprocess.run([str(staging / "bin" / "codium.cmd"), "--list-extensions"],
                                check=True, capture_output=True, text=True, creationflags=NO_WINDOW).stdout
        if "zing-studio" not in listed:
            raise RuntimeError("The ZingZao panels did not install into the new editor.")

    return build


def is_open():
    script = ("@(Get-Process VSCodium -ErrorAction SilentlyContinue | "
              f"Where-Object {{ $_.Path -like '{ROOT / 'app'}\\*' }}).Count")
    out = subprocess.run([POWERSHELL, "-NoProfile", "-Command", script], capture_output=True, text=True,
                         creationflags=NO_WINDOW).stdout.strip()
    return out not in ("", "0")


def tell(status, message):
    log(message)
    if STATUS.parent.is_dir():
        STATUS.write_text(json.dumps({**status, "message": message, "date": date.today().isoformat()}), encoding="utf-8")


def main(args):
    if "--rollback" in args:
        if is_open():
            return log("Close ZingZao first.")
        rollback(ROOT)
        return log("Went back to the previous version.")
    status = {}
    if STATUS.is_file():
        status = json.loads(STATUS.read_text(encoding="utf-8"))
    forced = "--force" in args
    if not (forced or "--now" in args or due(status, date.today())):
        return
    try:
        current = installed(ROOT / "app")
        version, name, url, sha_url = release()
        if not forced and not newer(version, current):
            return tell({"checked": date.today().isoformat()}, f"ZingZao is up to date ({current}).")
        if is_open():
            # No "checked" date, so the next scheduled run tries again.
            return tell({}, f"An update to {version} is ready. It installs when ZingZao is closed.")
        upgrade(ROOT, build_from(download(name, url, sha_url)))
        tell({"checked": date.today().isoformat()}, f"ZingZao was updated from {current} to {version}.")
    except Exception as exc:  # report everything: this runs with nobody watching
        tell({}, f"Update not applied, your editor is unchanged. Reason: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
