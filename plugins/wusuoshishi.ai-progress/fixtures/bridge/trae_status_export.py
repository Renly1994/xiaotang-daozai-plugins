"""Trae 状态导出（2026-11 合并版：Trae CN 与 TRAE SOLO CN 已合并为单一 Trae）。

数据源（参考 TRAE 官方生成的《日志与状态获取指南》）：
  %APPDATA%\\Trae CN\\logs\\<session>\\window*\\renderer.log

合并版 Trae 的准确信号（SOLO 内核已并入，细粒度信号保留）：
  `[trae-chat-core] [PlanItemHandler] New plan item created {"sessionId":..,"planItemId":..,"toolCallName":"Shell"}`
     - toolCallName 非空（Shell/Write/Edit/Read/DeleteFile/Skill…）→ 正在执行该工具 → working
     - toolCallName 为空 → 正在规划/思考 → thinking
     - toolCallName = ReplyUser → 正在生成回复 → outputting
     - toolCallName = finish / StopCommand → 本轮动作结束
  `[trae-chat-core] [stream-diagnostics] ... {"newStatus":3}` → 会话状态码（3=执行中，5=完成）

输出：trae-status.json（合并版 Trae）
"""
import json, time, os, sys, re, ctypes
from ctypes import wintypes

home = os.environ.get("USERPROFILE", "")
appdata = os.environ.get("APPDATA", "")
out_dir = os.path.join(home, ".qclaw", "state")
os.makedirs(out_dir, exist_ok=True)

POLL_S = 0.5
ACTIVE_S = 60.0        # 最近多久内有 plan item 算活跃
SCAN_TTL = 6.0         # 新窗口/新会话的发现间隔（只 listdir + isfile，成本很低）
TAIL_INIT = 300000

TARGETS = [
    {
        "id": "trae",
        "proc": "Trae CN.exe",
        "root": os.path.join(appdata, "Trae CN", "logs"),
        "out": os.path.join(out_dir, "trae-status.json"),
        "rich": True,      # 合并版含 SOLO 内核的 PlanItemHandler 细粒度信号
    },
]

# ---------------- 进程检测 ----------------
_k32 = ctypes.WinDLL("kernel32", use_last_error=True)
_k32.OpenProcess.restype = ctypes.c_ssize_t
_k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
_k32.CloseHandle.argtypes = [ctypes.c_ssize_t]
_k32.WaitForSingleObject.argtypes = [ctypes.c_ssize_t, wintypes.DWORD]
_k32.QueryFullProcessImageNameW.argtypes = [
    ctypes.c_ssize_t, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
_psapi = ctypes.WinDLL("psapi", use_last_error=True)
_psapi.EnumProcesses.argtypes = [
    ctypes.POINTER(wintypes.DWORD), wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
_psapi.EnumProcesses.restype = wintypes.BOOL

_PQLI = 0x1000              # PROCESS_QUERY_LIMITED_INFORMATION
_SYNCHRONIZE = 0x00100000
_WAIT_TIMEOUT = 0x102
_PROC_FULL_RECHECK_S = 30.0


class ProcessWatch:
    """按 exe 名判断进程是否在跑。

    原先每次都 CreateToolhelp32Snapshot：一次 10~30 毫秒，而脚本每 2 秒查一次，
    是空闲时 CPU 的主要来源。改成：
      - 目标在跑：手里攥着它的进程句柄，WaitForSingleObject(h, 0) 判断是否退出，微秒级；
      - 目标不在：EnumProcesses 只取 pid 列表（一次系统调用），与上一轮做差集，
        只对"新出现的 pid"打开查镜像名——系统每秒只新增几个进程。
    发现目标启动/退出的延迟仍等于轮询间隔，没有任何变慢。
    """

    def __init__(self, exe_name):
        self.exe = exe_name.lower()
        self.handles = {}      # pid -> 进程句柄
        self.known = set()     # 上一轮拿到的 pid 集合
        self.full_ts = 0.0     # 上次全量核对的时间
        self.was_running = False

    def _open_if_match(self, pid):
        """pid 是目标进程则返回保持打开的句柄，否则返回 0"""
        h = _k32.OpenProcess(_PQLI | _SYNCHRONIZE, False, pid)
        if not h:
            return 0
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if (_k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size))
                and os.path.basename(buf.value).lower() == self.exe):
            return h
        _k32.CloseHandle(h)
        return 0

    def running(self):
        for pid, h in list(self.handles.items()):
            if _k32.WaitForSingleObject(h, 0) != _WAIT_TIMEOUT:
                _k32.CloseHandle(h)
                del self.handles[pid]
        if self.handles:
            self.was_running = True
            return True

        now = time.time()
        full = self.was_running or now - self.full_ts > _PROC_FULL_RECHECK_S
        if full:
            # 目标刚退出 / 定期兜底：全部 pid 都查一遍，防 pid 被复用后漏判
            self.full_ts = now
        self.was_running = False
        arr = (wintypes.DWORD * 4096)()
        got = wintypes.DWORD(0)
        if not _psapi.EnumProcesses(arr, ctypes.sizeof(arr), ctypes.byref(got)):
            return False
        pids = set(arr[: got.value // 4])
        fresh = pids if full else pids - self.known
        self.known = pids
        for pid in fresh:
            h = self._open_if_match(pid) if pid else 0
            if h:
                self.handles[pid] = h
                self.was_running = True
                return True
        return False


_proc_watchers = {}


def proc_running(name):
    w = _proc_watchers.get(name)
    if w is None:
        w = _proc_watchers[name] = ProcessWatch(name)
    return w.running()


# ---------------- 日志解析 ----------------
RE_SESS = re.compile(r"^\d{8}T\d{6}$")
RE_PLAN = re.compile(
    r'\[PlanItemHandler\] New plan item created \{[^}]*?"toolCallName":"([^"]*)"')
RE_NEWSTATUS = re.compile(r'"newStatus":(\d+)')
RE_TS_ISO = re.compile(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})")

# toolCallName 里这些表示"本轮动作结束"，不算执行中
END_TOOLS = ("finish", "stopcommand", "")

_scan_cache = {}
_offsets = {}
_last_plan = {}      # root -> (ts, tool_name)
_last_status = {}    # root -> (ts, status_code)


def scan_renderers(root):
    now = time.time()
    c = _scan_cache.get(root)
    if c and now - c[0] < SCAN_TTL:
        return c[1]
    files = []
    try:
        sess = [d for d in os.listdir(root) if RE_SESS.match(d)]
        sess.sort()
        if sess:
            newest = os.path.join(root, sess[-1])
            # 只查 windowN/renderer.log，不要 os.walk 整棵目录——
            # Trae 的 session 目录里有 200+ 个日志/缓存文件，全遍历纯属浪费。
            for d in os.listdir(newest):
                if not d.startswith("window"):
                    continue
                p = os.path.join(newest, d, "renderer.log")
                if os.path.isfile(p):
                    files.append(p)
    except Exception:
        pass
    files = files[:3]
    _scan_cache[root] = (now, files)
    return files


def parse_iso(line):
    m = RE_TS_ISO.match(line)
    if not m:
        return None
    try:
        return time.mktime(time.strptime(m.group(1), "%Y-%m-%dT%H:%M:%S"))
    except Exception:
        return None


def ingest(root, text):
    for line in text.splitlines():
        if "[PlanItemHandler]" in line and "New plan item created" in line:
            m = RE_PLAN.search(line)
            if m:
                ts = parse_iso(line) or time.time()
                prev = _last_plan.get(root)
                if not prev or ts >= prev[0]:
                    _last_plan[root] = (ts, m.group(1).strip())
            continue
        if '"newStatus"' in line:
            m = RE_NEWSTATUS.search(line)
            if m:
                ts = parse_iso(line) or time.time()
                prev = _last_status.get(root)
                if not prev or ts >= prev[0]:
                    _last_status[root] = (ts, int(m.group(1)))


def poll_root(root):
    for p in scan_renderers(root):
        try:
            size = os.path.getsize(p)
        except Exception:
            continue
        off = _offsets.get(p)
        data = b""
        if off is None:
            try:
                with open(p, "rb") as f:
                    f.seek(max(0, size - TAIL_INIT))
                    data = f.read()
            except Exception:
                pass
            _offsets[p] = size
        elif size > off:
            try:
                with open(p, "rb") as f:
                    f.seek(off)
                    data = f.read()
            except Exception:
                pass
            _offsets[p] = size
        elif size < off:
            _offsets[p] = 0
        if data:
            try:
                ingest(root, data.decode("utf-8", errors="replace"))
            except Exception:
                pass


TOOL_LABEL = {
    "shell": "执行命令",
    "write": "写入文件",
    "edit": "编辑文件",
    "read": "读取文件",
    "deletefile": "删除文件",
    "skill": "调用技能",
    "web_search": "联网搜索",
    "preview": "预览",
    "replyuser": "回复中",
}


def payload(t, now):
    if not proc_running(t["proc"]):
        return {"status": "offline", "task": "", "detail": "", "tasks": [],
                "progress": 0, "queueCount": 0, "concurrent": 0,
                "started_at": 0, "updated_at": int(now * 1000)}

    if not t["rich"]:
        # Trae CN（IDE）：日志无细粒度信号，只报"在运行"
        return {"status": "idle", "task": "", "detail": "", "tasks": [],
                "progress": 0, "queueCount": 0, "concurrent": 0,
                "started_at": 0, "updated_at": int(now * 1000)}

    poll_root(t["root"])
    plan = _last_plan.get(t["root"])
    st = _last_status.get(t["root"])

    status, detail, task, started = "idle", "", "", 0
    if plan and now - plan[0] < ACTIVE_S:
        name = plan[1]
        low = name.lower()
        if low == "":
            # 新建了 plan item 但还没定工具 → 正在规划/思考
            status = "thinking"
            task = "Trae 思考中"
            detail = ""
        elif low == "replyuser":
            # 正在生成回复（流式输出中）
            status = "outputting"
            task = "Trae 回复中"
            detail = ""
        elif low in END_TOOLS:
            # finish / StopCommand → 本轮动作已结束
            status = "idle"
            task = ""
            detail = ""
        else:
            status = "working"
            detail = TOOL_LABEL.get(low, name)
            task = f"Trae {detail}"
        started = int(plan[0] * 1000)
    elif st and st[1] == 3 and now - st[0] < 600:
        # 状态库/流式状态仍为 3（执行中）
        status = "working"
        task = "Trae 执行中"
        detail = ""
        started = int(st[0] * 1000)

    return {
        "status": status,
        "task": task,
        "detail": detail,
        "tasks": [],
        "progress": 0,
        "queueCount": 0,
        "concurrent": 0,
        "started_at": started,
        "updated_at": int(now * 1000),
    }


# ---------------- 单实例锁 ----------------
_PIDFILE = os.path.join(out_dir, "trae_status_export.pid")


def _pid_alive(pid):
    """判断 pid 是否仍是 python 进程（pid 可能被系统复用于其他程序）"""
    h = _k32.OpenProcess(0x1000, False, int(pid))
    if not h:
        return False
    try:
        buf = ctypes.create_unicode_buffer(1024)
        sz = wintypes.DWORD(1024)
        if _k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(sz)):
            p = buf.value.lower()
            return p.endswith("python.exe") or p.endswith("pythonw.exe")
        return False
    finally:
        _k32.CloseHandle(ctypes.c_ssize_t(h))


def acquire_pidfile():
    if os.path.exists(_PIDFILE):
        try:
            with open(_PIDFILE) as f:
                pid = int(f.read().strip())
            if _pid_alive(pid):
                return False
        except Exception:
            pass
    with open(_PIDFILE, "w") as f:
        f.write(str(os.getpid()))
    return True


_last_keys = {}
_last_writes = {}
HEARTBEAT_S = 15.0


def write_payload(pl, path):
    """内容未变化时只按心跳写盘（两个产品各一份，分别缓存）"""
    now = time.time()
    key = json.dumps({k: v for k, v in pl.items() if k != "updated_at"},
                     ensure_ascii=False, sort_keys=True)
    if _last_keys.get(path) == key and now - _last_writes.get(path, 0) < HEARTBEAT_S:
        return
    pl["updated_at"] = int(now * 1000)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(pl, f, ensure_ascii=False)
    os.replace(tmp, path)
    _last_keys[path] = key
    _last_writes[path] = now


def main_loop():
    while True:
        now = time.time()
        for t in TARGETS:
            try:
                write_payload(payload(t, now), t["out"])
            except Exception as e:
                print("err:", t["id"], e, file=sys.stderr)
        time.sleep(POLL_S)


if __name__ == "__main__":
    if not acquire_pidfile():
        sys.exit(0)
    main_loop()
