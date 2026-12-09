"""Move Cline's icon from the (hidden) left icon bar to the right-hand side bar, next to Claude Code and Codex.

Cline declares its container under "activitybar"; Claude Code and Codex use "secondarySidebar". This rewrites that
one field in the installed copy of Cline. It is safe to run again, and it must be run again after Cline updates itself
(setup.py and install_extension.py both do).
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def patch(extensions: Path) -> list:
    done = []
    for pkg_file in sorted(extensions.glob("saoudrizwan.claude-dev-*/package.json")):
        pkg = json.loads(pkg_file.read_text(encoding="utf-8"))
        containers = pkg.get("contributes", {}).get("viewsContainers", {})
        moving = containers.get("activitybar", [])
        if not any(c.get("id") == "claude-dev-ActivityBar" for c in moving):
            continue
        keep = [c for c in moving if c.get("id") != "claude-dev-ActivityBar"]
        side = [c for c in moving if c.get("id") == "claude-dev-ActivityBar"]
        containers["secondarySidebar"] = containers.get("secondarySidebar", []) + side
        if keep:
            containers["activitybar"] = keep
        else:
            del containers["activitybar"]
        pkg_file.write_text(json.dumps(pkg, indent=2) + "\n", encoding="utf-8")
        done.append(pkg_file.parent.name)
    return done


if __name__ == "__main__":
    base = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "app"
    moved = patch(base / "data" / "extensions")
    print("Cline moved to the right-hand side bar: " + (", ".join(moved) if moved else "nothing to do"))
