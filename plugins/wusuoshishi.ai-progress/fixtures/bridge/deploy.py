"""AI 工作进度 · 本机数据服务部署脚本（Windows，仅用 Python 3 标准库）。

用法（在脚本所在目录执行）：
    python deploy.py install    安装并启动全部服务，添加登录自启（推荐）
    python deploy.py start      启动服务（不修改自启）
    python deploy.py stop       停止服务
    python deploy.py restart    重启服务
    python deploy.py status     查看进程与回环地址状态
    python deploy.py uninstall  停止服务并移除登录自启

服务清单：
    codebuddy_status_export.py        读取 CodeBuddy 日志 → codebuddy-status.json
    workbuddy_status_export.py        读取 WorkBuddy 会话 → workbuddy-status.json
    workbuddy_intl_status_export.py   读取 WorkBuddy 国际版会话 → workbuddy-intl-status.json
    trae_status_export.py             读取 Trae CN 日志 → trae-status.json
    ai_island_feed.py                 聚合成 feed，并在 127.0.0.1:17321 提供 HTTP 读取

只读取本机客户端日志与状态文件，只监听 127.0.0.1，不联网、不上传数据，无需管理员权限。
"""
import ctypes
import json
import os
import subprocess
import sys
import time
import urllib.request
from ctypes import wintypes

HOME = os.environ.get("USERPROFILE") or os.path.expanduser("~")
WS = os.path.dirname(os.path.abspath(__file__))
QCLAW_STATE = os.path.join(HOME, ".qclaw", "state")
CB_STATE = os.path.join(HOME, ".codebuddy", "state")
LOG_DIR = os.path.join(QCLAW_STATE, "logs")

FEED_HOST = "127.0.0.1"
FEED_PORT = int(os.environ.get("DAOZAI_AI_FEED_PORT", "17321"))
FEED_URL = "http://%s:%d/ai-island-feed.json" % (FEED_HOST, FEED_PORT)

STARTUP_DIR = os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs", "Startup")
STARTUP_VBS = os.path.join(STARTUP_DIR, "DaozaiAiProgress.vbs")

# (脚本, pidfile)
SERVICES = [
    ("codebuddy_status_export.py", os.path.join(CB_STATE, "codebuddy_status_export.pid")),
    ("workbuddy_status_export.py", os.path.join(QCLAW_STATE, "workbuddy_status_export.pid")),
    ("workbuddy_intl_status_export.py", os.path.join(QCLAW_STATE, "workbuddy_intl_status_export.pid")),
    ("trae_status_export.py", os.path.join(QCLAW_STATE, "trae_status_export.pid")),
    ("ai_island_feed.py", os.path.join(QCLAW_STATE, "ai_island_feed.pid")),
]

_k32 = ctypes.WinDLL("kernel32", use_last_error=True)
_k32.OpenProcess.restype = ctypes.c_ssize_t
_k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
_k32.CloseHandle.argtypes = [ctypes.c_ssize_t]
_k32.TerminateProcess.restype = wintypes.BOOL
_k32.TerminateProcess.argtypes = [ctypes.c_ssize_t, wintypes.UINT]
_k32.QueryFullProcessImageNameW.restype = wintypes.BOOL
_k32.QueryFullProcessImageNameW.argtypes = [
    ctypes.c_ssize_t, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]


def pythonw():
    """后台运行用的无窗口解释器。"""
    exe = sys.executable
    cand = os.path.join(os.path.dirname(exe), "pythonw.exe")
    return cand if os.path.exists(cand) else exe


def pid_alive(pid):
    """pid 存在且确实是 python 进程（防止 pid 被系统复用后误杀别的程序）。"""
    if not pid or pid <= 0:
        return False
    h = _k32.OpenProcess(0x1000, False, int(pid))
    if not h:
        return False
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if _k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            name = buf.value.lower()
            return name.endswith("python.exe") or name.endswith("pythonw.exe")
        return False
    finally:
        _k32.CloseHandle(ctypes.c_ssize_t(h))


def kill_pid(pid):
    h = _k32.OpenProcess(0x0001 | 0x1000, False, int(pid))
    if not h:
        return False
    try:
        return bool(_k32.TerminateProcess(h, 1))
    finally:
        _k32.CloseHandle(ctypes.c_ssize_t(h))


def read_pid(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return int(fh.read().strip())
    except (OSError, ValueError):
        return 0


def remove_quiet(path):
    try:
        os.remove(path)
    except OSError:
        pass


def feed_ok(timeout=2.0):
    """读取回环地址，返回 (ok, payload 或错误文本)。"""
    try:
        req = urllib.request.Request(FEED_URL, headers={"Cache-Control": "no-store"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read(256 * 1024)
            if resp.status != 200:
                return False, "HTTP %s" % resp.status
        data = json.loads(raw.decode("utf-8"))
        return isinstance(data, dict) and isinstance(data.get("clients"), list), data
    except Exception as exc:  # noqa: BLE001 - 状态检查要把任何失败都报出来
        return False, str(exc)


def cmd_start():
    os.makedirs(QCLAW_STATE, exist_ok=True)
    os.makedirs(CB_STATE, exist_ok=True)
    os.makedirs(LOG_DIR, exist_ok=True)
    exe = pythonw()
    started = []
    for script, pidfile in SERVICES:
        path = os.path.join(WS, script)
        if not os.path.exists(path):
            print("缺少脚本：%s" % path)
            continue
        pid = read_pid(pidfile)
        if pid and pid_alive(pid):
            print("已在运行  %-32s pid=%d" % (script, pid))
            continue
        log = open(os.path.join(LOG_DIR, script + ".log"), "ab")
        flags = 0x00000008 | 0x08000000  # DETACHED_PROCESS | CREATE_NO_WINDOW
        subprocess.Popen([exe, path], cwd=WS, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                         close_fds=True, creationflags=flags)
        log.close()
        started.append(script)
        print("已启动    %s" % script)
    return started


def cmd_stop():
    stopped = 0
    for script, pidfile in SERVICES:
        pid = read_pid(pidfile)
        if pid and pid_alive(pid):
            if kill_pid(pid):
                print("已停止    %-32s pid=%d" % (script, pid))
                stopped += 1
        remove_quiet(pidfile)
    if not stopped:
        print("没有正在运行的服务")
    time.sleep(0.5)
    return stopped


def cmd_status():
    all_alive = True
    for script, pidfile in SERVICES:
        pid = read_pid(pidfile)
        alive = bool(pid and pid_alive(pid))
        all_alive = all_alive and alive
        print("%s  %-32s %s" % ("运行中" if alive else "未运行", script, ("pid=%d" % pid) if alive else ""))
    ok, info = feed_ok()
    if ok:
        clients = info.get("clients") or []
        print("回环地址  %s  正常（%d 个客户端，更新于 %s）" % (
            FEED_URL, len(clients), time.strftime("%H:%M:%S", time.localtime(info.get("updated_at") or time.time()))))
    else:
        print("回环地址  %s  不可用：%s" % (FEED_URL, info))
    return all_alive and ok


def install_startup():
    os.makedirs(STARTUP_DIR, exist_ok=True)
    exe = pythonw()
    script = os.path.join(WS, "deploy.py")
    body = (
        'Set sh = CreateObject("WScript.Shell")\r\n'
        'sh.Run """%s"" ""%s"" start", 0, False\r\n' % (exe, script)
    )
    with open(STARTUP_VBS, "w", encoding="utf-16") as fh:
        fh.write(body)
    print("已添加登录自启：%s" % STARTUP_VBS)


def cmd_install():
    cmd_stop()
    install_startup()
    cmd_start()
    print("等待数据服务就绪…")
    ok = False
    for _ in range(15):
        time.sleep(1)
        ok, info = feed_ok(1.0)
        if ok:
            break
    if ok:
        clients = info.get("clients") or []
        print("部署成功：%s 可读取（%d 个客户端）" % (FEED_URL, len(clients)))
        print("请回到岛仔「设置 → 插件 → 已安装 → AI 工作进度 → 授权数据源」，选择「本机地址」并确认该地址。")
        return 0
    print("服务已启动，但回环地址暂时读不到（%s）。" % info)
    print("请执行 python deploy.py status 查看详情；若端口 %d 被其它程序占用，请关闭后重试。" % FEED_PORT)
    return 1


def cmd_uninstall():
    cmd_stop()
    if os.path.exists(STARTUP_VBS):
        remove_quiet(STARTUP_VBS)
        print("已移除登录自启：%s" % STARTUP_VBS)
    print("已卸载本机数据服务（脚本文件保留在 %s，可手动删除）。" % WS)
    return 0


def main():
    action = (sys.argv[1] if len(sys.argv) > 1 else "status").lower()
    if action == "install":
        return cmd_install()
    if action == "start":
        cmd_start()
        time.sleep(1)
        return 0
    if action == "stop":
        cmd_stop()
        return 0
    if action == "restart":
        cmd_stop()
        cmd_start()
        return 0
    if action == "uninstall":
        return cmd_uninstall()
    if action == "status":
        return 0 if cmd_status() else 1
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
