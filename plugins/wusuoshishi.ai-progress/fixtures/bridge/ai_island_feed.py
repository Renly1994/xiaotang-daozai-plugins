"""岛仔 AI 工作进度：把 CodeBuddy / Trae CN / WorkBuddy（国内 + 国际版）的状态文件合成单一 feed。

岛仔插件通过本机回环地址读取聚合结果，所以这里做两层输出：
- HTTP：http://127.0.0.1:17321/ai-island-feed.json（插件 source.read: "loopback" 读这个地址）
- 文件：%USERPROFILE%/.qclaw/state/ai-island-feed.json（留作调试与兼容）

- 0.1 秒轮询状态源，内容变化立即更新，另有 20 秒心跳
- 单个来源超过 STALE_SEC 没更新时标记 stale（插件据此显示"未运行/数据过期"）
- 只监听 127.0.0.1，不联网、不上传任何数据
"""

import ctypes
import json
import os
import threading
import time
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOME = os.path.expanduser("~")
STATE_DIR = os.path.join(HOME, ".qclaw", "state")
OUT = os.path.join(STATE_DIR, "ai-island-feed.json")
PIDFILE = os.path.join(STATE_DIR, "ai_island_feed.pid")

FEED_HOST = "127.0.0.1"
FEED_PORT = int(os.environ.get("DAOZAI_AI_FEED_PORT", "17321"))
FEED_PATH = "/ai-island-feed.json"

POLL_SEC = 0.1
HEARTBEAT_SEC = 20.0
STALE_SEC = 180
TASK_MAX = 80

SOURCES = [
    ("codebuddy", "CodeBuddy", os.path.join(HOME, ".codebuddy", "state", "codebuddy-status.json")),
    ("trae", "Trae CN", os.path.join(HOME, ".qclaw", "state", "trae-status.json")),
    ("workbuddy", "WorkBuddy", os.path.join(HOME, ".qclaw", "state", "workbuddy-status.json")),
    ("workbuddy-intl", "WorkBuddy 国际版", os.path.join(HOME, ".qclaw", "state", "workbuddy-intl-status.json")),
]

ACTIVE_STATES = {"thinking", "working", "outputting", "awaiting", "awaiting_confirm", "confirm", "error"}


def clean(value, limit):
    if not isinstance(value, str):
        return ""
    text = " ".join(value.replace("\r", " ").replace("\n", " ").split())
    return text[:limit]


def to_ms(value):
    if not isinstance(value, (int, float)):
        return 0
    return int(value if value > 1e12 else value * 1000)


_raw_cache = {}      # path -> (mtime_ns, size, 解析结果)


def _read_source(path, st):
    """源文件没变就直接用上次解析结果。

    三个导出器都是"写临时文件再 os.replace"，内容一变 mtime 必变，所以按
    (mtime, size) 判断即可，省掉每 0.4 秒三次 open + json.load。
    前提：同一个导出器两次写盘至少隔一个轮询周期（>= 0.5 秒），mtime 一定不同；
    只有亚毫秒内连续写两次才可能撞到同一个时间刻度。
    读失败不缓存，下一个周期照常重试（与之前行为一致）。
    """
    key = (st.st_mtime_ns, st.st_size)
    c = _raw_cache.get(path)
    if c and c[0] == key:
        return c[1]
    raw = None
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            raw = json.load(fh)
    except (OSError, ValueError):
        raw = None
    if raw is not None:
        _raw_cache[path] = (key, raw)
    return raw


def read_client(cid, name, path, now):
    item = {
        "id": cid,
        "name": name,
        "status": "offline",
        "task": "",
        "detail": "",
        "started_at": 0,
        "updated_at": 0,
        "queue": 0,
        "concurrent": 0,
        "progress": 0,
        "stale": True,
        "tasks": [],
        "last_active_at": 0,
    }
    try:
        st = os.stat(path)
    except OSError:
        return item
    mtime = st.st_mtime
    raw = _read_source(path, st)
    if not isinstance(raw, dict):
        return item

    status = clean(raw.get("status"), 24).lower() or "idle"
    updated_at = to_ms(raw.get("updated_at")) or int(mtime * 1000)
    age = now - updated_at / 1000.0

    tasks = []
    for raw_task in (raw.get("tasks") or [])[:8]:
        if not isinstance(raw_task, dict):
            continue
        title = clean(raw_task.get("title"), TASK_MAX) or clean(raw_task.get("detail"), TASK_MAX)
        if not title:
            continue
        tasks.append({
            "title": title,
            "status": clean(raw_task.get("status"), 16).lower() or "idle",
            "detail": clean(raw_task.get("detail"), 24),
            "started_at": to_ms(raw_task.get("started_at")),
            "updated_at": to_ms(raw_task.get("updated_at")),
            "window": clean(raw_task.get("window"), 12),
        })

    item.update(
        status=status if status != "offline" else "offline",
        task=clean(raw.get("task"), TASK_MAX),
        detail=clean(raw.get("detail"), 40),
        started_at=to_ms(raw.get("started_at")),
        updated_at=updated_at,
        queue=int(raw.get("queueCount") or 0),
        concurrent=int(raw.get("concurrent") or 0),
        progress=max(0, min(100, int(raw.get("progress") or 0))),
        stale=age > STALE_SEC or status == "offline",
        tasks=tasks,
        # 最后一次真实活动（任务的 updated_at 即源里的 last_active），
        # 用来纠正"会话还挂着 Working 但其实早就停了"的假执行中
        last_active_at=max([t["updated_at"] for t in tasks] or [0]),
        # log = 状态有日志证据；vscdb/none = 只靠会话库兜底，才允许按静默降级
        evidence=clean(raw.get("evidence"), 12) or "log",
        branch=clean(raw.get("branch"), 24),
    )
    if item["status"] == "offline":
        item["stale"] = True
    return item


def build(now):
    clients = [read_client(cid, name, path, now) for cid, name, path in SOURCES]
    active = [c for c in clients if c["status"] in ACTIVE_STATES and not c["stale"]]
    return {
        "v": 1,
        "updated_at": int(now),
        "active": len(active),
        "clients": clients,
        "sms": read_sms(now),
    }


SMS_FEED = os.path.join(STATE_DIR, "sms-code-feed.json")


def read_sms(now):
    """把验证码监听脚本产出的最新验证码并进 AI feed（岛仔插件只能读一个文件）。"""
    try:
        with open(SMS_FEED, "r", encoding="utf-8", errors="replace") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return None
    codes = data.get("codes") if isinstance(data, dict) else None
    if not isinstance(codes, list) or not codes:
        return None
    nowi = int(now)
    live, latest = None, None
    for c in codes:
        if not isinstance(c, dict) or not c.get("code"):
            continue
        if latest is None:
            latest = c
        if not c.get("expired") and int(c.get("expires_at") or 0) > nowi:
            live = c
            break
    pick = live or latest
    return {
        "code": str(pick.get("code")),
        "brand": str(pick.get("brand") or ""),
        "expires_at": int(pick.get("expires_at") or 0),
        "expired": pick is not live,
    }


def signature(payload):
    """只比较岛上看得见的内容：状态词、命令/说明、任务标题、验证码。"""
    parts = [str(payload.get("active"))]
    sms = payload.get("sms")
    if isinstance(sms, dict):
        parts.append("sms:%s|%s" % (sms.get("code"), sms.get("expired")))
    for c in payload.get("clients") or []:
        parts.append("|".join([
            str(c.get("id")),
            str(c.get("status")),
            str(c.get("detail")),
            # 任务级 detail 也要进签名：命令原文 / "第N步" 变化时卡片文字要立刻刷新，
            # 只靠 20 秒心跳兜底会明显感觉慢
            ",".join("%s=%s|%s" % (t.get("title"), t.get("status"), t.get("detail"))
                     for t in (c.get("tasks") or [])),
        ]))
    return "\n".join(parts)


# 最近一次生成的 feed 文本，HTTP 服务直接返回它
LATEST = {"text": "", "updated_at": 0}


def write_payload(payload, force):
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    LATEST["text"] = text
    LATEST["updated_at"] = int(payload.get("updated_at") or 0)
    try:
        with open(OUT, "r", encoding="utf-8") as fh:
            old = fh.read()
        if not force and old == text:
            return False
    except OSError:
        pass
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, OUT)
    return True


# ---------- 本机回环 HTTP 服务 ----------
# 岛仔插件 source.read: "loopback" 只能 GET 一个地址，最多读 128 KiB，预算 2 秒。
# 这里只监听 127.0.0.1，不对外网开放。
class FeedHandler(BaseHTTPRequestHandler):
    server_version = "DaozaiAiFeed/1.0"

    def _send(self, code, body):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in (FEED_PATH, "/"):
            text = LATEST["text"]
            if not text:
                text = json.dumps({
                    "v": 1, "updated_at": int(time.time()), "active": 0,
                    "clients": [], "sms": None,
                }, ensure_ascii=False, separators=(",", ":"))
            self._send(200, text)
        elif path == "/health":
            self._send(200, json.dumps({"ok": True, "updated_at": LATEST["updated_at"]}))
        else:
            self._send(404, json.dumps({"error": "not found"}))

    def log_message(self, fmt, *args):
        pass


class FeedServer(ThreadingHTTPServer):
    daemon_threads = True
    # Windows 上 SO_REUSEADDR 会允许抢占已占用的端口，这里必须关掉
    allow_reuse_address = False


def start_http():
    while True:
        try:
            server = FeedServer((FEED_HOST, FEED_PORT), FeedHandler)
            break
        except OSError as exc:
            print("ai_island_feed: 端口 %d 暂不可用（%s），5 秒后重试" % (FEED_PORT, exc), flush=True)
            time.sleep(5)
    threading.Thread(target=server.serve_forever, name="feed-http", daemon=True).start()
    print("ai_island_feed: http://%s:%d%s" % (FEED_HOST, FEED_PORT, FEED_PATH), flush=True)
    return server


def pid_alive(pid):
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.OpenProcess.restype = ctypes.c_ssize_t
    kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    handle = kernel32.OpenProcess(0x1000, False, int(pid))
    if not handle:
        return False
    kernel32.CloseHandle(ctypes.c_ssize_t(handle))
    return True


def already_running():
    try:
        with open(PIDFILE, "r", encoding="utf-8") as fh:
            pid = int(fh.read().strip())
    except (OSError, ValueError):
        return False
    if pid <= 0 or pid == os.getpid():
        return False
    if not pid_alive(pid):
        return False
    return True


def main():
    os.makedirs(STATE_DIR, exist_ok=True)
    if already_running():
        return
    try:
        with open(PIDFILE, "w", encoding="utf-8") as fh:
            fh.write(str(os.getpid()))
    except OSError:
        pass

    start_http()
    last_sig = None
    last_write = 0.0
    while True:
        try:
            now = time.time()
            payload = build(now)
            sig = signature(payload)
            changed = sig != last_sig
            force = (now - last_write) >= HEARTBEAT_SEC
            if changed or force:
                payload["updated_at"] = int(now)
                if write_payload(payload, force):
                    last_sig = sig
                    last_write = now
            time.sleep(POLL_SEC)
        except KeyboardInterrupt:
            break
        except Exception as exc:  # 单次异常不退出，避免插件长期失去数据
            print("ai_island_feed:", exc, flush=True)
            time.sleep(POLL_SEC * 3)


if __name__ == "__main__":
    main()
