"""A short map of the project for the agents: the folders, the files, and the names of the functions and classes in each.

Made on this computer with plain text matching: no AI, no download, nothing sent anywhere. It has a hard size limit, so a big
project becomes a short map, not a copy of the code. Agents still read the full files they need with their own tools; the map
only tells them where to look, so each one does not have to explore the project again.

Left out: secrets (.env, keys, credentials), folders that are not the person's own code (node_modules, .git, build output),
and anything that is not text.
"""
import os
import re
from pathlib import Path

LIMIT = 12000          # letters in the whole map (about 3,000 tokens)
MAX_FILES = 4000       # files looked at
MAX_BYTES = 200000     # a bigger file is listed but not read
PER_FILE = 12          # names kept for one file
PER_FOLDER = 40        # files one top-level folder may take, so a bundled app or a vendor copy cannot crowd out the rest
SKIP_DIRS = {"vendor", "third_party", "site-packages", ".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build", ".idea", ".next", "target", ".mypy_cache", ".pytest_cache", ".beads", ".zing", ".vscode", "coverage", ".gradle", "out"}
SECRET = re.compile(r"(^|[\\/])(\.env[^\\/]*|.*\.(pem|key|pfx|p12)|id_rsa[^\\/]*|credentials[^\\/]*|secrets?[^\\/]*)$", re.I)

# One pattern per kind of file; the first group is the name. Plain and cheap, so it is not perfect.
PY = re.compile(r"^\s*(?:async\s+)?(?:def|class)\s+([A-Za-z_][A-Za-z0-9_]*)", re.M)
JS = re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)|^\s*(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>", re.M)
GO = re.compile(r"^func\s+(?:\([^)]*\)\s*)?([A-Za-z_][A-Za-z0-9_]*)|^type\s+([A-Za-z_][A-Za-z0-9_]*)", re.M)
RS = re.compile(r"^\s*(?:pub(?:\([a-z]+\))?\s+)?(?:async\s+)?(?:fn|struct|enum|trait|impl)\s+([A-Za-z_][A-Za-z0-9_]*)", re.M)
JAVA = re.compile(r"^\s*(?:public|private|protected|static|final|abstract|\s)*(?:class|interface|enum|record)\s+([A-Za-z_][A-Za-z0-9_]*)|^\s*(?:public|private|protected)\s+(?:static\s+)?[\w<>\[\],\s]+?\s+([a-z][A-Za-z0-9_]*)\s*\(", re.M)
MD = re.compile(r"^#{1,3}\s+(.{1,60})$", re.M)
KINDS = {".py": PY, ".js": JS, ".mjs": JS, ".cjs": JS, ".ts": JS, ".tsx": JS, ".jsx": JS, ".go": GO, ".rs": RS, ".java": JAVA, ".cs": JAVA, ".kt": JAVA, ".md": MD}
LISTED = {".json", ".toml", ".yaml", ".yml", ".html", ".css", ".txt", ".sh", ".c", ".h", ".cpp", ".rb", ".php", ".sql"} | set(KINDS)


def names_in(text, pattern):
    out, seen = [], set()
    for m in pattern.finditer(text):
        n = next((g for g in m.groups() if g), "")
        if n and n not in seen and not n.startswith("_"):
            seen.add(n)
            out.append(n)
        if len(out) >= PER_FILE:
            break
    return out


def build(root, limit=LIMIT):
    """The map as text, at most `limit` letters. Folders in order, a file per line with the names inside it."""
    root = Path(root)
    files, looked = [], {}
    for top, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith("."))
        parts = Path(top).relative_to(root).parts
        first = parts[0] if parts else ""
        looked[first] = looked.get(first, 0) + len(names)
        if first and looked[first] > 400:  # a huge folder (a bundled app, a vendor copy): its first few hundred files are enough to say what it is
            dirs[:] = []
            continue
        for n in sorted(names):
            p = Path(top) / n
            rel = p.relative_to(root).as_posix()
            if SECRET.search(rel) or p.suffix.lower() not in LISTED or ".min." in n:
                continue
            files.append((rel, p))
            if len(files) >= MAX_FILES:
                break
        if len(files) >= MAX_FILES:
            break
    # Shallow files first (they say the most about the project), and no one top-level folder takes more than its share.
    files.sort(key=lambda f: (f[0].count("/"), f[0]))
    taken, kept = {}, []
    for rel, p in files:
        top = rel.split("/")[0] if "/" in rel else ""
        taken[top] = taken.get(top, 0) + 1
        if not top or taken[top] <= PER_FOLDER:
            kept.append((rel, p))
    files = kept
    lines, used, shown = [], 0, 0
    for rel, p in files:
        said = ""
        pattern = KINDS.get(p.suffix.lower())
        try:
            if pattern and p.stat().st_size <= MAX_BYTES:
                said = ", ".join(names_in(p.read_text(encoding="utf-8", errors="replace"), pattern))
        except OSError:
            pass
        line = rel + (": " + said if said else "")
        if len(line) > 200:
            line = line[:197] + "..."
        if used + len(line) + 1 > limit:
            break
        lines.append(line)
        used += len(line) + 1
        shown += 1
    if shown < len(files):
        lines.append("(+%d more files not listed; use Glob to find them)" % (len(files) - shown))
    return "\n".join(lines)


def prefix(text):
    """What an agent is told before its job."""
    if not text:
        return ""
    return ("A map of this project, made by ZingZao (file: names of the functions and classes in it). It only shows where things are, so you do not "
            "have to explore first. Read the real files before you rely on them.\n\n" + text + "\n\n---\n\n")
