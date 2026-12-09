"""One-step setup of ZingZao on Windows. Safe to run again: your work and settings are kept.

    setup.cmd                      the usual way
    setup.cmd --no-shortcuts       do not touch the Desktop or Start menu
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / "scripts"
APP = ROOT / "app"
# Windows PowerShell by full path: another "powershell.exe" may come first on PATH.
POWERSHELL = [str(Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32/WindowsPowerShell/v1.0/powershell.exe"),
              "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]
SETTINGS = {
    "workbench.colorTheme": "ZingZao",
    "window.titleBarStyle": "custom",
    "window.menuBarVisibility": "compact",
    "window.commandCenter": True,
    "workbench.startupEditor": "none",
    "editor.fontSize": 16,
    "editor.cursorBlinking": "phase",
    "editor.cursorSmoothCaretAnimation": "on",
    "editor.smoothScrolling": True,
    "security.workspace.trust.enabled": True,
    "telemetry.telemetryLevel": "off",
    "update.mode": "manual",
}


def lessons(root):
    """The lessons live beside this folder, so updating the app never touches your work."""
    earlier = root.parent / "zing"  # the folder name used before the app was renamed
    return earlier if (earlier / "tools" / "judge.py").is_file() else root.parent / "zingzao-lessons"


def place_kit(root):
    kit = lessons(root)
    if (kit / "tools" / "judge.py").is_file():
        return kit, False
    if kit.exists() and any(kit.iterdir()):
        raise SystemExit(f"{kit} already exists and is not the ZingZao lessons folder. Move this folder somewhere else and run setup again.")
    shutil.copytree(root / "kit", kit, dirs_exist_ok=True)
    return kit, True


def write_settings(app):
    path = app / "data" / "user-data" / "User" / "settings.json"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(SETTINGS, indent=2), encoding="utf-8")


def run(*command):
    subprocess.run([str(c) for c in command], check=True)


def main(args):
    sys.stdout.reconfigure(line_buffering=True)
    if os.name != "nt":
        raise SystemExit("ZingZao is set up for Windows only.")
    if sys.version_info < (3, 10):
        raise SystemExit("Python 3.10 or newer is needed.")
    try:
        import PIL  # noqa: F401
    except ImportError:
        print("Installing Pillow (used to draw the icon)...")
        run(sys.executable, "-m", "pip", "install", "--user", "Pillow")

    print("1/5 Lessons")
    kit, new = place_kit(ROOT)
    print(("  created " if new else "  kept your existing ") + str(kit))
    print("2/5 Editor (downloads VSCodium, a few hundred MB, the first time)")
    run(*POWERSHELL, SCRIPTS / "get_vscodium.ps1")
    print("3/5 Look, name and icon (close ZingZao if it is open)")
    run(sys.executable, SCRIPTS / "restyle.py")
    run(sys.executable, SCRIPTS / "brand.py")
    write_settings(APP)
    print("4/5 Extensions")
    cli = APP / "bin" / "codium.cmd"
    run(cli, "--install-extension", next((ROOT / "kit" / "vscode-theme").glob("*.vsix")), "--force")
    run(cli, "--install-extension", "ms-python.python")
    # The coding agents for your own folders. Both are optional: skip one if its install fails.
    for agent in ("anthropic.claude-code", "openai.chatgpt", "saoudrizwan.claude-dev"):
        try:
            run(cli, "--install-extension", agent)
        except subprocess.CalledProcessError:
            print(f"   ({agent} could not be installed now; add it later from the Extensions view)")
    run(sys.executable, SCRIPTS / "patch_cline.py")  # Cline on the right, next to Claude Code and Codex
    run(sys.executable, SCRIPTS / "install_extension.py")
    print("5/5 Shortcuts")
    if "--no-shortcuts" not in args:
        run(*POWERSHELL, SCRIPTS / "make_shortcuts.ps1")
        if sys.stdin.isatty() and input("Check once a month for editor updates? [y/N] ").strip().lower() == "y":
            run(*POWERSHELL, SCRIPTS / "schedule_updates.ps1")

    print("\nZingZao is ready. Open it from the Desktop, or run ZingZao.cmd.")
    print("The first time, choose 'Yes, I trust the authors'.")
    if shutil.which("claude") and shutil.which("node") and sys.stdin.isatty() and "--no-skills" not in args \
            and input("Install the usual Claude Code skills (Superpowers, Matt Pocock, gstack, agent-skills, Spec Kit...)? [y/N] ").strip().lower() == "y":
        subprocess.run(["node", str(SCRIPTS / "install_skills.js")], check=False)
    found = [name for name in ("claude", "codex", "gemini") if shutil.which(name)]
    if found:
        print("AI found: " + ", ".join(found) + ". Sign in to it once in a terminal if you have not.")
    else:
        print("No Claude, Codex or Gemini command found. Install one and sign in, or use an API key (see README.md).")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"\nSetup stopped: a step failed ({error}). Fix the message above and run setup.cmd again.")
