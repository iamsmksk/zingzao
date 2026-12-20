"""Pause, resume or stop one agent while it works. The hub writes a small control file; the agent's call looks at it every second.

Pausing freezes the Claude Code program and everything it started (no output, no work, no cost) until resumed. Nothing is lost.
Stopping ends it for good; the run then waits for the person (Retry from where it stopped keeps every finished step)."""
import json
import os
import sys
from pathlib import Path

FILE = "control.json"


def wanted(run_dir: Path, agent: str):
    """What the person asked for this agent: "pause", "stop" or None. A bad or missing file means nothing was asked."""
    try:
        d = json.loads((Path(run_dir) / FILE).read_text(encoding="utf-8"))
        v = (d.get(agent) or {}).get("do") if isinstance(d, dict) else None
        return v if v in ("pause", "stop") else None
    except (OSError, ValueError, AttributeError):
        return None


def set_wanted(run_dir: Path, agent: str, do):
    """do: "pause", "stop" or None (clear). Written whole, then renamed over the old file."""
    p = Path(run_dir) / FILE
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
        d = d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        d = {}
    if do:
        d[agent] = {"do": do}
    else:
        d.pop(agent, None)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(d), encoding="utf-8")
    os.replace(tmp, p)


def _windows_pids(root_pid: int):
    import ctypes
    from ctypes import wintypes as W

    class ENTRY(ctypes.Structure):
        _fields_ = [("dwSize", W.DWORD), ("cntUsage", W.DWORD), ("th32ProcessID", W.DWORD), ("th32DefaultHeapID", ctypes.c_size_t),
                    ("th32ModuleID", W.DWORD), ("cntThreads", W.DWORD), ("th32ParentProcessID", W.DWORD), ("pcPriClassBase", W.LONG),
                    ("dwFlags", W.DWORD), ("szExeFile", ctypes.c_wchar * 260)]
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateToolhelp32Snapshot.restype = W.HANDLE
    snap = k.CreateToolhelp32Snapshot(2, 0)
    kids, e = {}, ENTRY()
    e.dwSize = ctypes.sizeof(ENTRY)
    ok = k.Process32FirstW(snap, ctypes.byref(e))
    while ok:
        kids.setdefault(e.th32ParentProcessID, []).append(e.th32ProcessID)
        ok = k.Process32NextW(snap, ctypes.byref(e))
    k.CloseHandle(snap)
    out, todo = [], [root_pid]
    while todo:
        pid = todo.pop()
        out.append(pid)
        todo += [c for c in kids.get(pid, []) if c not in out]
    return out


def _windows_each(root_pid: int, fn_name: str):
    import ctypes
    nt, k = ctypes.WinDLL("ntdll"), ctypes.WinDLL("kernel32")
    k.OpenProcess.restype = ctypes.c_void_p
    k.OpenProcess.argtypes = [ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    fn = getattr(nt, fn_name)
    fn.argtypes = [ctypes.c_void_p]
    done = 0
    for pid in _windows_pids(root_pid):
        h = k.OpenProcess(0x0800, False, pid)  # PROCESS_SUSPEND_RESUME
        if h:
            try:
                fn(h)
                done += 1
            finally:
                k.CloseHandle(h)
    return done


def suspend_tree(p) -> bool:
    """Freezes the program and everything it started. True if anything was frozen."""
    try:
        if sys.platform == "win32":
            return _windows_each(p.pid, "NtSuspendProcess") > 0
        import signal
        os.killpg(os.getpgid(p.pid), signal.SIGSTOP)
        return True
    except Exception:  # noqa: BLE001
        return False


def resume_tree(p) -> bool:
    try:
        if sys.platform == "win32":
            return _windows_each(p.pid, "NtResumeProcess") > 0
        import signal
        os.killpg(os.getpgid(p.pid), signal.SIGCONT)
        return True
    except Exception:  # noqa: BLE001
        return False
