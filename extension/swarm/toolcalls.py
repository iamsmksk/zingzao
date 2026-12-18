"""What an agent really did, for working out afterwards why a run went the way it did.

The run log already says which tool an agent used. This keeps the arguments and the (shortened) result too, matched
together, in the run's own folder (which is never committed).
"""
INPUT_LIMIT, RESULT_LIMIT = 300, 600


def short(value, limit):
    text = value if isinstance(value, str) else str(value)
    return text if len(text) <= limit else text[:limit] + "…"


def events(ev, names):
    """The trace entries for one stream-json event from Claude Code. names remembers which tool each call id was."""
    out = []
    msg = ev.get("message") if isinstance(ev, dict) else None
    blocks = msg.get("content") if isinstance(msg, dict) else None
    if not isinstance(blocks, list):
        return out
    for b in blocks:
        if not isinstance(b, dict):
            continue
        if b.get("type") == "tool_use":
            names[b.get("id")] = b.get("name", "tool")
            inp = b.get("input") if isinstance(b.get("input"), dict) else {}
            out.append({"kind": "call", "tool": b.get("name", "tool"), "input": {str(k): short(v, INPUT_LIMIT) for k, v in list(inp.items())[:6]}})
        elif b.get("type") == "tool_result":
            c = b.get("content")
            if isinstance(c, list):
                c = " ".join(x.get("text", "") for x in c if isinstance(x, dict))
            out.append({"kind": "result", "tool": names.get(b.get("tool_use_id"), "tool"), "error": bool(b.get("is_error")), "text": short(c or "", RESULT_LIMIT)})
    return out
