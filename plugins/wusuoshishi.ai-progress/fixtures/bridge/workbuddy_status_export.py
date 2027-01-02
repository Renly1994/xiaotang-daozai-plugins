"""WorkBuddy 状态导出（细粒度 + 多任务）。

数据源：%USERPROFILE%\\.workbuddy\\projects\\<编码路径>\\<session>.jsonl
每个会话一行一个 JSON 事件：

  function_call        {name, arguments, providerData.stepSeq}  → 执行中（工具名 + 第N步）
  function_call_result {name, status, output}                   → 工具已返回，模型继续处理 → 思考中
  reasoning            {content}                                → 推理中 → 思考中
  message(role=assistant, content=[output_text])                → 输出文本 → 思考中
  message(role=user, content=[input_text])                      → 收到输入 → 思考中

超过 ACTIVE_S 无新事件 → idle；进程不在 → offline。
多个会话同时活跃时输出 tasks[]，顶层显示最活跃的那个。
"""
import json, time, os, sys, re, glob, ctypes
from ctypes import wintypes

home = os.environ.get("USERPROFILE", "")
wb_root = os.path.join(home, ".workbuddy")
projects = os.path.join(wb_root, "projects")
out_dir = os.path.join(home, ".qclaw", "state")
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.join(out_dir, "workbuddy-status.json")

POLL_S = 0.2
ACTIVE_S = 30.0        # 最近事件超此时长视为空闲
KEEP_S = 120.0         # 空闲任务在列表里保留多久
SCAN_TTL = 6.0         # 会话文件扫描间隔（新会话最多延迟 6s 被发现，换来 2 倍的枚举节省）
TAIL_INIT = 200000
MAX_TASKS = 5          # 最多展示多少个任务

TOOL_LABEL = {
    "shell": "执行命令",
    "bash": "执行命令",
    "exec": "执行命令",
    "terminal": "执行命令",
    "write": "写入文件",
    "write_file": "写入文件",
    "write_to_file": "写入文件",
    "edit": "编辑文件",
    "edit_file": "编辑文件",
    "apply_diff": "编辑文件",
    "str_replace": "编辑文件",
    "read": "读取文件",
    "read_file": "读取文件",
    "delete": "删除文件",
    "delete_file": "删除文件",
    "search": "搜索",
    "grep": "搜索",
    "web_search": "联网搜索",
    "todo_write": "规划",
    "task": "子任务",
    "skill": "调用技能",
    "mcp": "调用 MCP",
    "present_files": "展示文件",
    "show_widget": "展示界面",
    "open_canvas": "打开画布",
    "browser": "操作浏览器",
    "fetch": "抓取网页",
}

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
        if isinstance(exe_name, str):
            exe_name = (exe_name,)
        # 5.12 起主进程改名 WorkBuddy-app.exe（国内）/ WorkBuddyAI-app.exe（国际），
        # 只认旧名 WorkBuddy.exe 会让卡片永远 offline
        self.exes = tuple(n.lower() for n in exe_name)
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
                and os.path.basename(buf.value).lower() in self.exes):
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


def _proc_running(names):
    key = names if isinstance(names, tuple) else (names,)
    w = _proc_watchers.get(key)
    if w is None:
        w = _proc_watchers[key] = ProcessWatch(key)
    return w.running()


PROC_NAMES = ("WorkBuddy.exe", "WorkBuddy-app.exe")


def proc_running():
    return _proc_running(PROC_NAMES)


# ---------------- 会话扫描 / 解析 ----------------
_scan_ts = 0.0
_scan_files = []       # [(path, mtime)]
_offsets = {}          # path -> offset
_state = {}            # path -> dict(last_ts, kind, tool, step)
_title_cache = {}      # path -> (title, file_mtime)


def scan_sessions():
    """扫描所有会话文件（按 mtime 降序）。

    实测一次 5~7ms，开销在：逐个打开 50+ 个项目目录做枚举（大头），再给 180+ 个
    文件各取一次 mtime（Windows 上 DirEntry.stat() 对文件仍是一次真实系统调用，
    并不是"枚举时免费带回来"）。所以用 SCAN_TTL 限频：新会话文件最多延迟
    SCAN_TTL 才被扫到；已在列表里的文件每轮照常增量读取，不受影响。
    """
    global _scan_ts, _scan_files
    now = time.time()
    if now - _scan_ts < SCAN_TTL and _scan_files:
        return _scan_files
    out = []
    try:
        with os.scandir(projects) as pdirs:
            for pd in pdirs:
                try:
                    if not pd.is_dir():
                        continue
                    with os.scandir(pd.path) as fs:
                        for f in fs:
                            if not f.name.endswith(".jsonl") or "rollback" in f.name:
                                continue
                            try:
                                out.append((f.path, f.stat().st_mtime))
                            except OSError:
                                pass
                except OSError:
                    continue
    except OSError:
        pass
    out.sort(key=lambda x: -x[1])
    _scan_ts = now
    _scan_files = out
    return out


def _to_ts(v):
    if not isinstance(v, (int, float)):
        return None
    return v / 1000.0 if v > 1e11 else float(v)


def read_title(path):
    """会话第一条真实用户输入（跳过 system-reminder 等系统注入）"""
    try:
        mt = os.path.getmtime(path)
    except Exception:
        return "WorkBuddy 会话"
    c = _title_cache.get(path)
    if c and c[1] == mt:
        return c[0]
    title = ""
    ws_hint = ""
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            for _ in range(80):              # 只看前 80 行
                line = f.readline()
                if not line:
                    break
                if '"user"' not in line:
                    continue
                try:
                    d = json.loads(line)
                except Exception:
                    continue
                if d.get("role") != "user":
                    continue
                cnt = d.get("content")
                text = ""
                if isinstance(cnt, list):
                    for x in cnt:
                        if isinstance(x, dict) and x.get("type") in ("input_text", "text"):
                            text = str(x.get("text", ""))
                            break
                elif isinstance(cnt, str):
                    text = cnt
                if not text:
                    continue

                # 系统注入里带着工程目录，可作为标题备选
                if not ws_hint:
                    m = re.search(r"Workspace Folder:\s*([^\r\n<]+)", text)
                    if m:
                        ws_hint = os.path.basename(
                            m.group(1).strip().replace("\\", "/").rstrip("/"))[:26]

                # 剥离系统注入块，剩下的才是用户真正说的话
                clean = re.sub(r"<system-reminder.*?</system-reminder>", "", text, flags=re.S)
                clean = re.sub(r"<task-notification.*?</task-notification>", "", clean, flags=re.S)
                mq = re.search(r"<user_query>(.*?)(?:</user_query>|$)", clean, flags=re.S)
                if mq:
                    clean = mq.group(1)
                else:
                    clean = re.sub(r"</?[a-zA-Z_\-]+[^>]*>", "", clean)
                clean = clean.replace("\r", " ").replace("\n", " ").strip()
                if clean:
                    title = clean[:26]
                    break
    except Exception:
        pass

    if not title:
        title = ws_hint
    if not title:
        try:
            title = os.path.basename(os.path.dirname(path))[:26]
        except Exception:
            title = "WorkBuddy 会话"
    _title_cache[path] = (title, mt)
    return title


def ingest(path, text):
    """增量解析事件，保留最后一个有意义的事件"""
    prev = _state.get(path)
    cur = dict(prev) if prev else {
        "last_ts": 0.0, "kind": "", "tool": "", "step": 0,
        "role": "", "msg_status": "",
    }

    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except Exception:
            continue
        ts = _to_ts(d.get("timestamp"))
        if ts is None or (cur["last_ts"] and ts <= cur["last_ts"]):
            continue
        t = d.get("type", "")
        if t not in ("function_call", "function_call_result", "reasoning", "message"):
            continue

        cur["last_ts"] = ts
        cur["kind"] = t
        if t == "function_call":
            cur["tool"] = (d.get("name") or "").strip()
            pd = d.get("providerData") or {}
            try:
                seq = int(pd.get("stepSeq") or 0)
            except Exception:
                seq = 0
            if seq:
                cur["step"] = seq
        elif t == "function_call_result":
            cur["tool"] = (d.get("name") or cur["tool"] or "").strip()
        elif t == "message":
            cur["role"] = d.get("role", "")
            # assistant 消息的 status="completed" 表示这是完整的最终回复（本轮结束）
            cur["msg_status"] = (d.get("status") or "").strip()
            pd = d.get("providerData") or {}
            try:
                seq = int(pd.get("stepSeq") or 0)
            except Exception:
                seq = 0
            if seq:
                cur["step"] = seq

    _state[path] = cur


def poll_file(path):
    try:
        size = os.path.getsize(path)
    except Exception:
        return
    off = _offsets.get(path)
    data = b""
    if off is None:
        try:
            with open(path, "rb") as f:
                f.seek(max(0, size - TAIL_INIT))
                data = f.read()
        except Exception:
            pass
        _offsets[path] = size
    elif size > off:
        try:
            with open(path, "rb") as f:
                f.seek(off)
                data = f.read()
        except Exception:
            pass
        _offsets[path] = size
    elif size < off:
        _offsets[path] = 0
    if data:
        try:
            ingest(path, data.decode("utf-8", errors="replace"))
        except Exception:
            pass


def task_of(path, now):
    """把会话状态转成一个任务条目；无活动返回 None"""
    st = _state.get(path)
    if not st or not st.get("last_ts"):
        return None
    age = now - st["last_ts"]
    if age > KEEP_S:
        return None

    kind = st.get("kind", "")
    tool = st.get("tool", "")
    step = st.get("step", 0)

    if age > ACTIVE_S:
        status = "idle"
        detail = ""
    elif kind == "function_call":
        status = "executing"
        label = TOOL_LABEL.get(tool.lower(), tool) if tool else ""
        detail = label or "执行工具"
    elif kind == "message" and st.get("role") == "assistant" and st.get("msg_status") == "completed":
        # 完整的最终回复 → 本轮已结束（不是"思考中"）
        status = "idle"
        detail = ""
    else:
        # function_call_result / reasoning / message(流式中) → 模型在处理
        status = "thinking"
        detail = ""

    if step > 0 and detail:
        detail = f"{detail}·第{step}步"
    elif step > 0 and status in ("executing", "thinking"):
        detail = f"第{step}步"

    return {
        "id": os.path.basename(path).replace(".jsonl", ""),
        "title": read_title(path),
        "status": status,
        "detail": detail,
        "started_at": int(st["last_ts"] * 1000) if status != "idle" else 0,
        "updated_at": int(st["last_ts"] * 1000),
        "last_active_at": int(st["last_ts"] * 1000),
        "window": os.path.basename(os.path.dirname(path)),
    }


def payload():
    now = time.time()
    if not proc_running():
        return {"status": "offline", "task": "", "detail": "", "tasks": [],
                "progress": 0, "queueCount": 0, "concurrent": 0,
                "started_at": 0, "updated_at": int(now * 1000)}

    tasks = []
    for path, mt in scan_sessions()[:12]:      # 只看最近改动的 12 个文件
        if now - mt > KEEP_S:
            continue
        poll_file(path)
        t = task_of(path, now)
        if t:
            tasks.append(t)

    if not tasks:
        return {"status": "idle", "task": "", "detail": "", "tasks": [],
                "progress": 0, "queueCount": 0, "concurrent": 0,
                "started_at": 0, "updated_at": int(now * 1000)}

    # 排序：执行中 > 思考中 > 空闲
    def rel(t):
        return {"executing": 0, "thinking": 1}.get(t["status"], 2)
    tasks.sort(key=lambda x: (rel(x), -x["last_active_at"]))
    tasks = tasks[:MAX_TASKS]

    top = tasks[0]
    active = [t for t in tasks if t["status"] != "idle"]
    overall = top["status"] if active else "idle"

    # 进度：已完成（idle）任务占比
    done = len([t for t in tasks if t["status"] == "idle"])
    progress = round(done / len(tasks) * 100) if len(tasks) else 0

    queue_count = len(tasks) if len(tasks) > 1 else 0
    task_text = top["title"]
    if top["detail"]:
        task_text = f"{top['detail']}｜{top['title']}"
    if len(tasks) > 1:
        task_text = f"[1/{len(tasks)}] {task_text}"

    return {
        "status": overall,
        "task": task_text if overall != "idle" else "",
        "detail": top["detail"] if overall != "idle" else "",
        "tasks": tasks,
        "progress": progress,
        "queueCount": queue_count,
        "concurrent": 1 if overall == "executing" else 0,
        "started_at": top["started_at"] if overall != "idle" else 0,
        "updated_at": int(now * 1000),
    }


# ---------------- 单实例锁 ----------------
_PIDFILE = os.path.join(out_dir, "workbuddy_status_export.pid")


def _pid_alive(pid):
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


_last_key = None
_last_write_ts = 0.0
HEARTBEAT_S = 15.0


def write_payload(pl):
    """内容未变化时只按心跳写盘（widget 靠 updated_at 判新鲜，15s 心跳足够）"""
    global _last_key, _last_write_ts
    now = time.time()
    key = json.dumps({k: v for k, v in pl.items() if k != "updated_at"},
                     ensure_ascii=False, sort_keys=True)
    if key == _last_key and now - _last_write_ts < HEARTBEAT_S:
        return
    pl["updated_at"] = int(now * 1000)
    tmp = out_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(pl, f, ensure_ascii=False)
    os.replace(tmp, out_path)
    _last_key = key
    _last_write_ts = now


def main_loop():
    while True:
        try:
            write_payload(payload())
        except Exception as e:
            print("err:", e, file=sys.stderr)
        time.sleep(POLL_S)


if __name__ == "__main__":
    if not acquire_pidfile():
        sys.exit(0)
    main_loop()
