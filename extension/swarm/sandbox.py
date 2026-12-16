"""Run a command so that it cannot change or delete the person's files.

Windows: the command runs at Low integrity. Windows itself then refuses any write or delete outside folders that are
labelled Low, and we label only a throwaway folder. It can still read files and use the network.
Other systems: not implemented. run() refuses, so the caller can say that nothing was tested.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

SECRET_NAME = re.compile(r"KEY|TOKEN|SECRET|PASSW|CREDENTIAL|AUTH", re.I)


class Unavailable(RuntimeError):
    pass


def clean_env(tmp: Path):
    env = {k: v for k, v in os.environ.items() if not SECRET_NAME.search(k) and k != "NODE_TEST_CONTEXT"}
    env["TEMP"] = env["TMP"] = env["TMPDIR"] = str(tmp)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return env


def run(command: str, folder: Path, scratch: Path, timeout: int = 300):
    """Runs `command` in `folder`. Only `folder` and `scratch` are writable to it. Returns (exit_code, output)."""
    if sys.platform != "win32":
        raise Unavailable("The test sandbox is only built for Windows so far, so the tests were not run.")
    tmp = scratch / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    system32 = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
    for d in (folder, tmp):
        r = subprocess.run([str(system32 / "icacls.exe"), str(d), "/setintegritylevel", "(OI)(CI)L", "/T", "/Q"], capture_output=True)
        if r.returncode:
            raise Unavailable("Windows would not prepare the sandbox folder, so the tests were not run.")
    return _run_low(str(system32 / "cmd.exe"), command, folder, clean_env(tmp), scratch / "output.txt", timeout)


def _run_low(cmd_exe, command, folder, env, out_path, timeout):
    import ctypes as C
    import msvcrt
    from ctypes import wintypes as W

    k32, adv = C.WinDLL("kernel32", use_last_error=True), C.WinDLL("advapi32", use_last_error=True)

    class SID_AND_ATTRIBUTES(C.Structure):
        _fields_ = [("Sid", C.c_void_p), ("Attributes", W.DWORD)]

    class STARTUPINFO(C.Structure):
        _fields_ = [("cb", W.DWORD), ("lpReserved", W.LPWSTR), ("lpDesktop", W.LPWSTR), ("lpTitle", W.LPWSTR)] + \
                   [(n, W.DWORD) for n in ("dwX", "dwY", "dwXSize", "dwYSize", "dwXCountChars", "dwYCountChars", "dwFillAttribute", "dwFlags")] + \
                   [("wShowWindow", W.WORD), ("cbReserved2", W.WORD), ("lpReserved2", C.c_void_p), ("hStdInput", W.HANDLE), ("hStdOutput", W.HANDLE), ("hStdError", W.HANDLE)]

    class PROCESS_INFORMATION(C.Structure):
        _fields_ = [("hProcess", W.HANDLE), ("hThread", W.HANDLE), ("dwProcessId", W.DWORD), ("dwThreadId", W.DWORD)]

    class BASIC_LIMITS(C.Structure):
        _fields_ = [("PerProcessUserTimeLimit", C.c_int64), ("PerJobUserTimeLimit", C.c_int64), ("LimitFlags", W.DWORD),
                    ("MinimumWorkingSetSize", C.c_size_t), ("MaximumWorkingSetSize", C.c_size_t), ("ActiveProcessLimit", W.DWORD),
                    ("Affinity", C.c_size_t), ("PriorityClass", W.DWORD), ("SchedulingClass", W.DWORD)]

    class EXTENDED_LIMITS(C.Structure):
        _fields_ = [("Basic", BASIC_LIMITS), ("Io", C.c_uint64 * 6), ("ProcessMemoryLimit", C.c_size_t),
                    ("JobMemoryLimit", C.c_size_t), ("PeakProcessMemoryUsed", C.c_size_t), ("PeakJobMemoryUsed", C.c_size_t)]

    k32.GetCurrentProcess.restype = W.HANDLE
    k32.CreateJobObjectW.restype = W.HANDLE
    k32.CreateJobObjectW.argtypes = [C.c_void_p, W.LPCWSTR]
    k32.SetInformationJobObject.argtypes = [W.HANDLE, C.c_int, C.c_void_p, W.DWORD]
    k32.AssignProcessToJobObject.argtypes = [W.HANDLE, W.HANDLE]
    k32.ResumeThread.argtypes = [W.HANDLE]
    k32.WaitForSingleObject.argtypes = [W.HANDLE, W.DWORD]
    k32.GetExitCodeProcess.argtypes = [W.HANDLE, C.POINTER(W.DWORD)]
    k32.TerminateProcess.argtypes = [W.HANDLE, W.UINT]
    k32.CloseHandle.argtypes = [W.HANDLE]
    adv.OpenProcessToken.argtypes = [W.HANDLE, W.DWORD, C.POINTER(W.HANDLE)]
    adv.DuplicateTokenEx.argtypes = [W.HANDLE, W.DWORD, C.c_void_p, C.c_int, C.c_int, C.POINTER(W.HANDLE)]
    adv.ConvertStringSidToSidW.argtypes = [W.LPCWSTR, C.POINTER(C.c_void_p)]
    adv.SetTokenInformation.argtypes = [W.HANDLE, C.c_int, C.c_void_p, W.DWORD]
    adv.GetLengthSid.argtypes = [C.c_void_p]
    adv.CreateProcessAsUserW.argtypes = [W.HANDLE, W.LPCWSTR, W.LPWSTR, C.c_void_p, C.c_void_p, W.BOOL, W.DWORD, C.c_void_p, W.LPCWSTR, C.POINTER(STARTUPINFO), C.POINTER(PROCESS_INFORMATION)]

    def check(ok, what):
        if not ok:
            raise Unavailable("Windows would not start the sandbox (%s, error %d), so the tests were not run." % (what, C.get_last_error()))

    mine, low = W.HANDLE(), W.HANDLE()
    check(adv.OpenProcessToken(k32.GetCurrentProcess(), 0x008B, C.byref(mine)), "open token")
    check(adv.DuplicateTokenEx(mine, 0x02000000, None, 2, 1, C.byref(low)), "copy token")
    sid = C.c_void_p()
    check(adv.ConvertStringSidToSidW("S-1-16-4096", C.byref(sid)), "low label")
    label = SID_AND_ATTRIBUTES(sid, 0x20)
    check(adv.SetTokenInformation(low, 25, C.byref(label), C.sizeof(label) + adv.GetLengthSid(sid)), "lower token")

    job = k32.CreateJobObjectW(None, None)
    check(job, "job")
    limits = EXTENDED_LIMITS()
    limits.Basic.LimitFlags = 0x2000  # everything it starts dies when the job is closed
    check(k32.SetInformationJobObject(job, 9, C.byref(limits), C.sizeof(limits)), "job limits")

    block = C.create_unicode_buffer("".join("%s=%s\0" % kv for kv in sorted(env.items(), key=lambda kv: kv[0].upper())) + "\0")
    line = C.create_unicode_buffer('"%s" /d /s /c "%s"' % (cmd_exe, command))
    pi = PROCESS_INFORMATION()
    with open(out_path, "wb") as out, open(os.devnull, "rb") as nul:
        si = STARTUPINFO()
        si.cb, si.dwFlags = C.sizeof(si), 0x100
        si.hStdInput = msvcrt.get_osfhandle(nul.fileno())
        si.hStdOutput = si.hStdError = msvcrt.get_osfhandle(out.fileno())
        os.set_handle_inheritable(si.hStdInput, True)
        os.set_handle_inheritable(si.hStdOutput, True)
        try:
            check(adv.CreateProcessAsUserW(low, cmd_exe, line, None, None, True, 0x08000404, block, str(folder), C.byref(si), C.byref(pi)), "start")
            if not k32.AssignProcessToJobObject(job, pi.hProcess):
                k32.TerminateProcess(pi.hProcess, 1)
                check(False, "contain")
            k32.ResumeThread(pi.hThread)
            timed_out = k32.WaitForSingleObject(pi.hProcess, int(timeout * 1000)) != 0
            code = W.DWORD(1)
            if not timed_out:
                k32.GetExitCodeProcess(pi.hProcess, C.byref(code))
        finally:
            k32.CloseHandle(job)
            for h in (pi.hThread, pi.hProcess, low, mine):
                if h:
                    k32.CloseHandle(h)
    text = Path(out_path).read_bytes()[-20000:].decode("utf-8", "replace")
    if timed_out:
        return 1, text + "\nThe test command did not finish in %d seconds." % timeout
    return code.value, text
