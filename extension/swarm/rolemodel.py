"""Which Claude model an agent uses. Kept apart from swarm.py so it can be tested without LangGraph.

Order of choice: a "what if" for that one agent, then a model pinned to the task's card, then the model chosen for its job (planning, building, testing,
reviewing), then the single model setting for the whole swarm, then nothing (Claude Code's own default).
Only the three known model names are ever passed on, so a damaged setting cannot put anything else on a command line."""
import json

MODELS = ("haiku", "sonnet", "opus")
ROLES = ("planning", "building", "testing", "reviewing")


def role_of(agent):
    head = str(agent or "").split(":")[0]
    if head == "planner" or head.startswith("brainstorm"):
        return "planning"
    if head in ("builder", "bugfixer"):
        return "building"
    if head == "tester":
        return "testing"
    if head == "reviewer":
        return "reviewing"
    return None


def _known(value):
    value = value.strip().lower() if isinstance(value, str) else ""
    return value if value in MODELS else None


def pick(agent, whatif, environ, pinned=None):
    """pinned is the model fixed on the task's own card. It covers every agent of that run, beats the job and the one setting, and loses only to a what-if for one agent."""
    if whatif and whatif.get("model") and agent == whatif.get("agent"):
        return _known(whatif["model"])
    if _known(pinned):
        return _known(pinned)
    role = role_of(agent)
    if role:
        try:
            chosen = json.loads(environ.get("ZING_SWARM_ROLE_MODELS") or "{}")
        except ValueError:
            chosen = {}
        if isinstance(chosen, dict) and _known(chosen.get(role)):
            return _known(chosen.get(role))
    return _known(environ.get("ZING_SWARM_MODEL"))
