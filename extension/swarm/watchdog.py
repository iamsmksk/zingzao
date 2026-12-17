"""Decides when a Claude call has stopped making progress. Kept apart from swarm.py so it can be tested with a fake clock.

The old rule killed every call after a flat 10 minutes, even one that was busy doing real work. This one only stops a call
that has gone quiet (no new output) for the idle limit, warns at 80% of that, and still has one long overall cap as a backstop."""

DEFAULT_IDLE, DEFAULT_CAP = 600, 2700


def _minutes(seconds):
    m = round(seconds / 60)
    return "%d minute%s" % (m, "" if m == 1 else "s")


def kill_tree(p):
    """Stops a program and everything it started. Claude Code is often launched through a small wrapper, and ending only
    the wrapper leaves the real program running with the output still open."""
    import os
    import subprocess
    try:
        if os.name == "nt":
            subprocess.run([os.path.join(os.environ.get("SystemRoot", "C:\\Windows"), "System32", "taskkill.exe"), "/PID", str(p.pid), "/T", "/F"], capture_output=True, timeout=20)
        else:
            import signal
            os.killpg(os.getpgid(p.pid), signal.SIGKILL)
    except Exception:  # noqa: BLE001
        pass
    try:
        p.kill()
    except Exception:  # noqa: BLE001
        pass


class Watchdog:
    def __init__(self, idle=DEFAULT_IDLE, cap=DEFAULT_CAP, now=0.0):
        self.idle, self.cap, self.start, self.last, self.warned = idle, cap, now, now, False

    @staticmethod
    def limits(environ):
        def get(name, default, low, high):
            try:
                v = int(environ.get(name, ""))
            except ValueError:
                return default
            return v if low <= v <= high else default
        return get("ZING_SWARM_IDLE", DEFAULT_IDLE, 10, 7200), get("ZING_SWARM_CAP", DEFAULT_CAP, 30, 14400)

    def saw(self, now):
        self.last, self.warned = now, False

    def check(self, now):
        if now - self.start >= self.cap:
            return "stop", "timed out: it ran for more than %s, so it was stopped." % _minutes(self.cap)
        quiet = now - self.last
        if quiet >= self.idle:
            return "stop", "timed out: no sign of progress for %s, so it was stopped." % _minutes(self.idle)
        if quiet >= self.idle * 0.8 and not self.warned:
            self.warned = True
            return "warn", "No sign of progress for %s. It will be stopped at %s of quiet." % (_minutes(quiet), _minutes(self.idle))
        return None
