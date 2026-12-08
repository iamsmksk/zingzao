"""Apply a Coding Tutor colour theme to THIS folder's VS Code settings, without installing anything.

    python3 tools/vscode_theme.py            list themes
    python3 tools/vscode_theme.py zing       apply the ZingZao colours
    python3 tools/vscode_theme.py off        remove the colours again

It writes workbench.colorCustomizations and editor.tokenColorCustomizations into
.vscode/settings.json. (The nicer way is installing vscode-theme/*.vsix and
picking the theme with Ctrl+K Ctrl+T; this script is the no-install fallback.)
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THEMES = os.path.join(ROOT, "vscode-theme", "themes")
SETTINGS = os.path.join(ROOT, ".vscode", "settings.json")


def main(argv):
    names = sorted(f.split("-color-theme")[0] for f in os.listdir(THEMES))
    if not argv:
        print(__doc__)
        for n in names:
            print(" -", n, ":", json.load(open(os.path.join(THEMES, f"{n}-color-theme.json")))["name"])
        return 0
    try:
        with open(SETTINGS, encoding="utf-8") as f:
            settings = json.load(f)
    except ValueError:
        print("Can't read .vscode/settings.json (comments in it?). Remove comments and try again.")
        return 1
    choice = argv[0].lower()
    if choice == "off":
        settings.pop("workbench.colorCustomizations", None)
        settings.pop("editor.tokenColorCustomizations", None)
        msg = "Removed theme colours."
    elif choice in names:
        theme = json.load(open(os.path.join(THEMES, f"{choice}-color-theme.json"), encoding="utf-8"))
        settings["workbench.colorTheme"] = "Default Dark Modern"
        settings["workbench.colorCustomizations"] = theme["colors"]
        settings["editor.tokenColorCustomizations"] = {"textMateRules": theme["tokenColors"]}
        msg = f"Applied {theme['name']}. VS Code updates instantly."
    else:
        print("Unknown theme. Choose one of:", ", ".join(names + ["off"]))
        return 1
    with open(SETTINGS, "w", encoding="utf-8") as f:
        json.dump(settings, f, indent=2)
    print(msg)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
