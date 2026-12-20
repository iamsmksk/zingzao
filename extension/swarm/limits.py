"""What Claude Code says about the person's plan limits, kept in one small file so the editor can show it.

Every call Claude Code makes can report how much of the 5-hour and the weekly window is used, and when each one resets
(a rate_limit_event in its stream). Only those percentages and reset times are saved. Nothing else, and no keys.
"""
import json
import os
import tempfile
import time


def windows(info):
    """{'five_hour': {'pct': 18, 'resetsAt': 1797750000}, 'seven_day': {...}} from one rate_limit_info, or {}."""
    out = {}
    unified = info.get("unifiedWindows")
    if isinstance(unified, dict):
        for name in ("five_hour", "seven_day"):
            w = unified.get(name)
            if isinstance(w, dict) and isinstance(w.get("utilization"), (int, float)):
                out[name] = {"pct": round(w["utilization"] * 100, 1), "resetsAt": w.get("resetsAt")}
    if not out and info.get("rateLimitType") in ("five_hour", "seven_day") and isinstance(info.get("utilization"), (int, float)):
        out[info["rateLimitType"]] = {"pct": round(info["utilization"] * 100, 1), "resetsAt": info.get("resetsAt")}
    return out


def record(event, path=None, now=None):
    """Saves the windows from a rate_limit_event. Never raises: showing limits must not stop an agent."""
    try:
        path = path or os.environ.get("ZING_USAGE_FILE")
        info = (event or {}).get("rate_limit_info")
        if not path or not isinstance(info, dict):
            return False
        found = windows(info)
        if not found:
            return False
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if not isinstance(data, dict):
                data = {}
        except (OSError, ValueError):
            data = {}
        old = data.get("claude") if isinstance(data.get("claude"), dict) else {}
        merged = dict(old.get("windows") or {})
        merged.update(found)
        data["claude"] = {"at": int(now if now is not None else time.time()), "windows": merged}
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path) or ".", suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(tmp, path)
        return True
    except Exception:
        return False
