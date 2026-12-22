"""Run a command so that it cannot change or delete the person's files.

Windows, tests run by node: the command runs in an AppContainer with no capabilities. It cannot read the person's
files, cannot change them, and has no network at all, not even localhost.
Windows, any other command: it runs at Low integrity. Windows then refuses any write or delete outside a throwaway
folder, but the command can still read files and use the network, and its output says so.
Other systems: not implemented. run() refuses, so the caller can say that nothing was tested.
"""
import os
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

BASIC_NOTE = "ZingZao can only fully lock down tests that node runs directly. These could read files on this computer and use the internet while they ran."
NODE_COMMAND = re.compile(r"node(?:\.exe)?\s+((?:--test|[\w.\-][\w./\\\-]*\.[cm]?js)(?:\s+[\w.*][\w./\\*\-]*)*)\s*$", re.I)

SECRET_NAME = re.compile(r"KEY|TOKEN|SECRET|PASSW|CREDENTIAL|AUTH", re.I)


class Unavailable(RuntimeError):
    pass


# Settings a harness gate asks for (for example PYTHONPATH=src, so Python tests load the agents' copy and not an editable install of the original).
EXTRA = {}
ENV_NAME = re.compile(r"[A-Z_][A-Z0-9_]{0,59}")


def gate_env(gate):
    """The `env` of a harness gate as plain text settings. Anything odd, or named like a secret, is left out."""
    raw = gate.get("env") if isinstance(gate, dict) else None
    if not isinstance(raw, dict):
        return {}
    return {k: v for k, v in list(raw.items())[:20] if isinstance(k, str) and ENV_NAME.fullmatch(k) and not SECRET_NAME.search(k) and isinstance(v, str) and len(v) <= 300 and "\n" not in v}


def clean_env(tmp: Path):
    env = {k: v for k, v in os.environ.items() if not SECRET_NAME.search(k) and k != "NODE_TEST_CONTEXT"}
    env.update(EXTRA)
    env["TEMP"] = env["TMP"] = env["TMPDIR"] = str(tmp)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return env


def locked_line(command: str):
    """The command line for running `command` in an AppContainer, or None if it is not a plain node command we can run there."""
    m = NODE_COMMAND.fullmatch(command.strip())
    exe = shutil.which("node")
    if not m or not exe:
        return None
    exe = str(Path(exe).resolve())
    roots = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)")]
    if not any(r and exe.lower().startswith(r.lower() + "\\") for r in roots):
        return None  # an AppContainer cannot read a node that lives in the person's own folders
    args = m.group(1)
    if args.startswith("--test"):
        v = re.match(r"v(\d+)", subprocess.run([exe, "--version"], capture_output=True, text=True).stdout)
        if not v or int(v.group(1)) < 22:
            return None
        # One process: node's usual child process per test file needs named pipes, which an AppContainer does not have.
        flag = "--test-isolation=none" if int(v.group(1)) >= 23 else "--experimental-test-isolation=none"
        args = "--test " + flag + args[len("--test"):]
    return '"%s" %s' % (exe, args)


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
    line = locked_line(command)
    if not line:
        code, text = _run_low(str(system32 / "cmd.exe"), command, folder, clean_env(tmp), scratch / "output.txt", timeout)
        return code, text + "\n" + BASIC_NOTE
    import ctypes as C
    from ctypes import wintypes as W
    ue, adv = C.WinDLL("userenv"), C.WinDLL("advapi32")
    ue.CreateAppContainerProfile.argtypes = [W.LPCWSTR, W.LPCWSTR, W.LPCWSTR, C.c_void_p, W.DWORD, C.POINTER(C.c_void_p)]
    ue.CreateAppContainerProfile.restype = C.c_long
    ue.DeleteAppContainerProfile.argtypes = [W.LPCWSTR]
    adv.ConvertSidToStringSidW.argtypes = [C.c_void_p, C.POINTER(W.LPWSTR)]
    name, sid, text = "zingzao.tests." + uuid.uuid4().hex, C.c_void_p(), W.LPWSTR()
    if ue.CreateAppContainerProfile(name, name, name, None, 0, C.byref(sid)):
        raise Unavailable("Windows would not create the locked box for the tests, so they were not run.")
    try:
        if not adv.ConvertSidToStringSidW(sid, C.byref(text)):
            raise Unavailable("Windows would not create the locked box for the tests, so they were not run.")
        for d in (folder, tmp):
            r = subprocess.run([str(system32 / "icacls.exe"), str(d), "/grant", "*%s:(OI)(CI)M" % text.value, "/T", "/Q"], capture_output=True)
            if r.returncode:
                raise Unavailable("Windows would not prepare the sandbox folder, so the tests were not run.")
        env = {**clean_env(tmp), "NODE_OPTIONS": "--preserve-symlinks --preserve-symlinks-main"}
        return _run_low(None, line, folder, env, scratch / "output.txt", timeout, container=sid)
    finally:
        ue.DeleteAppContainerProfile(name)


def _run_low(cmd_exe, command, folder, env, out_path, timeout, container=None):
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
    line = C.create_unicode_buffer(command if container else '"%s" /d /s /c "%s"' % (cmd_exe, command))
    pi = PROCESS_INFORMATION()

    class CAPABILITIES(C.Structure):
        _fields_ = [("Sid", C.c_void_p), ("Caps", C.c_void_p), ("Count", W.DWORD), ("Reserved", W.DWORD)]

    class STARTUPINFOEX(C.Structure):
        _fields_ = [("si", STARTUPINFO), ("attrs", C.c_void_p)]

    k32.InitializeProcThreadAttributeList.argtypes = [C.c_void_p, W.DWORD, W.DWORD, C.POINTER(C.c_size_t)]
    k32.UpdateProcThreadAttribute.argtypes = [C.c_void_p, W.DWORD, C.c_size_t, C.c_void_p, C.c_size_t, C.c_void_p, C.c_void_p]
    k32.CreateProcessW.argtypes = [W.LPCWSTR, W.LPWSTR, C.c_void_p, C.c_void_p, W.BOOL, W.DWORD, C.c_void_p, W.LPCWSTR, C.c_void_p, C.POINTER(PROCESS_INFORMATION)]
    with open(out_path, "wb") as out, open(os.devnull, "rb") as nul:
        six = STARTUPINFOEX()
        si = six.si
        si.cb, si.dwFlags = C.sizeof(six if container else si), 0x100
        if container:
            size = C.c_size_t()
            k32.InitializeProcThreadAttributeList(None, 1, 0, C.byref(size))
            attrs = C.create_string_buffer(size.value)
            caps = CAPABILITIES(container, None, 0, 0)
            check(k32.InitializeProcThreadAttributeList(attrs, 1, 0, C.byref(size)) and k32.UpdateProcThreadAttribute(attrs, 0, 0x20009, C.byref(caps), C.sizeof(caps), None, None), "locked box")
            six.attrs = C.cast(attrs, C.c_void_p)
        si.hStdInput = msvcrt.get_osfhandle(nul.fileno())
        si.hStdOutput = si.hStdError = msvcrt.get_osfhandle(out.fileno())
        os.set_handle_inheritable(si.hStdInput, True)
        os.set_handle_inheritable(si.hStdOutput, True)
        try:
            if container:
                check(k32.CreateProcessW(None, line, None, None, True, 0x08080404, block, str(folder), C.byref(six), C.byref(pi)), "start")
            else:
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
