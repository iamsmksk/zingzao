"""Before you are asked to approve work on a web page, somebody should have looked at the page.

One short read-only agent call decides what to try (type here, click that). look.js does it in a headless browser and
saves a picture from before and after. Nothing here may stop a run: if it goes wrong, the approval card says so.
"""
import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import List, Literal

from pydantic import BaseModel, Field

import locked

WEB = {".html", ".htm", ".css", ".js", ".mjs"}


class Action(BaseModel):
    do: Literal["type", "click"]
    on: str = Field(min_length=1, max_length=200, description="A CSS selector.")
    text: str = Field(default="", max_length=200)


class Plan(BaseModel):
    expect: str = Field(min_length=1, max_length=300, description="What the person should see in the second picture if the work is right, in one plain sentence.")
    steps: List[Action] = Field(default_factory=list, max_length=10)


def page_for(ctx, found):
    web = [c["file"] for c in found if c["change"] != "deleted" and Path(c["file"]).suffix.lower() in WEB and not locked.judges(c["file"])]
    if not web:
        return None
    if (ctx.work / "index.html").is_file():
        pages = [f for f in web if f.lower().endswith((".html", ".htm"))]
        return pages[0] if pages and "index.html" not in web and all(f.lower().endswith((".html", ".htm")) for f in web) else "index.html"
    return next((f for f in web if f.lower().endswith((".html", ".htm"))), None)


def check(ctx, found, files_of, ask_typed, goal, diff):
    if os.environ.get("ZING_SWARM_LOOK") == "0":
        return None
    page = page_for(ctx, found)
    if not page:
        return None
    node = shutil.which("node")
    if not node:
        return {"status": "unavailable", "why": "Taking a picture of the page needs Node installed."}
    site = ctx.work.parent / "look"
    shutil.rmtree(site, ignore_errors=True)
    try:
        for rel, p in files_of(ctx.work):
            (site / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, site / rel)
        html = (site / page).read_text(encoding="utf-8", errors="replace")[:20000]
        ctx.log("looker", "Opening " + page + " to see what it looks like now.")
        plan = ask_typed("looker", Plan, "Other agents changed a small web page. Before the person approves it, a browser will open the page, take a picture, carry out your steps, and take a second picture. Choose the few steps (at most 8) that make the new work visible in the second picture, for example typing into a box and clicking a button. Use only CSS selectors that exist in the page. If the work is visible without doing anything, give no steps.\n\nWhat was asked for:\n" + goal + "\n\nThe page (" + page + "):\n" + html + "\n\nThe changes:\n" + diff[:12000] + "\n\nReply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Plan.model_json_schema()))
        job = {"dir": str(site), "out": str(ctx.dir), "page": page, "steps": [s.model_dump() for s in plan.steps]}
        env = {k: v for k, v in os.environ.items() if k != "NODE_TEST_CONTEXT"}
        r = subprocess.run([node, str(Path(__file__).with_name("look.js"))], input=json.dumps(job), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90, env=env)
        out = json.loads(r.stdout)
        return {**out, "page": page, "expect": plan.expect}
    except Exception as e:
        return {"status": "unavailable", "why": "The page could not be photographed: " + str(e)[:300]}
    finally:
        shutil.rmtree(site, ignore_errors=True)
