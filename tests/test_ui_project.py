"""UI project endpoints: GET /api/rules and GET /api/build, read from the project root.

The spec does not give the format of `.zing/trail/trail.jsonl`; these tests take one JSON object
per line with the keys id, kind, title, status and ts, oldest first.
"""

import json

import api_support as a
import pytest

SPEC = """# A project

## Rules

| Id | Rule | Test type and name |
|---|---|---|
| MM-01 | A match has ten players. | Property test of the shape |
| MM-02 | Nobody over the cap is matched. | Plain test of the cap |
| MM-03 | No partial match. | Property test |
| MM-10 | The weight is clipped. | Plain test |

## Notes

Nothing else.
"""

SHAPE_TESTS = '''"""Also about MM-03, but no test below mentions it."""


def test_mm01_named_only():
    pass


def test_shape():
    """MM-01: the shape."""


def test_mm10_clip():
    pass


def helper_for_mm03():
    """MM-03, but this is not a test."""
'''

CAP_TESTS = '''def test_cap():
    """MM-02 and MM-01."""
'''

CARDS = [
    {"id": "c-3", "kind": "spec", "title": "Write the spec", "status": "done", "ts": "2026-01-01"},
    {"id": "c-1", "kind": "tests", "title": "Tests first", "status": "done", "ts": "2026-01-02"},
    {"id": "BUG-0001", "kind": "bug", "title": "A bug", "status": "open", "ts": "2026-01-03"},
    {"id": "c-2", "kind": "review", "title": "Review", "status": "done", "ts": "2026-01-04"},
]


def make_project(root, cards=CARDS):
    (root / "spec.md").write_text(SPEC, encoding="utf-8")
    (root / "tests").mkdir()
    (root / "tests" / "test_shape.py").write_text(SHAPE_TESTS, encoding="utf-8")
    (root / "tests" / "test_cap.py").write_text(CAP_TESTS, encoding="utf-8")
    if cards is not None:
        trail = root / ".zing" / "trail"
        trail.mkdir(parents=True)
        lines = "".join(json.dumps(card) + "\n" for card in cards)
        (trail / "trail.jsonl").write_text(lines, encoding="utf-8")
    return root


def rules_by_id(service):
    return {rule["id"]: rule for rule in a.ok(service.client.get("/api/rules"))}


@pytest.fixture
def project(tmp_path, monkeypatch):
    make_project(tmp_path)
    monkeypatch.setenv("MATCHMAKER_ROOT", str(tmp_path))
    return tmp_path


def test_rules_lists_every_spec_rule_with_its_words(project):
    rules = a.ok(a.Service().client.get("/api/rules"))

    assert [r["id"] for r in rules] == ["MM-01", "MM-02", "MM-03", "MM-10"]
    for rule in rules:
        assert set(rule) == {"id", "text", "how_tested", "tests", "covered"}
    assert rules[0]["text"] == "A match has ten players."
    assert rules[0]["how_tested"] == "Property test of the shape"
    assert rules[1]["text"] == "Nobody over the cap is matched."
    assert rules[1]["how_tested"] == "Plain test of the cap"


def test_rules_names_the_test_functions_that_mention_each_rule(project):
    rules = rules_by_id(a.Service())

    assert sorted(rules["MM-01"]["tests"]) == ["test_cap", "test_mm01_named_only", "test_shape"]
    assert rules["MM-02"]["tests"] == ["test_cap"]
    assert rules["MM-10"]["tests"] == ["test_mm10_clip"]
    assert all(rules[i]["covered"] is True for i in ("MM-01", "MM-02", "MM-10"))


def test_rules_marks_a_rule_with_no_test_as_uncovered(project):
    rule = rules_by_id(a.Service())["MM-03"]

    assert rule["tests"] == []
    assert rule["covered"] is False


def test_build_lists_the_trail_cards_newest_last(project):
    assert a.ok(a.Service().client.get("/api/build")) == CARDS


def test_build_is_empty_without_a_trail_file(tmp_path, monkeypatch):
    make_project(tmp_path, cards=None)
    monkeypatch.setenv("MATCHMAKER_ROOT", str(tmp_path))

    assert a.ok(a.Service().client.get("/api/build")) == []


def test_the_project_root_defaults_to_the_current_folder(tmp_path, monkeypatch):
    make_project(tmp_path)
    monkeypatch.delenv("MATCHMAKER_ROOT", raising=False)
    monkeypatch.chdir(tmp_path)
    service = a.Service()

    assert list(rules_by_id(service)) == ["MM-01", "MM-02", "MM-03", "MM-10"]
    assert a.ok(service.client.get("/api/build")) == CARDS


@pytest.mark.parametrize("path", ["/api/rules", "/api/build"])
def test_reading_the_project_does_not_change_redis(project, path):
    service = a.Service()

    a.ok(service.client.get(path))
    assert a.database(service.redis) == {}

    service.join_all(a.good_records(12))
    service.tick()
    before = a.database(service.redis)
    a.ok(service.client.get(path))
    assert a.database(service.redis) == before


REAL_TRAIL = [
    {"id": "BUG-0001", "kind": "bug", "title": "Tests use fakeredis", "ts": "2026-01-01"},
    {"id": "SPC-0001", "kind": "spec", "title": "Write the spec", "ts": "2026-01-02"},
    {"id": "STA-0001", "kind": "status", "title": "BUG-0001 is now fixed",
     "updates": "BUG-0001", "state": "fixed", "ts": "2026-01-03"},
    {"id": "STA-0002", "kind": "status", "title": "SPC-0001 is now done",
     "updates": "SPC-0001", "state": "done", "ts": "2026-01-04"},
    {"id": "STA-0003", "kind": "status", "title": "BUG-0001 is now open",
     "updates": "BUG-0001", "state": "open", "ts": "2026-01-05"},
    {"id": "STA-0004", "kind": "status", "title": "Nothing here",
     "updates": "GONE-0001", "state": "done", "ts": "2026-01-06"},
]


def test_build_shows_the_state_the_trail_really_writes(tmp_path, monkeypatch):
    make_project(tmp_path, cards=REAL_TRAIL)
    monkeypatch.setenv("MATCHMAKER_ROOT", str(tmp_path))

    cards = {c["id"]: c for c in a.ok(a.Service().client.get("/api/build"))}

    assert cards["SPC-0001"]["status"] == "done"
    assert cards["BUG-0001"]["status"] == "open"  # the latest change wins
    assert cards["STA-0001"]["status"] == ""  # a status line is not itself a task
    assert "GONE-0001" not in cards
