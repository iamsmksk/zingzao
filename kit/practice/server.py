"""Local practice page for the ZingZao AI coding tutor (standard library only).

    python3 practice/server.py            # opens http://127.0.0.1:8765 in your browser
    python3 practice/server.py --port 9000 --no-open

Runs only on your own computer (127.0.0.1). It runs YOUR code from this
folder, so it requires a per-launch secret token that only the page it serves
knows. Stop it with Ctrl+C.
"""
import argparse
import datetime as dt
import json
import os
import secrets
import subprocess
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
import judge  # noqa: E402
import progress  # noqa: E402

TOKEN = secrets.token_urlsafe(24)
FONTS = {"CinzelDecorative-Bold.ttf", "ChakraPetch-Regular.ttf", "ChakraPetch-SemiBold.ttf"}
PORT = 8765
STATIC = {"/": ("index.html", "text/html; charset=utf-8"),
          "/app.js": ("app.js", "text/javascript; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8"),
          "/themes.css": ("themes.css", "text/css; charset=utf-8"),
          "/hud.css": ("hud.css", "text/css; charset=utf-8"),
          "/hud.js": ("hud.js", "text/javascript; charset=utf-8"),
          "/fx.js": ("fx.js", "text/javascript; charset=utf-8"),
          "/logo.svg": ("logo.svg", "image/svg+xml")}


# ---------------------------------------------------------------- items
def list_items():
    items = []
    for base in ("exercises", "problems"):
        for dirpath, dirs, files in os.walk(os.path.join(ROOT, base)):
            dirs.sort()
            if "tests.json" in files:
                spec = judge.load_tests(dirpath)
                rel = os.path.relpath(dirpath, ROOT).replace(os.sep, "/")
                group = rel.split("/")[1]
                items.append({"id": rel, "title": spec.get("title", rel), "kind": spec.get("kind"),
                              "group": group, "pattern": spec.get("pattern"),
                              "difficulty": spec.get("difficulty"), "topic": spec.get("topic"),
                              "solved": _is_solved(spec.get("id"))})
    return items


def _note_path(spec_id):
    return os.path.join(ROOT, "progress", "notes", f"{spec_id}.md")


def _is_solved(spec_id):
    try:
        with open(_note_path(spec_id), encoding="utf-8") as f:
            return "Status: solved" in f.read()
    except OSError:
        return False


def item_folder(item_id):
    folder = os.path.realpath(os.path.join(ROOT, item_id))
    allowed = [os.path.realpath(os.path.join(ROOT, b)) for b in ("exercises", "problems")]
    if not any(folder.startswith(a + os.sep) for a in allowed) or not os.path.isfile(
            os.path.join(folder, "tests.json")):
        raise ValueError("unknown item")
    return folder


def read(path, default=""):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return default


def get_item(item_id):
    folder = item_folder(item_id)
    spec = judge.load_tests(folder)
    visible = []
    for c in spec.get("visible", []):
        visible.append({k: c[k] for k in ("args", "stdin", "ops", "expected", "raises") if k in c})
    return {"id": item_id, "spec_id": spec.get("id"), "title": spec.get("title"),
            "mode": spec.get("mode", "function"), "function": spec.get("function"),
            "class": spec.get("class"), "pattern": spec.get("pattern"),
            "difficulty": spec.get("difficulty"), "topic": spec.get("topic"),
            "readme": read(os.path.join(folder, "README.md")),
            "code": read(os.path.join(folder, "solution.py")),
            "visible": visible, "hidden_count": len(spec.get("hidden", [])),
            "notes": read(_note_path(spec.get("id")))}


def save_code(folder, code):
    with open(os.path.join(folder, "solution.py"), "w", encoding="utf-8", newline="\n") as f:
        f.write(code)


def append_note(spec_id, title, text):
    path = _note_path(spec_id)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    new = not os.path.exists(path)
    with open(path, "a", encoding="utf-8") as f:
        if new:
            f.write(f"# {title}\nStatus: in progress\nAttempts: 0\nHighest hint rung: 0\n\n")
        f.write(f"\n## {dt.date.today().isoformat()} (practice page)\n{text.strip()}\n")


def add_review(item_id, pattern, reason):
    path = os.path.join(ROOT, "progress", "review-queue.md")
    text = read(path)
    if f"| {item_id} |" in text:
        return
    tomorrow = (dt.date.today() + dt.timedelta(days=1)).isoformat()
    row = f"| {item_id} | {pattern or '-'} | {reason} | {dt.date.today().isoformat()} | {tomorrow} | 1 | open |\n"
    with open(path, "a", encoding="utf-8") as f:
        if not text.endswith("\n"):
            f.write("\n")
        f.write(row)


# ---------------------------------------------------------------- running
def _driver(item, custom):
    """Python code that calls the learner's code with one input."""
    mode = item["mode"]
    if mode == "stdio":
        return "", custom if custom else (item["visible"][0].get("stdin", "") if item["visible"] else "")
    if custom.strip():
        return f"print(repr({custom.strip()}))\n", ""
    if not item["visible"]:
        return "", ""
    case = item["visible"][0]
    if mode == "function":
        args = ", ".join(repr(a) for a in case["args"])
        return f"print(repr({item['function']}({args})))\n", ""
    lines = []
    for op, a in zip(case["ops"], case["args"]):
        call = ", ".join(repr(x) for x in a)
        if op == item["class"]:
            lines.append(f"obj = {op}({call})")
        else:
            lines.append(f"print('{op} ->', repr(obj.{op}({call})))")
    return "\n".join(lines) + "\n", ""


def default_call(item):
    """What the custom-input box starts with."""
    if not item["visible"]:
        return ""
    case = item["visible"][0]
    if item["mode"] == "stdio":
        return case.get("stdin", "")
    if item["mode"] == "function":
        return f"{item['function']}({', '.join(repr(a) for a in case['args'])})"
    return ""


def run_tracer(folder, code, driver, stdin, trace=True):
    job = {"code": code, "driver": driver, "stdin": stdin, "trace": trace,
           "solution": os.path.join(folder, "solution.py"), "max_steps": 800}
    try:
        p = subprocess.run([sys.executable, "-I", os.path.join(HERE, "tracer.py")],
                           input=json.dumps(job), capture_output=True, text=True,
                           timeout=10, cwd=folder)
    except subprocess.TimeoutExpired:
        return {"error": "Timed out after 10s. Is there an infinite loop?", "steps": []}
    if not p.stdout.strip():
        return {"error": (p.stderr.strip().splitlines() or ["tracer failed"])[-1], "steps": []}
    return json.loads(p.stdout)


def run_tests(item_id, code, hidden):
    folder = item_folder(item_id)
    save_code(folder, code)
    report = judge.run_folder(folder, include_hidden=hidden)
    for r in report["results"]:
        if r["group"] == "hidden":  # never reveal hidden inputs/outputs
            for k in ("got", "printed", "expected", "input"):
                r.pop(k, None)
            if "error" in r:
                r["error"] = r["error"].split(":")[0]
    report.pop("spec", None)
    if hidden:
        spec = judge.load_tests(folder)
        status = "all tests passed" if report["passed"] == report["total"] else \
            f"{report['passed']}/{report['total']} tests passed"
        append_note(spec["id"], spec.get("title", item_id), f"Submitted (visible + hidden): {status}.")
    return report


# ---------------------------------------------------------------- http
class Handler(BaseHTTPRequestHandler):
    server_version = "CodingTutor/1.0"

    def log_message(self, fmt, *args):  # keep the terminal quiet
        pass

    def _host_ok(self):
        host = (self.headers.get("Host") or "").lower()
        return host in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def _authorized(self):
        return self._host_ok() and secrets.compare_digest(
            self.headers.get("X-Tutor-Token", ""), TOKEN)

    def do_GET(self):
        if not self._host_ok():
            return self._send(403, {"error": "bad host"})
        url = urlparse(self.path)
        if url.path == "/favicon.ico":
            return self._send(200, read(os.path.join(HERE, "logo.svg")).encode(), "image/svg+xml")
        if url.path.startswith("/fonts/"):
            name = url.path[len("/fonts/"):]
            if name in FONTS:
                with open(os.path.join(HERE, "fonts", name), "rb") as f:
                    return self._send(200, f.read(), "font/ttf")
            return self._send(404, {"error": "not found"})
        if url.path in STATIC:
            name, ctype = STATIC[url.path]
            body = read(os.path.join(HERE, name))
            if name == "index.html":
                body = body.replace("__TUTOR_TOKEN__", TOKEN)
            return self._send(200, body.encode("utf-8"), ctype)
        if not self._authorized():
            return self._send(403, {"error": "missing token"})
        q = parse_qs(url.query)
        try:
            if url.path == "/api/items":
                return self._send(200, {"items": list_items(),
                                        "current": progress._field(read(os.path.join(ROOT, "progress", "progress-log.md")), "Current item")})
            if url.path == "/api/item":
                item = get_item(q["id"][0])
                item["default_call"] = default_call(item)
                return self._send(200, item)
            if url.path == "/api/progress":
                return self._send(200, {"summary": progress.session_summary(ROOT)})
            if url.path == "/api/stats":
                return self._send(200, progress.stats(ROOT))
        except (KeyError, ValueError) as exc:
            return self._send(400, {"error": str(exc)})
        return self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._authorized():
            return self._send(403, {"error": "missing token"})
        try:
            length = min(int(self.headers.get("Content-Length", 0)), 2_000_000)
            body = json.loads(self.rfile.read(length) or b"{}")
            path = urlparse(self.path).path
            if path == "/api/save":
                save_code(item_folder(body["id"]), body["code"])
                return self._send(200, {"ok": True})
            if path == "/api/run":
                return self._send(200, run_tests(body["id"], body["code"], bool(body.get("hidden"))))
            if path in ("/api/trace", "/api/runcode"):
                folder = item_folder(body["id"])
                save_code(folder, body["code"])
                item = get_item(body["id"])
                driver, stdin = _driver(item, body.get("custom", ""))
                return self._send(200, run_tracer(folder, body["code"], driver, stdin,
                                                  trace=(path == "/api/trace")))
            if path == "/api/note":
                folder = item_folder(body["id"])
                spec = judge.load_tests(folder)
                append_note(spec["id"], spec.get("title", body["id"]), body["text"][:5000])
                return self._send(200, {"ok": True})
            if path == "/api/hint":
                folder = item_folder(body["id"])
                spec = judge.load_tests(folder)
                rung = int(body.get("rung", 1))
                append_note(spec["id"], spec.get("title", body["id"]), f"Opened hint rung {rung} on the practice page.")
                if rung >= 4:
                    add_review(body["id"], spec.get("pattern") or spec.get("topic"), f"used hint {rung}")
                return self._send(200, {"ok": True})
        except (KeyError, ValueError, TypeError) as exc:
            return self._send(400, {"error": str(exc)})
        return self._send(404, {"error": "not found"})


def main():
    global PORT
    ap = argparse.ArgumentParser(description="Coding tutor practice page")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-open", action="store_true")
    args = ap.parse_args()
    PORT = args.port
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://127.0.0.1:{PORT}/"
    print(f"Coding tutor practice page: {url}   (Ctrl+C to stop)")
    if not args.no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
