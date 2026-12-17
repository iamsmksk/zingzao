"""A spending limit for one run, so a stuck agent cannot burn money all night.

Claude Code can cap one call (--max-budget-usd) and reports what each call cost (total_cost_usd). Here each call is
given only what is left of the run's limit, and the amounts are added up in the run's log, so a run that is retried
or resumed still counts what it already used. The numbers are Claude Code's own estimates, not an invoice.
"""
import json


def cap(environ):
    try:
        v = float(environ.get("ZING_SWARM_BUDGET") or "")
    except (TypeError, ValueError):
        return None
    return v if 0.01 <= v <= 1000 else None


def flags(limit, spent):
    if limit is None:
        return []
    return ["--max-budget-usd", ("%.4f" % max(0.0001, limit - spent)).rstrip("0").rstrip(".")]


def used_up(limit, spent):
    return limit is not None and spent >= limit


def spent_in(lines):
    total = 0.0
    for line in lines:
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if isinstance(ev, dict) and ev.get("type") == "cost" and isinstance(ev.get("usd"), (int, float)):
            total += ev["usd"]
    return total


def why(limit, spent):
    return "This task reached its spending limit ($%.2f of $%.2f used, as Claude Code counts it), so the agents stopped. Nothing is lost. Raise the limit under Spending limits on the Board, then press Retry." % (spent, limit)
