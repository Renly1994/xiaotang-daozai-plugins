"""CodeBuddy 状态导出：把 CodeBuddy 的实时工作状态写入 json，供 Widget 监控卡片读取。

数据源（按优先级）：
  1. transcript ~/.codebuddy/projects/<project>/<conversationId>.jsonl
     → 新版本（Agents 窗口）的唯一实时流：user/assistant 消息、reasoning、
       function_call / function_call_result，能推出 思考中 / 执行中 / 回合结束
  2. 会话库 ~/.codebuddy/codebuddy.db（conversations 表）→ 标题 / 创建时间
  3. 旧链路兜底：vscdb(codebuddy-sessions.vscdb) + 插件日志
     logs/<session>/windowN/exthost/Tencent-Cloud.coding-copilot/腾讯云代码助手.log

只使用有明确信号支撑的状态，不做推测。
"""
import sqlite3, json, time, os, sys, re, ctypes
from ctypes import wintypes

home = os.environ.get("USERPROFILE", "")
appdata = os.environ.get("APPDATA", "")
db = os.path.join(appdata, "CodeBuddy CN", "codebuddy-sessions.vscdb")
logs_root = os.path.join(appdata, "CodeBuddy CN", "logs")
out_dir = os.path.join(home, ".codebuddy", "state")
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.join(out_dir, "codebuddy-status.json")

POLL_S = 0.15          # 轮询间隔（状态延迟要压到 1 秒内，轮询要比宿主刷新快得多）
LOG_SCAN_TTL = 5.0     # 重新扫描日志目录间隔（新开窗口/新会话最多 5 秒被发现）
ACT_WINDOW = 8.0       # 事件活动判定窗口
# 工具"已开始但还没结束"的最长认作执行中的时间：长命令（如检查脚本）运行时
# 日志可能长时间不输出，这段窗口内一律按执行中处理，避免被误判成空闲
TOOL_OPEN_TIMEOUT = 180.0
# 日志里 stats 快照的新鲜期：过期快照不再采信（否则跑完的一步会一直算 executing）
STATS_TTL = 30.0
CONFIRM_TTL = 180.0   # 等确认时日志不再刷新，这个窗口内仍认 stats 的 pending 计数
CONFIRM_MIN_SEC = 1.2  # pending 持续超过这个时长才认为在等用户确认
# 日志明确发出 user_confirm_required 后，"等人点允许"的静默期可以很长（用户
# 不在电脑前）。这段状态必须粘住，不能靠 stats 新鲜度/静默时长降级，否则卡片
# 会自己跳回空闲。这里只做一个 2 小时的兜底上限，防止窗口被遗弃后永久卡住。
CONFIRM_MAX_SEC = 7200.0
# 这些分支是"日志有据"的状态；其余（vscdb_*）只算会话库兜底，允许下游按静默降级
LOG_BRANCHES = ("stats", "stats_exec", "pending", "confirm", "awaiting", "parsing", "tool_open", "stream", "agent_end")
TAIL_INIT = 300000     # 首次跟踪某日志时读取的尾部字节
DONE_KEEP_S = 60.0     # 已完成的任务保留多久（秒）

# ---------------- 新版本 Agents：会话库 + transcript ----------------
conv_db = os.path.join(home, ".codebuddy", "codebuddy.db")
projects_root = os.path.join(home, ".codebuddy", "projects")
TR_SCAN_TTL = 3.0          # 重新扫描 projects 目录间隔（新任务 3 秒内被发现）
TR_TAIL_INIT = 200000      # 首次跟踪某个 transcript 时读取的尾部字节
TR_FILE_TTL = 7200.0       # 只跟踪 2 小时内仍有写入的会话文件
TR_OPEN_CALL_MAX = 1800.0  # 工具调用挂起超过这个时长，就当它已经不存在
TR_THINK_MAX = 900.0       # 回合未结束但太久没有任何写入，不再认为还在思考
CONV_REFRESH_MIN = 5.0     # 会话库整表查询的最小间隔（单次实测 6~7ms）

# Widget 组件只识别这些状态名
WIDGET_STATUS_MAP = {
    "executing": "working",
    "thinking": "thinking",
    "waiting": "working",
    "pending": "working",
    "awaiting_confirm": "confirm",
    "completed": "idle",
    "failed": "error",
    "offline": "offline",
    "idle": "idle",
}

RUN_WAIT_TIMEOUT = 180.0   # 请求发出后多久仍无响应则不再认为在等待
DETAIL_TTL = 120.0         # 文件/命令信息的有效期
MAX_NAME = 18              # 文件名/命令摘要的显示长度上限

TOOL_LABEL = {
    "write_to_file": "写入",
    "replace_in_file": "编辑",
    "edit_file": "编辑",
    "read_file": "读取",
    "delete_file": "删除",
    "list_dir": "浏览",
    "file_search": "查找",
    "grep_search": "搜索",
    "codebase_search": "搜索代码",
    "execute_command": "执行",
    "run_command": "执行",
    "todo_write": "规划",
    "task": "子任务",
}

CMD_HINT_RE = re.compile(
    r"\b(adb|git|npm|yarn|pnpm|node|npx|python|pythonw|pip|curl|wget|docker|java|gradle|mvn|"
    r"dotnet|go|cargo|make|cmake|flutter|dart|kubectl|ssh|scp|ffmpeg|tar|robocopy)\b",
    re.IGNORECASE)
CMD_EXE_RE = re.compile(r"\b([\w\-]+)\.exe\b", re.IGNORECASE)

# ---------------- 正则 ----------------
RE_TS = re.compile(r"^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\.(\d{3})")
RE_STATS = re.compile(r'instancesByState":(\{[^}]*\})')
RE_STREAM = re.compile(r"processStreamChunk|\[StreamParser\]")
RE_TOOL = re.compile(r"\[ToolCallReporter\]|PreToolUse|\[ToolManager\].*[Ee]xecut")
RE_STEPEND = re.compile(r"notifyStepEnd")
RE_TOOLNAME = re.compile(r"onStartExecution:\s*\S+,\s*([\w\-]+)")
RE_TOOLNAME2 = re.compile(r"PreToolUse hook for tool:\s*([\w\-]+)")
RE_CONV = re.compile(r"conversationId[=: ]+([a-f0-9\-]{32,})")
RE_REQFIRE = re.compile(r"\[CustomFetch\]\s*url:\s*https?://\S*chat/completions")
RE_RESPSTART = re.compile(r"\[AgentMessageReporter\]\s*Message started.*role:\s*assistant")
RE_FILECHANGE = re.compile(r'"filePath":"((?:[^"\\]|\\.)*)","toolName":"([^"]+)"')
# IDE 落日志有两种格式：长值带 "<string length=N> " 包装，短值（约 <100 字符）
# 直接跟在 "值: " 后面。包装必须设为可选，否则短命令永远匹配不上，
# cur_cmd 会一直停留在上一条长命令上（detail 卡旧文本的根因）。
RE_CMDPARAM = re.compile(
    r"参数解析完成:\s*\S+\s*-\s*参数:\s*command\s*-\s*值:\s*(?:<string length=\d+>\s*)?(.+)")
RE_TOOLEND = re.compile(r"onEndExecution")
RE_CONFIRM_ASK = re.compile(r"emit event: user_confirm_required")
RE_CONFIRM_OK = re.compile(r"event: user_confirmed|收到用户确认")
RE_AGENT_START = re.compile(r"onAgentStart: userInput=(.*?) agent=(\w+)")
RE_STEP_END = re.compile(r"onStepEnd: agent=\w+,\s*stepCount=(\d+)")
RE_AGENT_END = re.compile(r"onAgentEnd|\[AgentReporter\] Agent ended|onAllStepsEnd")

# 逐行解析前的廉价预过滤：日志绝大多数是内存/市场/配置噪音
_SIG_MARKERS = (
    "conversationId", "CustomFetch", "Message started", "filePath",
    "参数解析完成", "instancesByState", "StreamParser", "processStreamChunk",
    "onEndExecution", "user_confirm", "收到用户确认", "onAgentStart",
    "onStepEnd", "onAgentEnd", "Agent ended", "onAllStepsEnd",
    "ToolCallReporter", "PreToolUse", "ToolManager", "notifyStepEnd",
)

_day_cache = ["", 0.0]


def parse_ts(line):
    """快速解析行首时间戳 YYYY-MM-DD HH:MM:SS.mmm（切片 + 日期缓存）"""
    if len(line) < 19 or line[4] != "-" or line[10] != " ":
        return None
    dstr = line[:10]
    if dstr != _day_cache[0]:
        try:
            _day_cache[1] = time.mktime(time.strptime(dstr, "%Y-%m-%d"))
        except Exception:
            return None
        _day_cache[0] = dstr
    try:
        h = int(line[11:13])
        mi = int(line[14:16])
        s = int(line[17:19])
    except Exception:
        return None
    ts = _day_cache[1] + h * 3600 + mi * 60 + s
    if len(line) >= 23 and line[19] == ".":
        try:
            ts += int(line[20:23]) / 1000.0
        except Exception:
            pass
    return ts


def _short(s, n=MAX_NAME):
    s = (s or "").strip()
    return s if len(s) <= n else s[:n - 1] + "…"


def _cmd_hint(cmd):
    m = CMD_EXE_RE.search(cmd)
    if m:
        return m.group(1)
    m = CMD_HINT_RE.search(cmd)
    if m:
        return m.group(1).lower()
    return ""


CMD_WRAPPER_RE = re.compile(
    r"^(?:powershell(?:\.exe)?|pwsh(?:\.exe)?|cmd(?:\.exe)?|/bin/(?:ba)?sh)\s+"
    r"(?:(?:-NoProfile|-NoLogo|-NonInteractive|-ExecutionPolicy\s+\w+|-Command|-CommandWithArgs|/c|-c)\s+)*",
    re.IGNORECASE)


def _cmd_excerpt(cmd, n=26):
    """把整段脚本压成一行命令摘要：跳过 cd / 变量赋值，露出真正在跑的那条命令。"""
    s = (cmd or "").strip()
    if not s:
        return ""
    # 日志里的命令是 JSON 转义过的（\" 之类的），先还原
    s = s.replace(chr(92) + chr(34), chr(34)).replace(chr(92) + chr(39), chr(39))
    s = CMD_WRAPPER_RE.sub("", s)
    parts = re.split(r"[;\n]+|&&|\|\|", s)
    pick = ""
    for part in parts:
        piece = part.strip()
        if not piece:
            continue
        if re.match(r"^(?:cd|pushd|set-location)\b", piece, re.IGNORECASE):
            continue
        if re.match(r"^\$[\w:()]+\s*=", piece):
            continue
        if re.match(r"^[A-Za-z_]\w*=", piece):
            continue
        pick = piece
        break
    if not pick:
        # 全是准备工作（cd / 赋值）时，退而显示最后一段，比显示第一段更像在做的事
        rest = [x.strip() for x in parts if x.strip()]
        pick = rest[-1] if rest else s
    pick = re.sub(r"\s+", " ", pick).strip(" ;&|")
    pick = pick.replace('"', "").replace("'", "")
    return (pick[:n - 1] + "…") if len(pick) > n else pick


# ---------------- 进程存在性（ctypes 零依赖）----------------
_kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
_kernel32.OpenProcess.restype = ctypes.c_ssize_t
_kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
_kernel32.CloseHandle.argtypes = [ctypes.c_ssize_t]
_kernel32.WaitForSingleObject.argtypes = [ctypes.c_ssize_t, wintypes.DWORD]
_kernel32.QueryFullProcessImageNameW.argtypes = [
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

    原先每次都 CreateToolhelp32Snapshot：一次 10~30 毫秒，本脚本每 0.5 秒查一次，
    占了整个导出器约 90% 的 CPU。改成：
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
        h = _kernel32.OpenProcess(_PQLI | _SYNCHRONIZE, False, pid)
        if not h:
            return 0
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if (_kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size))
                and os.path.basename(buf.value).lower() == self.exe):
            return h
        _kernel32.CloseHandle(h)
        return 0

    def running(self):
        for pid, h in list(self.handles.items()):
            if _kernel32.WaitForSingleObject(h, 0) != _WAIT_TIMEOUT:
                _kernel32.CloseHandle(h)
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


def _proc_name_running(target):
    w = _proc_watchers.get(target)
    if w is None:
        w = _proc_watchers[target] = ProcessWatch(target)
    return w.running()


def proc_running():
    return _proc_name_running("CodeBuddy CN.exe")


# ---------------- vscdb：读取所有会话 ----------------
_sessions_cache = {}
_db_sig = None          # (主库 mtime, wal mtime)
_db_read_ts = 0.0


def _db_signature():
    """库文件签名：CodeBuddy 用 WAL 模式，新数据可能先落在 -wal 里，两个都要看"""
    try:
        m = os.path.getmtime(db)
    except OSError:
        return None
    w = 0.0
    try:
        w = os.path.getmtime(db + "-wal")
    except OSError:
        pass
    return (m, w)


def read_vscdb_sessions():
    """返回 {conversationId: {status, title, updatedAt, createdAt}}。

    库文件（含 WAL）没变化时直接返回缓存：省掉一次全表 SELECT + 上百次 JSON 解析。
    另加 10 秒强制刷新兜底，防止文件系统 mtime 精度导致漏更新。
    """
    global _sessions_cache, _db_sig, _db_read_ts
    now = time.time()
    sig = _db_signature()
    if (_sessions_cache and sig and sig == _db_sig
            and now - _db_read_ts < 10.0):
        return _sessions_cache
    try:
        con = sqlite3.connect("file:%s?mode=ro" % db, uri=True, timeout=3)
        con.text_factory = lambda x: x.decode("utf-8")
        cur = con.cursor()
        cur.execute('SELECT value FROM "ItemTable"')
        rows = cur.fetchall()
        con.close()
    except Exception:
        # 写库高峰可能锁失败：返回上次缓存，否则任务会被误判 idle、计时清零
        return _sessions_cache
    out = {}
    for (v,) in rows:
        try:
            d = json.loads(v)
        except Exception:
            continue
        cid = d.get("conversationId")
        if not cid:
            continue
        out[cid] = {
            "status": d.get("status", ""),
            "title": d.get("title", "") or "",
            "updatedAt": d.get("updatedAt", 0),
            "createdAt": d.get("createdAt", 0),
        }
    _sessions_cache = out
    _db_sig = sig
    _db_read_ts = now
    return out


# ---------------- 会话库（新版本 Agents）----------------
# 新版本把任务存在 ~/.codebuddy/codebuddy.db 的 conversations 表，标题/创建时间比
# vscdb 更准；status 字段只在部分时机翻转，只用来兜底，不当作实时状态。
_conv_cache = {}
_conv_sig = None
_conv_read_ts = 0.0


def _conv_signature():
    try:
        m = os.path.getmtime(conv_db)
    except OSError:
        return None
    w = 0.0
    try:
        w = os.path.getmtime(conv_db + "-wal")
    except OSError:
        pass
    return (m, w)


def read_conversations(ids=None):
    """返回 {conversationId: {title, status, created_at, last_message_at}}

    表很大（WAL 几 MB），整表查询实测 6~7ms，不能每轮都跑：
    签名没变直接吃缓存；签名变了也最多 5 秒刷一次；只有出现没见过的会话
    （新任务）才立刻重查，保证新任务的标题不用等。
    """
    global _conv_cache, _conv_sig, _conv_read_ts
    now = time.time()
    sig = _conv_signature()
    if not sig:
        return _conv_cache
    if _conv_cache and sig == _conv_sig:
        return _conv_cache
    missing = [i for i in (ids or []) if i not in _conv_cache]
    if _conv_cache and not missing and now - _conv_read_ts < CONV_REFRESH_MIN:
        return _conv_cache
    try:
        con = sqlite3.connect("file:%s?mode=ro" % conv_db, uri=True, timeout=2)
        cur = con.cursor()
        cur.execute("SELECT id, title, custom_title, status, created_at, last_message_at "
                    "FROM conversations")
        rows = cur.fetchall()
        con.close()
    except Exception:
        return _conv_cache
    out = {}
    for cid, title, custom, status, created, last_msg in rows:
        if not cid:
            continue
        out[cid] = {
            "title": custom or title or "",
            "status": status or "",
            "created_at": int(created or 0),
            "last_message_at": int(last_msg or 0),
        }
    _conv_cache = out
    _conv_sig = sig
    _conv_read_ts = now
    return out


# ---------------- transcript：新版本的实时状态流 ----------------
SHELL_TOOLS = ("Bash", "PowerShell", "run_in_terminal", "execute_command")
FILE_TOOLS = ("Read", "Write", "Edit", "NotebookEdit", "ReadLints")
PATH_TOOLS = ("Grep", "Glob")

TOOL_LABEL_NEW = {
    "Bash": "执行", "PowerShell": "执行",
    "Read": "读取", "Write": "写入", "Edit": "编辑", "NotebookEdit": "编辑",
    "Grep": "搜索", "Glob": "查找", "ReadLints": "检查",
    "ViewImage": "看图", "WebFetch": "抓取", "WebSearch": "搜索",
    "BrowserNavigate": "打开", "BrowserSnapshot": "看页面", "BrowserClick": "点击",
    "BrowserTakeScreenshot": "截图", "BrowserFill": "填写", "BrowserType": "输入",
    "ToolSearch": "找工具", "DeferExecuteTool": "调用工具",
    "TaskCreate": "规划", "TaskUpdate": "规划", "TaskList": "看板",
    "Agent": "子任务", "TaskOutput": "等子任务", "AskUserQuestion": "提问",
    "SendMessage": "发消息",
}


class TranscriptState:
    """单个会话的 transcript 状态机（增量读文件尾部，只认明确事件）"""

    __slots__ = ("path", "offset", "pending", "last_ts", "user_ts", "done_ts",
                 "reason_ts", "tool_ts", "result_ts", "open_calls", "last_tool",
                 "last_file", "file_ts", "last_cmd", "cmd_ts", "step", "req",
                 "title", "branch", "active_since_ts", "last_kind")

    def __init__(self, path):
        self.path = path
        self.offset = 0
        self.pending = b""
        self.last_ts = 0.0
        self.user_ts = 0.0
        self.done_ts = 0.0
        self.reason_ts = 0.0
        self.tool_ts = 0.0
        self.result_ts = 0.0
        self.open_calls = {}
        self.last_tool = ""
        self.last_file = ""
        self.file_ts = 0.0
        self.last_cmd = ""
        self.cmd_ts = 0.0
        self.step = 0
        self.req = ""
        self.title = ""
        self.branch = "idle"
        self.active_since_ts = 0.0
        self.last_kind = ""

    def live_call(self, now):
        """最近一次仍算"在跑"的工具调用（name, ts）；没有则 None"""
        best = None
        for name, ts in self.open_calls.values():
            if now - ts > TR_OPEN_CALL_MAX:
                continue
            if best is None or ts > best[1]:
                best = (name, ts)
        return best

    def status(self, now):
        call = self.live_call(now)
        if call:
            if call[0] == "AskUserQuestion":
                self.branch = "tr_ask"
                return "awaiting_confirm"
            self.branch = "tr_tool"
            return "executing"

        # 只看"最后一条有意义的事件"：assistant 的正式回复才算回合结束。
        # 不能靠 user_ts/done_ts 比较——首次读尾部时可能漏掉很早的用户消息。
        if self.last_kind == "assistant":
            self.branch = "tr_done"
            return "completed"

        if self.last_kind and now - self.last_ts < TR_THINK_MAX:
            self.branch = "tr_think"
            return "thinking"

        self.branch = "idle"
        return "idle"

    def detail(self, status, now):
        if status == "awaiting_confirm":
            return "等待你确认"
        if status == "executing":
            label = TOOL_LABEL_NEW.get(self.last_tool, self.last_tool or "")
            if self.last_tool in SHELL_TOOLS and self.last_cmd and now - self.cmd_ts < DETAIL_TTL:
                return "$ " + _cmd_excerpt(self.last_cmd)
            if self.last_file and now - self.file_ts < DETAIL_TTL:
                base = ("%s %s" % (label, _short(self.last_file))).strip()
            else:
                base = label
            if self.step > 0:
                return ("%s·第%d步" % (base, self.step)) if base else "第%d步" % self.step
            return base
        if status == "thinking":
            return ("思考中·第%d步" % self.step) if self.step > 0 else "思考中"
        return ""


class TranscriptTracker:
    def __init__(self):
        self.states = {}
        self.scan_ts = 0.0

    def _discover(self, now):
        out = set()
        try:
            dirs = [d.path for d in os.scandir(projects_root) if d.is_dir()]
        except OSError:
            return out
        for d in dirs:
            try:
                it = os.scandir(d)
            except OSError:
                continue
            with it:
                for f in it:
                    if not f.name.endswith(".jsonl"):
                        continue
                    try:
                        st = f.stat()
                    except OSError:
                        continue
                    if st.st_size <= 0:
                        continue
                    if now - st.st_mtime > TR_FILE_TTL and f.path not in self.states:
                        continue
                    out.add(f.path)
        return out

    @staticmethod
    def _tail(path, size):
        try:
            with open(path, "rb") as f:
                f.seek(max(0, size - TR_TAIL_INIT))
                return f.read()
        except OSError:
            return b""

    def poll(self):
        now = time.time()
        if now - self.scan_ts > TR_SCAN_TTL or not self.states:
            self.scan_ts = now
            keep = self._discover(now)
            keep |= set(self.states)
        else:
            keep = set(self.states)

        for p in keep:
            try:
                size = os.path.getsize(p)
            except OSError:
                continue
            st = self.states.get(p)
            if st is None:
                st = self.states[p] = TranscriptState(p)
                st.offset = size
                data = self._tail(p, size)
                if size > len(data):          # 从中间开始读：去掉被截断的首行
                    nl = data.find(b"\n")
                    data = data[nl + 1:] if nl >= 0 else b""
                self._ingest(st, data)
                continue
            if size < st.offset:              # 文件被重写，按新会话重新算
                st.offset = 0
                st.pending = b""
                st.open_calls.clear()
                continue
            if size > st.offset:
                try:
                    with open(p, "rb") as f:
                        f.seek(st.offset)
                        data = f.read()
                except OSError:
                    continue
                st.offset = size
                self._ingest(st, data)

        # 过期会话：长时间没写入就丢掉，别让状态文件里堆一堆僵尸任务
        for p, st in list(self.states.items()):
            if st.last_ts and now - st.last_ts > TR_FILE_TTL:
                del self.states[p]

    def _ingest(self, st, data):
        if not data:
            return
        buf = st.pending + data
        lines = buf.split(b"\n")
        st.pending = lines.pop()           # 末行可能还没写完，留到下次
        for raw in lines:
            if not raw.strip():
                continue
            try:
                d = json.loads(raw.decode("utf-8", "replace"))
            except Exception:
                continue
            self._apply(st, d)

    def _apply(self, st, d):
        t = d.get("type")
        ts = (d.get("timestamp") or 0) / 1000.0
        if ts > st.last_ts:
            st.last_ts = ts
        pd = d.get("providerData") or {}
        rid = pd.get("conversationRequestId")
        if rid and rid != st.req:
            st.req = rid
            st.step = 0
        seq = pd.get("stepSeq")
        if isinstance(seq, int) and seq > st.step:
            st.step = seq

        if t == "message":
            role = d.get("role")
            if role == "user":
                st.user_ts = ts
                st.done_ts = 0.0
                st.open_calls.clear()
                st.last_file = ""
                st.last_cmd = ""
                st.step = 0
                st.last_kind = "user"
            elif role == "assistant":
                st.done_ts = ts
                st.last_kind = "assistant"
        elif t == "reasoning":
            st.reason_ts = ts
            st.last_kind = "reasoning"
        elif t == "function_call":
            name = d.get("name") or ""
            st.last_tool = name
            st.tool_ts = ts
            st.last_kind = "call"
            self._apply_args(st, name, d.get("arguments"), ts)
            cid = d.get("callId") or d.get("id")
            if cid:
                st.open_calls[cid] = (name, ts)
                if len(st.open_calls) > 128:
                    # 被中断的调用理论上拿不到 result，别让它无限堆着
                    cutoff = ts - TR_OPEN_CALL_MAX
                    st.open_calls = {k: v for k, v in st.open_calls.items()
                                     if v[1] >= cutoff}
        elif t == "function_call_result":
            cid = d.get("callId")
            if cid:
                st.open_calls.pop(cid, None)
            st.result_ts = ts
            st.last_kind = "result"
        elif t == "ai-title":
            title = d.get("aiTitle")
            if title:
                st.title = str(title)

    @staticmethod
    def _apply_args(st, name, args, ts):
        if isinstance(args, str):
            try:
                a = json.loads(args)
            except Exception:
                a = {}
        elif isinstance(args, dict):
            a = args
        else:
            a = {}
        if not isinstance(a, dict):
            a = {}
        if name in SHELL_TOOLS:
            cmd = a.get("command") or a.get("cmd") or ""
            if cmd:
                st.last_cmd = re.sub(r"\s+", " ", str(cmd).strip())[:300]
                st.cmd_ts = ts
            return
        fp = ""
        if name in FILE_TOOLS:
            fp = a.get("file_path") or a.get("notebook_path") or a.get("path") or ""
        elif name in PATH_TOOLS:
            fp = a.get("path") or ""
        if fp:
            st.last_file = os.path.basename(str(fp).replace("\\", "/"))
            st.file_ts = ts

    def conversation_ids(self):
        return [os.path.splitext(os.path.basename(p))[0] for p in self.states]

    def tasks_from_transcripts(self, convs, now):
        tasks = []
        for path, st in self.states.items():
            if not st.last_ts:
                continue
            cid = os.path.splitext(os.path.basename(path))[0]
            status = st.status(now)
            last_active = st.last_ts
            if status in ("idle", "completed") and now - last_active > DONE_KEEP_S:
                st.active_since_ts = 0.0
                continue
            if st.active_since_ts == 0.0:
                st.active_since_ts = st.user_ts or now
            info = convs.get(cid, {})
            tasks.append({
                "id": cid,
                "title": st.title or info.get("title") or "未命名任务",
                "status": status,
                "detail": st.detail(status, now),
                "started_at": info.get("created_at") or int(st.active_since_ts * 1000),
                "updated_at": int(last_active * 1000),
                "last_active_at": int(last_active * 1000),
                "window": "",
                # transcript 是有据可查的事件流，下游不许按静默时长把它降级掉
                "evidence": "log",
                "branch": st.branch,
            })
        return tasks

    def concurrent_tools(self, now):
        total = 0
        for st in self.states.values():
            total += len([1 for _n, ts in st.open_calls.values()
                          if now - ts <= TR_OPEN_CALL_MAX])
        return total


# ---------------- 日志跟踪 ----------------
class WindowState:
    __slots__ = ("conv", "stats_ts", "stats", "last_stream_ts", "last_tool_ts",
                 "last_stepend_ts", "tool_name", "last_log_ts",
                 "last_req_ts", "last_resp_ts", "cur_file", "cur_file_ts",
                 "cur_cmd", "cur_cmd_ts", "last_toolend_ts", "active_since_ts",
                 "last_confirm_ask_ts", "last_confirm_ok_ts",
                 "step_count", "agent_start_ts", "agent_ended_ts", "branch", "pending_since")

    def __init__(self):
        self.conv = None
        self.stats_ts = 0.0
        self.stats = {}
        self.last_stream_ts = 0.0
        self.last_tool_ts = 0.0
        self.last_stepend_ts = 0.0
        self.tool_name = ""
        self.last_log_ts = 0.0
        self.last_req_ts = 0.0
        self.last_resp_ts = 0.0
        self.cur_file = ""
        self.cur_file_ts = 0.0
        self.cur_cmd = ""
        self.cur_cmd_ts = 0.0
        self.last_toolend_ts = 0.0
        self.active_since_ts = 0.0
        self.last_confirm_ask_ts = 0.0
        self.last_confirm_ok_ts = 0.0
        self.step_count = 0
        self.agent_start_ts = 0.0
        self.agent_ended_ts = 0.0
        self.pending_since = 0.0

    def reset_activity(self):
        """窗口切换到新会话时清空旧会话的活性信号（避免状态污染）"""
        self.stats_ts = 0.0
        self.stats = {}
        self.last_stream_ts = 0.0
        self.last_tool_ts = 0.0
        self.last_stepend_ts = 0.0
        self.tool_name = ""
        self.last_req_ts = 0.0
        self.last_resp_ts = 0.0
        self.cur_file = ""
        self.cur_file_ts = 0.0
        self.cur_cmd = ""
        self.cur_cmd_ts = 0.0
        self.last_toolend_ts = 0.0
        self.active_since_ts = 0.0
        self.last_confirm_ask_ts = 0.0
        self.last_confirm_ok_ts = 0.0
        self.step_count = 0
        self.agent_start_ts = 0.0
        self.agent_ended_ts = 0.0
        self.pending_since = 0.0

    def status(self, vscdb_status, now):
        self.branch = "idle"
        full = pend = parse = False
        stats_fresh = bool(self.stats) and now - self.stats_ts < CONFIRM_TTL
        # 执行中只认新鲜、且晚于"最近一次工具结束"的统计
        stats_valid = stats_fresh and self.stats_ts > self.last_toolend_ts and now - self.stats_ts < STATS_TTL
        if stats_valid:
            if self.stats.get("full_executing", 0) > 0 or self.stats.get("stream_executing", 0) > 0:
                full = True
            if self.stats.get("parsing", 0) > 0:
                parse = True
        if stats_fresh and self.stats_ts > self.last_toolend_ts and self.stats.get("pending", 0) > 0:
            pend = True

        if pend:
            if not self.pending_since:
                self.pending_since = now
        else:
            self.pending_since = 0.0

        # ⓪ 日志里明确发出过"需要用户确认"（user_confirm_required），此后只要
        # 还没有确认完成 / 工具结束 / 回合结束，就一直在等人点允许。等确认期间
        # 日志完全静默（没有 Stats、没有流式输出），所以不能依赖 stats.pending
        # 的新鲜度，也不能被静默时长降级——实测旧逻辑下卡片过一会就跳回"空闲"。
        if (self.last_confirm_ask_ts > 0
                and self.last_confirm_ask_ts >= self.last_confirm_ok_ts
                and self.last_confirm_ask_ts >= self.last_toolend_ts
                and self.last_confirm_ask_ts >= self.agent_ended_ts
                and now - self.last_confirm_ask_ts < CONFIRM_MAX_SEC):
            self.branch = "confirm"
            return "awaiting_confirm"

        # 日志里明确的"回合结束"：之后没有任何新活动就是空闲
        after_end = max(self.last_tool_ts, self.last_stream_ts, self.last_req_ts,
                        self.last_stepend_ts, self.last_toolend_ts)
        if (self.agent_ended_ts > 0 and self.agent_ended_ts >= self.agent_start_ts
                and after_end <= self.agent_ended_ts
                and now - self.agent_ended_ts > 1.0):
            self.branch = "agent_end"
            return "idle"

        # 会话库已标记完成/失败，日志也安静：已结束
        if vscdb_status in ("Completed", "Failed") and now - self.last_active() > 15.0:
            self.branch = "vscdb_done"
            return "completed" if vscdb_status == "Completed" else "failed"

        # ① 等待用户确认：日志状态机里实例长时间停在 pending（最高优先级）
        if pend and self.pending_since and now - self.pending_since >= CONFIRM_MIN_SEC:
            self.branch = "confirm"
            return "awaiting_confirm"

        # ② 正在执行：有实例在 stream/full_executing，或 pending（自动通过的一瞬间）
        if full or pend:
            self.branch = "stats_exec"
            return "executing"

        # ③ 解析参数 / 正在思考
        if parse:
            self.branch = "parsing"
            return "thinking"

        if (self.last_tool_ts > self.last_toolend_ts
                and now - self.last_tool_ts < TOOL_OPEN_TIMEOUT):
            self.branch = "tool_open"
            return "executing"
        if now - self.last_stream_ts < ACT_WINDOW:
            self.branch = "stream"
            return "thinking"

        if vscdb_status == "Completed":
            self.branch = "vscdb_completed"
            return "completed"
        if vscdb_status == "Failed":
            self.branch = "vscdb_failed"
            return "failed"
        if vscdb_status == "Working":
            self.branch = "vscdb_working"
            return "waiting"
        return "idle"

    def detail(self, status, now):
        """可读的当前动作："$ 命令原文" / "写入 foo.py·第12步" """
        base = ""
        is_cmd = self.tool_name in ("execute_command", "run_command")
        if status in ("executing", "pending"):
            label = TOOL_LABEL.get(self.tool_name, self.tool_name or "")
            if is_cmd and self.cur_cmd and now - self.cur_cmd_ts < DETAIL_TTL:
                # 跑命令时直接显示命令本身，比"执行 python"有用
                base = "$ " + _cmd_excerpt(self.cur_cmd)
            elif self.cur_file and now - self.cur_file_ts < DETAIL_TTL:
                base = f"{label} {_short(self.cur_file)}".strip()
            elif self.cur_cmd and now - self.cur_cmd_ts < DETAIL_TTL:
                hint = _cmd_hint(self.cur_cmd)
                base = (f"{label} {hint}".strip() if hint else (label or "执行命令"))
            else:
                base = label

        if base.startswith("$ "):
            return base          # 命令已占满一行，不再叠步数
        if self.step_count > 0:
            return f"{base}·第{self.step_count}步" if base else f"第{self.step_count}步"
        return base

    def last_active(self):
        """最近一次"有意义"的活动（不能算 last_log_ts——那是无关心跳）"""
        return max(
            self.stats_ts, self.last_stream_ts, self.last_tool_ts,
            self.last_stepend_ts, self.last_toolend_ts,
            self.last_req_ts, self.last_resp_ts,
            self.agent_ended_ts, self.last_confirm_ask_ts,
        )


class LogTracker:
    def __init__(self):
        self.files = []
        self.scan_ts = 0.0
        self.offsets = {}
        self.windows = {}

    def _scan(self):
        try:
            sess = sorted([d for d in os.listdir(logs_root)
                           if os.path.isdir(os.path.join(logs_root, d))])
            if not sess:
                return []
            newest = os.path.join(logs_root, sess[-1])
            out = []
            for root, dirs, files in os.walk(newest):
                if "coding-copilot" not in root:
                    continue
                for f in files:
                    if f.endswith(".log") and not re.search(r"\.\d+\.log$", f):
                        out.append(os.path.join(root, f))
            return out
        except Exception:
            return []

    @staticmethod
    def _decode(data):
        for enc in ("utf-8", "gbk"):
            try:
                return data.decode(enc)
            except Exception:
                continue
        return data.decode("utf-8", errors="replace")

    def _ingest(self, path, text):
        w = self.windows.setdefault(path, WindowState())
        for line in text.splitlines():
            if not line:
                continue
            hit = False
            for mk in _SIG_MARKERS:
                if mk in line:
                    hit = True
                    break
            if not hit:
                continue

            ts = parse_ts(line)
            if ts:
                w.last_log_ts = max(w.last_log_ts, ts)

            m = RE_CONV.search(line)
            if m:
                new_cid = m.group(1)
                if w.conv and new_cid != w.conv:
                    w.reset_activity()
                w.conv = new_cid
                continue

            if RE_REQFIRE.search(line):
                if ts:
                    w.last_req_ts = max(w.last_req_ts, ts)
                continue

            if RE_RESPSTART.search(line):
                if ts:
                    w.last_resp_ts = max(w.last_resp_ts, ts)
                continue

            m = RE_FILECHANGE.search(line)
            if m:
                fp = m.group(1).replace("\\\\", "\\")
                w.cur_file = os.path.basename(fp)
                w.cur_file_ts = ts or time.time()
                if not w.tool_name:
                    w.tool_name = m.group(2)
                continue

            m = RE_CMDPARAM.search(line)
            if m:
                cmd = re.sub(r"\s+", " ", m.group(1).strip())
                w.cur_cmd = cmd[:300]
                w.cur_cmd_ts = ts or time.time()
                continue

            m = RE_STATS.search(line)
            if m:
                try:
                    w.stats = json.loads(m.group(1))
                    w.stats_ts = ts or time.time()
                except Exception:
                    pass
                continue

            if RE_STREAM.search(line):
                if ts:
                    w.last_stream_ts = max(w.last_stream_ts, ts)
                    w.last_resp_ts = max(w.last_resp_ts, ts)
                continue

            if RE_TOOLEND.search(line):
                if ts:
                    w.last_toolend_ts = max(w.last_toolend_ts, ts)
                continue

            if RE_CONFIRM_ASK.search(line):
                if ts:
                    w.last_confirm_ask_ts = max(w.last_confirm_ask_ts, ts)
                continue
            if RE_CONFIRM_OK.search(line):
                if ts:
                    w.last_confirm_ok_ts = max(w.last_confirm_ok_ts, ts)
                continue

            if RE_AGENT_START.search(line):
                if ts:
                    w.agent_start_ts = ts
                    w.agent_ended_ts = 0.0
                    w.step_count = 0
                continue
            m = RE_STEP_END.search(line)
            if m:
                w.step_count = max(w.step_count, int(m.group(1)))
                continue
            if RE_AGENT_END.search(line):
                if ts:
                    w.agent_ended_ts = max(w.agent_ended_ts, ts)
                continue

            if RE_TOOL.search(line):
                if ts:
                    w.last_tool_ts = max(w.last_tool_ts, ts)
                    w.last_resp_ts = max(w.last_resp_ts, ts)
                mt = RE_TOOLNAME.search(line) or RE_TOOLNAME2.search(line)
                if mt:
                    w.tool_name = mt.group(1)
                continue

            if RE_STEPEND.search(line):
                if ts:
                    w.last_stepend_ts = max(w.last_stepend_ts, ts)

    def poll(self):
        now = time.time()
        if now - self.scan_ts > LOG_SCAN_TTL or not self.files:
            new_files = set(self._scan())
            self.windows = {p: w for p, w in self.windows.items() if p in new_files}
            self.offsets = {p: o for p, o in self.offsets.items() if p in new_files}
            self.files = list(new_files)
            self.scan_ts = now

        for p in self.files:
            try:
                size = os.path.getsize(p)
            except Exception:
                continue
            off = self.offsets.get(p)
            data = b""
            if off is None:
                try:
                    with open(p, "rb") as f:
                        f.seek(max(0, size - TAIL_INIT))
                        data = f.read()
                except Exception:
                    pass
                self.offsets[p] = size
            elif size > off:
                try:
                    with open(p, "rb") as f:
                        f.seek(off)
                        data = f.read()
                except Exception:
                    pass
                self.offsets[p] = size
            elif size < off:
                self.offsets[p] = 0

            if data:
                self._ingest(p, self._decode(data))

    def concurrent_tools(self):
        now = time.time()
        total = 0
        for w in self.windows.values():
            if w.stats_ts and now - w.stats_ts < 60.0 and w.stats_ts > w.last_toolend_ts:
                try:
                    total += int(w.stats.get("activeInstances", 0) or 0)
                except Exception:
                    pass
        return total

    def _extract_window(self, path):
        parts = path.replace("\\", "/").split("/")
        for p in parts:
            if p.startswith("window") and p[6:].isdigit():
                return p
        return ""

    def tasks_from_logs(self, sessions, now):
        best = {}
        for path, w in self.windows.items():
            cid = w.conv
            if not cid:
                continue
            la = w.last_active()
            if cid not in best or la > best[cid][0].last_active():
                best[cid] = (w, self._extract_window(path))

        tasks = []
        for cid, (w, win) in best.items():
            v = sessions.get(cid, {})
            title = v.get("title") or "未命名任务"
            status = w.status(v.get("status", ""), now)
            last_active = w.last_active()

            ended = status in ("completed", "failed") or (status == "idle" and now - last_active > 120.0)
            if ended:
                w.active_since_ts = 0.0
            elif w.active_since_ts == 0:
                w.active_since_ts = now

            if status in ("idle", "completed") and now - last_active > DONE_KEEP_S:
                continue
            tasks.append({
                "id": cid,
                "title": title,
                "status": status,
                "detail": w.detail(status, now),
                "started_at": int(w.active_since_ts * 1000),
                "updated_at": int(last_active * 1000),
                "last_active_at": int(last_active * 1000),
                "window": win,
                # log = 状态由日志事件推出（有据可依）；vscdb = 只靠会话库兜底
                "evidence": ("log" if w.branch in LOG_BRANCHES else "vscdb"),
                "branch": w.branch,
            })
        return tasks


def build_payload(sessions, convs, log_tracker, tr_tracker):
    now = time.time()
    if not proc_running():
        return {"status": "offline", "task": "", "detail": "", "tasks": [],
                "progress": 0, "queueCount": 0, "concurrent": 0,
                "started_at": 0, "updated_at": int(now * 1000), "evidence": "none"}

    # transcript（新版本）是主数据源；旧日志链路只在还有信号时补充（老版本 IDE）
    tasks = tr_tracker.tasks_from_transcripts(convs, now)
    seen_ids = {t["id"] for t in tasks}
    for t in log_tracker.tasks_from_logs(sessions, now):
        if t["id"] not in seen_ids:
            tasks.append(t)
            seen_ids.add(t["id"])

    # vscdb 兜底：只有在日志里完全没识别到任务时，才用 vscdb 的 Working 会话补位。
    # 否则那些"挂着的旧会话"（vscdb 仍标 Working 但日志毫无活动）会抢占顶层，
    # 显示成"执行中"却没有任何动作，误导用户。
    if not tasks:
        for cid, info in sessions.items():
            if info.get("status", "") == "Working":
                ua = info.get("updatedAt", 0) / 1000.0
                if now - ua < DONE_KEEP_S:
                    tasks.append({
                        "id": cid,
                        "title": info.get("title") or "未命名任务",
                        "status": "waiting",
                        "detail": "",
                        "started_at": 0,
                        "updated_at": info.get("updatedAt", 0),
                        "last_active_at": info.get("updatedAt", 0),
                        "window": "",
                        "evidence": "vscdb",
                        "branch": "vscdb_fallback",
                    })
                    break

    # 排序：按"进行中程度"分级
    def _relevance(t):
        st = t["status"]
        # 等待用户点确认的任务排最前：它需要人动手，卡片顶部就该显示它在等什么
        if st in ("awaiting", "awaiting_confirm"):
            return 0
        if st in ("executing", "thinking"):
            return 1
        if st == "pending":
            return 2
        if st == "waiting":
            return 3
        return 4
    # 同优先级下：有日志/transcript 证据的任务排前面——它们带工具名/步数，信息更全；
    # 仅由 vscdb 补出来的任务（window 为空、evidence=vscdb）不应该抢占顶层显示。
    tasks.sort(key=lambda x: (
        _relevance(x),
        0 if (x.get("window") or x.get("evidence") == "log") else 1,
        -x["last_active_at"],
    ))

    priority = ["awaiting_confirm", "executing", "pending", "thinking", "awaiting",
                "waiting", "completed", "failed", "idle"]
    overall = "idle"
    for p in priority:
        if any(t["status"] == p for t in tasks):
            overall = p
            break

    if overall in ("executing", "thinking"):
        final_status = overall
    elif overall == "awaiting":
        final_status = "awaiting"
    elif overall == "awaiting_confirm":
        final_status = "awaiting_confirm"
    elif overall in ("pending", "waiting"):
        final_status = "working"
    else:
        final_status = "idle"

    top = tasks[0] if tasks else {"title": "", "status": "idle", "detail": ""}

    mapped_tasks = []
    for t in tasks:
        mt = dict(t)
        mt["status"] = WIDGET_STATUS_MAP.get(t["status"], t["status"])
        mapped_tasks.append(mt)

    # 只有一个任务时不显示"队列"（widget 在 progress==0 且 queueCount==0 时显示"—"）
    queue_count = len(mapped_tasks) if len(mapped_tasks) > 1 else 0
    concurrent = tr_tracker.concurrent_tools(now) + log_tracker.concurrent_tools()

    top_title = top.get("title", "")
    top_detail = top.get("detail", "")
    progress = 0
    if final_status == "idle":
        queue_count = 0
        concurrent = 0
        mapped_tasks = []
        top_title = ""
        top_detail = ""
        started_at = 0
    else:
        total = len(tasks)
        done_cnt = sum(1 for t in tasks if t["status"] in ("completed", "failed"))
        progress = round(done_cnt / total * 100) if total else 0
        started_at = int(top.get("started_at", 0) or 0)

    # vscdb 里的标题可能是整段用户输入，截断避免挤爆卡片
    if len(top_title) > 28:
        top_title = top_title[:27] + "…"
    task_text = top_title
    if top_detail and final_status != "idle":
        task_text = f"{top_detail}｜{top_title}"
    # 多任务时加序号，让卡片上能看出"还有别的任务在跑"（widget 只渲染一行）
    if queue_count > 1 and final_status != "idle":
        task_text = f"[1/{queue_count}] {task_text}"

    # 本次状态是"日志推出来的"还是"只靠 vscdb 兜底"：
    # 后者才允许下游按静默时长降级，日志有据的状态不允许被时间猜掉
    if final_status == "idle":
        evidence = "none"
    else:
        evidence = "log" if any(
            t["status"] == overall and t.get("evidence") == "log" for t in tasks
        ) else "vscdb"

    return {
        "status": WIDGET_STATUS_MAP.get(final_status, final_status),
        "task": task_text,
        "detail": top_detail,
        "tasks": mapped_tasks,
        "progress": progress,
        "queueCount": queue_count,
        "concurrent": concurrent,
        "started_at": started_at,
        "updated_at": int(now * 1000),
        "evidence": evidence,
        "branch": top.get("branch", ""),
    }


def _pid_alive(pid):
    """判断 pid 是否仍是 python 进程。

    只判断"pid 存在"不够：旧 pidfile 里的 pid 可能被系统复用给别的程序，
    会让新实例误以为已有实例在跑而直接退出（实测踩过，脚本起不来）。
    """
    _kernel32.OpenProcess.restype = ctypes.c_ssize_t
    _kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    _kernel32.CloseHandle.argtypes = [ctypes.c_ssize_t]
    _kernel32.QueryFullProcessImageNameW.argtypes = [
        ctypes.c_ssize_t, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    h = _kernel32.OpenProcess(0x1000, False, int(pid))
    if not h:
        return False
    try:
        buf = ctypes.create_unicode_buffer(1024)
        sz = wintypes.DWORD(1024)
        if _kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(sz)):
            p = buf.value.lower()
            return p.endswith("python.exe") or p.endswith("pythonw.exe")
        return False
    finally:
        _kernel32.CloseHandle(ctypes.c_ssize_t(h))


_PIDFILE = os.path.join(out_dir, "codebuddy_status_export.pid")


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


def write_payload(payload):
    """内容未变化时只按心跳写盘，避免每 2 秒无谓的写 IO。

    widget 用 updated_at 判断数据是否新鲜（超过 5 分钟视为过期），
    所以空闲时仍需每 15 秒刷一次心跳。
    """
    global _last_key, _last_write_ts
    now = time.time()
    key = json.dumps({k: v for k, v in payload.items() if k != "updated_at"},
                     ensure_ascii=False, sort_keys=True)
    if key == _last_key and now - _last_write_ts < HEARTBEAT_S:
        return
    payload["updated_at"] = int(now * 1000)
    tmp = out_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    os.replace(tmp, out_path)
    _last_key = key
    _last_write_ts = now


def main_loop():
    log_tracker = LogTracker()
    tr_tracker = TranscriptTracker()
    while True:
        try:
            tr_tracker.poll()
            convs = read_conversations(tr_tracker.conversation_ids())
            # 新版本 IDE 不写旧状态信号：有 transcript 就完全跳过旧链路，
            # 省掉 vscdb 解析（0.3ms）和每 5 秒一次 logs 目录 os.walk
            if tr_tracker.states:
                sessions = {}
            else:
                sessions = read_vscdb_sessions()
                log_tracker.poll()
            payload = build_payload(sessions, convs, log_tracker, tr_tracker)
            write_payload(payload)
        except Exception as e:
            print("err:", e, file=sys.stderr)
        time.sleep(POLL_S)


def _once():
    """调试用：跑一轮，把 payload 打到 stdout（不写文件、不占 pidfile）"""
    log_tracker = LogTracker()
    tr_tracker = TranscriptTracker()
    tr_tracker.poll()
    sessions = read_vscdb_sessions()
    convs = read_conversations(tr_tracker.conversation_ids())
    log_tracker.poll()
    print(json.dumps(build_payload(sessions, convs, log_tracker, tr_tracker),
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    if "--once" in sys.argv:
        _once()
        sys.exit(0)
    if not acquire_pidfile():
        sys.exit(0)
    main_loop()
