# 手机验证码转发

在岛仔状态页和常驻胶囊实时查看手机转发的短信验证码，并支持一键复制。收到新验证码时弹出提醒并记录最近历史，点击主卡片或常驻胶囊即可将验证码写入剪贴板。

安装后在「设置 → 插件 → 已安装」启用，再前往插件详情的「授权数据源」保存本机回环地址 `http://127.0.0.1:8765/latest`。停用插件或关闭「设置 → 页面管理 → 状态详情」后立即停止读取并撤下画面，卸载时可选择保留历史记录。插件不访问公网，可完全离线使用。

数据仅来自用户本机授权的只读回环接口（`source.read: "loopback"`），支持 UTF-8 纯文本或 JSON 报文，自动从中文签名（`【平台名】`）、银行动态密码（跳过卡尾号/金额/时间）和 `G-xxxxxx` 等格式中提取 4–8 位验证码。本插件不随包携带后台程序，下方附带本机接收服务的参考实现源码与手动启停方式。

## 读取字段与接口契约

插件每次请求预算 2 秒（前台 5 秒刷新一次，后台/锁屏至少 60 秒）向用户授权的回环地址发送 `GET` 请求，兼容纯文本短信或以下 JSON 格式（单对象或数组 `[]` / `items` / `messages` / `records` / `list` / `data` 均可）：

```json
[
  {
    "id": "sms-1001",
    "sender": "10690000111",
    "code": "",
    "content": "【示例平台】验证码：849201，用于登录验证，5分钟内有效。",
    "timestamp": 1797241392
  }
]
```

| 字段 | 说明 |
| --- | --- |
| `id` / `msg_id` / `uuid` | 可选，用于去重与新码提醒判定；省略时按内容自动生成哈希 |
| `content` / `text` / `message` / `msg` / `body` | 短信正文；若存在 `code` / `otp` / `pin` 优先使用，否则由正文正则提取 |
| `sender` / `from` / `app` / `source` / `title` | 来源名称；当为纯号码或为空时，优先提取正文中的 `【签名】` |
| `timestamp` / `time` / `received_at` / `created_at` | 可选秒级/毫秒级 Unix 时间戳或日期字符串，省略时使用当前时间 |

## 设置项说明

- **接收来源名称**：展示在状态页顶栏的设备标签（默认「我的手机」）。
- **验证码有效时长**：1–60 分钟（默认 5 分钟）；到期后胶囊自动收起、状态卡显示「已过期」。
- **仅提取纯数字验证码（4–8 位）**：开启后忽略含字母的混合验证码。
- **忽略包含关键词的短信**：英文或中文逗号分隔，填写 `-` 表示不过滤。
- **保留最近验证码条数**：1–10 条（默认 5 条）。
- **收到新验证码时弹出提醒**：新收到未过期验证码时弹出一次 `notice`（60 秒内最多一条）。
- **常驻胶囊打码隐藏验证码**：常驻胶囊将验证码显示为 `••••••`，点击仍可直接复制原文。

## 附：本机接收服务参考实现与启停方式

本插件只做本机回环只读查询，手机端需通过短信转发工具（如 Android 的 SmsForwarder 或 iOS 快捷指令）将验证码 `POST` 到你电脑上运行的本机 HTTP 接收端。

下方提供零第三方依赖的 Python 标准库参考实现（可保存为任意独立目录中的 `server.py`，**请勿放入插件包目录**）：

```python
import json
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOCK = threading.Lock()
RECORDS = deque(maxlen=20)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?", 1)[0] == "/health":
            payload = {"ok": True, "count": len(RECORDS)}
        else:
            with LOCK:
                payload = list(RECORDS)
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(min(length, 65536)).decode("utf-8", errors="replace").strip()
        if not raw:
            self._reply_json({"ok": False, "error": "empty body"}, 400)
            return
        try:
            data = json.loads(raw)
        except Exception:
            data = {"content": raw}
        if not isinstance(data, dict):
            data = {"content": str(data)}

        now = int(time.time())
        item = {
            "id": str(data.get("id") or f"sms-{now}-{time.monotonic_ns() % 100000}"),
            "sender": str(data.get("sender") or data.get("from") or ""),
            "code": str(data.get("code") or ""),
            "content": str(data.get("content") or data.get("text") or data.get("msg") or raw),
            "timestamp": data.get("timestamp") or data.get("time") or now,
        }
        with LOCK:
            RECORDS.appendleft(item)
        self._reply_json({"ok": True, "id": item["id"]}, 200)

    def _reply_json(self, obj, code):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    try:
        ThreadingHTTPServer(("0.0.0.0", 8765), Handler).serve_forever()
    except OSError:
        pass
```

### 手动启动与停止

- **手动启动**（需 Python 3.8+）：
  ```powershell
  python server.py
  ```
- **手动停止**：在运行终端按 `Ctrl+C`；若后台隐藏运行，可在 PowerShell 中终止对应进程：
  ```powershell
  Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'python*' -and $_.CommandLine -like '*server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  ```
- **手机端配置（以 SmsForwarder 为例）**：在局域网或异地组网下，新增 Webhook 发送通道指向 `http://<电脑局域网IP>:8765/push`（`POST`，JSON 如 `{"sender":"[from]","content":"[msg]"}`），在转发规则中匹配「验证码」「校验码」等关键词即可（需注意放行 Windows 防火墙对 `python.exe` 的入站连接）。

## 许可

MIT License，见 [LICENSE](LICENSE)。
