"""The page at GET /ui: one self-contained HTML file (docs/ui-spec.md)."""

import re
from html.parser import HTMLParser
from pathlib import Path

import api_support as a

PAGE_FILE = Path(__file__).resolve().parents[1] / "matchmaker" / "ui" / "index.html"
ENDPOINTS = (
    "/api/state",
    "/api/bandit",
    "/api/demo/players",
    "/api/demo/play",
    "/api/rules",
    "/api/build",
)


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.tags = []  # (name, {attribute: value})
        self.text = {"script": "", "style": "", "visible": ""}
        self._inside = "visible"
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, {name: value or "" for name, value in attrs}))
        if tag in ("script", "style"):
            self._inside = tag

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self._inside = "visible"

    def handle_data(self, data):
        self.text[self._inside] += data + " "


def fetch_page():
    response = a.Service().client.get("/ui")
    assert response.status_code == 200, f"GET /ui -> {response.status_code}: {response.text}"
    assert response.headers["content-type"].startswith("text/html")
    return response.text


def test_ui_serves_the_one_html_file():
    html = fetch_page()

    assert html.lstrip().lower().startswith("<!doctype html")
    assert html.splitlines() == PAGE_FILE.read_text(encoding="utf-8").splitlines()


def test_ui_is_served_from_any_current_folder(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    assert "<html" in fetch_page().lower()


def test_ui_has_its_css_and_javascript_inline_and_loads_nothing_else():
    html = fetch_page()
    page = Page(html)

    assert page.text["style"].strip()
    assert page.text["script"].strip()
    for tag, attrs in page.tags:
        for name in ("src", "href"):
            value = attrs.get(name, "")
            inside = not value or value.startswith(("#", "data:"))
            assert inside, f"<{tag} {name}={value!r}> loads or links to something outside the page"
    assert "@import" not in html
    # The SVG and XHTML namespaces are names, not addresses that are loaded.
    without_namespaces = html.replace("http://www.w3.org/", "")
    assert not re.search(r"(https?|wss?):", without_namespaces)
    assert not re.search(r"""(["'`]|url\()\s*//[A-Za-z0-9]""", without_namespaces)


def test_ui_shows_the_five_tabs_and_the_live_buttons():
    page = Page(fetch_page())
    visible = " ".join(page.text["visible"].split())

    for words in ("About", "Live", "Bandit", "Rules", "Build"):
        assert re.search(rf"\b{words}\b", visible), words
    for words in ("Add 10 players", "Run one tick", "Play 50 ticks"):
        assert words in visible, words


def test_ui_calls_every_endpoint_with_relative_api_urls():
    html = fetch_page()
    script = Page(html).text["script"]

    for path in ENDPOINTS:
        assert path in script, f"the page never calls {path}"
    # Every "/api/" starts its string, so no host or port is put in front of it.
    for found in re.finditer("/api/", script):
        assert script[: found.start()].endswith(('"', "'", "`")), script[
            max(found.start() - 40, 0) : found.end() + 20
        ]
    for url in re.findall(r"""\bfetch\(\s*["'`]([^"'`]*)""", script):
        assert url.startswith("/api/"), url
    assert "localhost" not in html
    assert "127.0.0.1" not in html


def test_ui_keeps_no_state_of_its_own():
    html = fetch_page()

    for store in ("localStorage", "sessionStorage", "indexedDB", "document.cookie"):
        assert store not in html


def test_reading_the_page_does_not_change_redis():
    service = a.Service()
    service.join_all(a.good_records(12))
    service.tick()
    before = a.database(service.redis)

    response = service.client.get("/ui")

    assert response.status_code == 200, response.text
    assert a.database(service.redis) == before
