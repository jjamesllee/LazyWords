"""Run a fixture browser on a private Windows desktop with automatic process cleanup."""

import ctypes as c
from ctypes import wintypes as w
import os
from pathlib import Path
import subprocess
import sys
from uuid import uuid4


class StartupInfo(c.Structure):
    _fields_ = [
        ("size", w.DWORD), ("reserved", w.LPWSTR), ("desktop", w.LPWSTR), ("title", w.LPWSTR),
        ("x", w.DWORD), ("y", w.DWORD), ("width", w.DWORD), ("height", w.DWORD),
        ("columns", w.DWORD), ("rows", w.DWORD), ("fill", w.DWORD), ("flags", w.DWORD),
        ("show", w.WORD), ("reserved_size", w.WORD), ("reserved_bytes", c.c_void_p),
        ("stdin", w.HANDLE), ("stdout", w.HANDLE), ("stderr", w.HANDLE),
    ]


class ProcessInfo(c.Structure):
    _fields_ = [("process", w.HANDLE), ("thread", w.HANDLE), ("pid", w.DWORD), ("tid", w.DWORD)]


class BasicJobLimits(c.Structure):
    _fields_ = [
        ("process_time", c.c_longlong), ("job_time", c.c_longlong), ("flags", w.DWORD),
        ("min_working_set", c.c_size_t), ("max_working_set", c.c_size_t),
        ("active_processes", w.DWORD), ("affinity", c.c_size_t),
        ("priority", w.DWORD), ("scheduling", w.DWORD),
    ]


class JobLimits(c.Structure):
    _fields_ = [
        ("basic", BasicJobLimits), ("io_counters", c.c_ulonglong * 6),
        ("process_memory", c.c_size_t), ("job_memory", c.c_size_t),
        ("peak_process", c.c_size_t), ("peak_job", c.c_size_t),
    ]


def api(dll, name, result, *arguments):
    function = getattr(dll, name)
    function.restype = result
    function.argtypes = arguments
    return function


def require(result):
    if not result:
        raise c.WinError(c.get_last_error())
    return result


def run(parent_pid, executable, arguments, consent_directory=None):
    kernel = c.WinDLL("kernel32", use_last_error=True)
    user = c.WinDLL("user32", use_last_error=True)
    pointer = c.c_void_p
    close = api(kernel, "CloseHandle", w.BOOL, w.HANDLE)
    close_desktop = api(user, "CloseDesktop", w.BOOL, w.HANDLE)
    open_process = api(kernel, "OpenProcess", w.HANDLE, w.DWORD, w.BOOL, w.DWORD)
    create_desktop = api(user, "CreateDesktopW", w.HANDLE, w.LPCWSTR, w.LPCWSTR, pointer, w.DWORD, w.DWORD, pointer)
    create_job = api(kernel, "CreateJobObjectW", w.HANDLE, pointer, w.LPCWSTR)
    set_job_info = api(kernel, "SetInformationJobObject", w.BOOL, w.HANDLE, c.c_int, pointer, w.DWORD)
    create_process = api(kernel, "CreateProcessW", w.BOOL, w.LPCWSTR, w.LPWSTR, pointer, pointer,
                         w.BOOL, w.DWORD, pointer, w.LPCWSTR, c.POINTER(StartupInfo), c.POINTER(ProcessInfo))
    assign_job = api(kernel, "AssignProcessToJobObject", w.BOOL, w.HANDLE, w.HANDLE)
    resume = api(kernel, "ResumeThread", w.DWORD, w.HANDLE)
    stop = api(kernel, "TerminateProcess", w.BOOL, w.HANDLE, w.UINT)
    wait = api(kernel, "WaitForMultipleObjects", w.DWORD, w.DWORD, c.POINTER(w.HANDLE), w.BOOL, w.DWORD)
    exit_code = api(kernel, "GetExitCodeProcess", w.BOOL, w.HANDLE, c.POINTER(w.DWORD))

    synchronize = 0x00100000
    create_suspended = 0x00000004
    kill_job_on_close = 0x00002000
    infinite = 0xFFFFFFFF
    desktop_name = "LazyWords-Fixture-" + uuid4().hex
    process = ProcessInfo()
    parent = desktop = job = None
    attached = False
    try:
        parent = require(open_process(synchronize, False, parent_pid))
        desktop = require(create_desktop(desktop_name, None, None, 0, 0x01FF, None))
        job = require(create_job(None, None))
        limits = JobLimits()
        limits.basic.flags = kill_job_on_close
        require(set_job_info(job, 9, c.byref(limits), c.sizeof(limits)))

        startup = StartupInfo()
        startup.size = c.sizeof(StartupInfo)
        startup.desktop = "WinSta0\\" + desktop_name
        startup.flags = 1  # STARTF_USESHOWWINDOW, with SW_HIDE (0).
        command = c.create_unicode_buffer(subprocess.list2cmdline([executable, *arguments]))
        require(create_process(executable, command, None, None, False, create_suspended, None,
                               None, c.byref(startup), c.byref(process)))
        require(assign_job(job, process.process))
        attached = True
        if resume(process.thread) == infinite:
            raise c.WinError(c.get_last_error())
        if consent_directory:
            start_consent_driver(consent_directory, process.pid, startup, job, create_process,
                                 assign_job, resume, stop, close)
        result = wait(2, (w.HANDLE * 2)(process.process, parent), False, infinite)
        if result == 0:
            code = w.DWORD()
            require(exit_code(process.process, c.byref(code)))
            return code.value
        if result == 1:
            return 0
        raise c.WinError(c.get_last_error())
    finally:
        if process.process and not attached:
            stop(process.process, 1)
        for handle in (job, process.thread, process.process, parent):
            if handle:
                close(handle)
        if desktop:
            close_desktop(desktop)


def start_consent_driver(directory, browser_pid, startup, job, create_process, assign_job, resume, stop, close):
    """The optional consent driver shares the fixture desktop and kill-on-close job."""
    driver = Path(__file__).with_name("native-consent.ps1")
    powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    arguments = [str(powershell), "-NoProfile", "-File", str(driver), "-BrowserProcessId", str(browser_pid),
                 "-FixtureDirectory", str(Path(directory).resolve(strict=True))]
    command = c.create_unicode_buffer(subprocess.list2cmdline(arguments))
    helper = ProcessInfo()
    require(create_process(str(powershell), command, None, None, False, 0x00000004, None,
                           None, c.byref(startup), c.byref(helper)))
    try:
        require(assign_job(job, helper.process))
        if resume(helper.thread) == 0xFFFFFFFF:
            raise c.WinError(c.get_last_error())
    except OSError:
        stop(helper.process, 1)
        raise
    finally:
        close(helper.thread)
        close(helper.process)


if __name__ == "__main__":
    if os.name != "nt" or len(sys.argv) < 4:
        raise SystemExit("Usage: python private-desktop.py PARENT_PID BROWSER_EXE BROWSER_ARGS...")
    arguments = sys.argv[3:]
    consent_directory = None
    if arguments[0] == "--native-consent-fixture":
        consent_directory = arguments[1]
        arguments = arguments[2:]
    sys.exit(run(int(sys.argv[1]), str(Path(sys.argv[2]).resolve(strict=True)), arguments, consent_directory))
