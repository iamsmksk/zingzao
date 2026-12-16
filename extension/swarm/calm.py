"""Two optional switches for a laptop that struggles with several agents (idea from cniska/agent-task).

waitWhenBusy: an agent does not start while memory or the processor is nearly full. It waits five minutes at most.
testsOneAtATime: only one agent on this computer runs tests at a time, across all folders and windows.
Both are off unless switched on in the Board tab. Standard library only.
"""
import contextlib
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

MEM_FULL, CPU_FULL, PAUSE, LONGEST = 90, 90, 10, 300


def settings_file() -> Path:
    return Path(os.environ.get("ZING_SETTINGS") or Path.home() / ".zingzao" / "settings.json")


def on(key: str) -> bool:
    try:
        return json.loads(settings_file().read_text(encoding="utf-8")).get(key) is True
    except (OSError, ValueError, AttributeError):
        return False


def reading():
    """(memory used %, processor used %). (0, 0) where it cannot be told, which means: do not wait."""
    if sys.platform != "win32":
        try:
            return 0, min(100, int(100 * os.getloadavg()[0] / (os.cpu_count() or 1)))
        except (AttributeError, OSError):
            return 0, 0
    import ctypes

    class Mem(ctypes.Structure):
        _fields_ = [("size", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in "abcdefg"]

    m = Mem()
    m.size = ctypes.sizeof(Mem)
    k = ctypes.windll.kernel32
    k.GlobalMemoryStatusEx(ctypes.byref(m))

    def times():
        idle, kernel, user = ctypes.c_ulonglong(), ctypes.c_ulonglong(), ctypes.c_ulonglong()
        k.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user))
        return idle.value, kernel.value + user.value  # kernel time includes idle time

    i0, t0 = times()
    time.sleep(0.3)
    i1, t1 = times()
    cpu = int(100 * (1 - (i1 - i0) / (t1 - t0))) if t1 > t0 else 0
    return int(m.load), max(0, min(100, cpu))


def wait_for_room(say, read=reading, sleep=time.sleep):
    if not on("waitWhenBusy"):
        return
    waited = 0
    while waited < LONGEST:
        mem, cpu = read()
        if mem < MEM_FULL and cpu < CPU_FULL:
            return
        if not waited:
            say("Your laptop is busy (memory %d%%, processor %d%%). Waiting for a quieter moment before I start." % (mem, cpu))
        sleep(PAUSE)
        waited += PAUSE


@contextlib.contextmanager
def tests_turn(say):
    if not on("testsOneAtATime"):
        yield
        return
    # An open write transaction is the lock: the operating system releases it even if this process is killed.
    path = settings_file().parent / "tests-turn.db"
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=0.2, isolation_level=None)
    said, start = False, time.time()
    try:
        while True:
            try:
                con.execute("BEGIN EXCLUSIVE")
                break
            except sqlite3.OperationalError:
                if time.time() - start > 1800:
                    break
                if not said:
                    say("Another agent is running tests. Waiting for my turn.")
                    said = True
                time.sleep(0.2)
        yield
    finally:
        con.close()
