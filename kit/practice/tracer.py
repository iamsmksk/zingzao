"""Step-by-step execution tracer for the practice page (standard library only).

Reads a JSON job on stdin: {code, driver, stdin, solution, max_steps, trace}.
Runs the learner's code (and the driver line that calls it) and prints JSON:
{steps: [{line, event, frames: [{name, line, vars}], stdout, ret}], stdout, error, truncated}
Only lines from solution.py are recorded.
"""
import io
import json
import sys
import types

MAX_ITEMS = 40


class StopTracing(Exception):
    pass


def enc(v, depth=0):
    if v is None or isinstance(v, (bool, int, float)):
        return {"t": "prim", "v": repr(v)}
    if isinstance(v, str):
        return {"t": "prim", "v": repr(v if len(v) <= 200 else v[:200] + "...")}
    if depth >= 3:
        return {"t": "prim", "v": "..."}
    if isinstance(v, (list, tuple)):
        items = [enc(x, depth + 1) for x in v[:MAX_ITEMS]]
        return {"t": "list" if isinstance(v, list) else "tuple", "items": items, "more": max(0, len(v) - MAX_ITEMS)}
    if isinstance(v, (set, frozenset)):
        items = [enc(x, depth + 1) for x in sorted(v, key=repr)[:MAX_ITEMS]]
        return {"t": "set", "items": items, "more": max(0, len(v) - MAX_ITEMS)}
    if isinstance(v, dict):
        pairs = [[repr(k), enc(x, depth + 1)] for k, x in list(v.items())[:MAX_ITEMS]]
        return {"t": "dict", "pairs": pairs, "more": max(0, len(v) - MAX_ITEMS), "cls": type(v).__name__}
    if hasattr(v, "__dict__") and not isinstance(v, type):
        fields = [[k, enc(x, depth + 1)] for k, x in list(vars(v).items())[:MAX_ITEMS]]
        return {"t": "obj", "cls": type(v).__name__, "pairs": fields}
    return {"t": "prim", "v": repr(v)[:200]}


def visible_vars(frame, is_module):
    src = frame.f_globals if is_module else frame.f_locals
    out = []
    for k, v in list(src.items()):
        if k.startswith("__") or isinstance(v, (types.ModuleType, types.FunctionType, type,
                                                 types.BuiltinFunctionType)):
            continue
        out.append([k, enc(v)])
    return out


def main():
    job = json.loads(sys.stdin.read())
    sol = job["solution"]
    max_steps = job.get("max_steps", 800)
    out = io.StringIO()
    steps = []
    result = {"steps": steps, "truncated": False, "error": None}

    def snapshot(frame, event, arg):
        chain = []
        f = frame
        while f is not None:
            if f.f_code.co_filename == sol:
                chain.append(f)
            f = f.f_back
        chain.reverse()
        frames = []
        for f in chain:
            is_mod = f.f_code.co_name == "<module>"
            frames.append({"name": "global" if is_mod else f.f_code.co_name + "()",
                           "line": f.f_lineno, "vars": visible_vars(f, is_mod)})
        step = {"line": frame.f_lineno, "event": event, "frames": frames,
                "stdout": out.getvalue()[-3000:]}
        if event == "return":
            step["ret"] = enc(arg)
        if event == "exception":
            step["exc"] = f"{arg[0].__name__}: {arg[1]}"
        steps.append(step)
        if len(steps) >= max_steps:
            result["truncated"] = True
            raise StopTracing()

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != sol:
            return None
        if event in ("line", "return", "exception"):
            snapshot(frame, event, arg)
        return tracer

    ns = {"__name__": "__main__", "__file__": sol}
    real_out, real_in = sys.stdout, sys.stdin
    sys.stdin = io.StringIO(job.get("stdin") or "")
    sys.stdout = out
    try:
        code = compile(job["code"], sol, "exec")
        driver = compile(job.get("driver") or "", "<driver>", "exec")
        if job.get("trace", True):
            sys.settrace(tracer)
        exec(code, ns)
        exec(driver, ns)
    except StopTracing:
        pass
    except SyntaxError as exc:
        result["error"] = f"SyntaxError on line {exc.lineno}: {exc.msg}"
    except BaseException as exc:
        tb = exc.__traceback__
        line = None
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == sol:
                line = tb.tb_lineno
            tb = tb.tb_next
        result["error"] = f"{type(exc).__name__}: {exc}" + (f" (line {line})" if line else "")
        result["error_line"] = line
    finally:
        sys.settrace(None)
        sys.stdout, sys.stdin = real_out, real_in
    result["stdout"] = out.getvalue()[-20000:]
    sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main()
