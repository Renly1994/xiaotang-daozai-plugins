# 迈从 G98 V3 电量

> 非官方插件：与迈从（MCHOSE）无隶属或合作关系。仅对该型号接收器发送只读电量查询，不含厂商代码或素材。

在岛仔「状态」页和岛上常驻位显示迈从（MCHOSE）G98 V3 键盘 2.4G 连接下的电量与充电状态。充电时电量条中间显示闪电标记；刷新间隔 10 秒（低于 60 秒的间隔仅在卡片可见时生效）。

## 安装与授权

1. 把下方「桥接服务全文」保存为 `mchose_bridge.py`，安装依赖：`pip install hidapi`，运行 `python mchose_bridge.py`。
2. 在「设置 → 插件 → 已安装」启用本插件。
3. 在插件详情「授权数据源」填入 `http://127.0.0.1:17359/status` 并保存。

启动命令统一用 `python mchose_bridge.py`；本仓库不随插件分发任何批处理或可执行文件。

插件只读取回环地址，不联网、不上传任何数据。桥接服务未启动或未授权时，插件显示离线提示，不影响岛仔其他功能；停用或卸载插件后，桥接服务需要手动关闭（结束 `python.exe` / `pythonw.exe` 进程即可）。

## 状态口径

状态页与岛上常驻位使用同一套四种口径，不混用：

| 设备回包 | 状态页 | 常驻位 |
|---|---|---|
| `chargeState=charging` | `键盘 42% · 充电中`，副标题「2.4G 无线 · 充电中」 | 电量条中间画闪电 |
| `chargeState=full` | `键盘 100% · 已充满` | 不画闪电（已充满 ≠ 正在充） |
| `chargeState=no-charge` | `键盘 95%`，副标题「2.4G 无线 · 未充电」 | 普通电量条 |
| `chargeState=unknown` | `键盘 77%`，副标题「2.4G 无线 · 充电状态未知」 | 普通电量条 |
| 读数超过 30 秒未更新、缺采样时间、或采样时间晚于当前时间（系统时间被回拨） | `键盘 96% · 旧读数`，数值转灰、不画闪电、不触发低电量提醒 | `旧 96%` + 灰条 |

没有读数时按桥接给的原因码分开提示，且都显示「上次 88%」+ 相对时间，常驻位显示 `旧 88%`，不伪装成实时电量：

| 桥接 `offline[].code` | 标签 |
|---|---|
| `no-answer` | 键盘休眠，暂无读数 |
| `not-connected` | 未检测到接收器 |
| `open-failed` / `write-failed` | 接收器被占用 |
| 桥接进程未运行 | 桥接服务未启动 |
| 回包结构不对 | 桥接回包异常 |

## 来源与范围

- 桥接服务：`mchose_bridge.py`（见下方全文），只向接收器的厂商集合发送一条只读的 `getBattery` 查询，不修改设备任何设置。
- 设备过滤：只在 VID `3837` / PID `1015`、厂商集合 `0xFF80` usage `0x01`、接口 2 上打开设备。其他 HID 设备（包括同厂商集合的其他品牌）一律跳过，不打开、不发报文。
- 授权地址：`http://127.0.0.1:17359/status`，只绑定 `127.0.0.1`，外部无法访问。
- 读取数据：JSON 中的设备名称、连接方式（2.4G）、电量百分比、充电状态、是否在线；不含按键、宏或其他隐私数据。
- 兼容范围：迈从 G98 V3 键盘经 2.4G 接收器连接（USB `3837:1015`，厂商集合 `0xFF80` usage `0x01`，64 字节报文）。同系列其他机型未验证，协议不兼容时显示离线。
- 环境依赖：Windows、Python 3、`pip install hidapi`。
- 诊断：`GET /diag` 返回 `target`（硬匹配的五元组）、`matched`（枚举到的目标集合）、`status`（**只回放已有缓存，无缓存时为 null**）、`cachedAt` 与日志路径；不打开设备、不发报文、不触发采集，可用于核对过滤是否生效。
- 失败原因：`offline[].code` 给出 `no-answer` / `not-connected` / `open-failed` / `write-failed` 等机器可读值，插件据此区分「休眠」和「没插接收器」。
- 上游版本：在岛仔 v0.6.75 上试装并用 `--plugin-test` 校验通过。
- 许可：插件代码按 MIT 许可分发，见 `LICENSE`。

## 协议依据

M HUB（迈从官方驱动 1.1.26）的界面是远程网页驱动，用 WebHID 直接对接收器发厂商报文。
G98 V3 属其「磁轴」机型，报文为：报告 ID `0x4D` + 版本 `0x01` + 标志 `0x03` + 数据长度 + 命令（2 字节，低位在前）
+ bizCode `0x00` + 序号 + 数据区 + XOR 校验（对版本之后的全部字节求异或），补零到 64 字节。
`getBattery` 命令为 `0x0904`（2308），响应数据区 2 字节：`data[0]` 充电状态（0 未充 / 1 充电 / 2 充满），
`data[1]` 电量百分比。实测回包 `4D 01 03 02 04 09 00 00 00 5F 53` → 未充电 95%。

## 桥接服务全文

保存为 `mchose_bridge.py` 后运行：`python mchose_bridge.py`。

```python
"""迈从 G98 V3 2.4G 接收器电量桥接服务。

岛仔插件只能读本机回环 HTTP，所以这里把接收器的 HID 查询包成 GET /status。

协议来源：M HUB 网页驱动（瓷轴 cz SDK）HidSession 层，
  报告 ID 0x4D，帧 = [ver=1, flags=3, len, cmdLo, cmdHi, biz=0, seq, data..., xor]
  getBattery 命令 = 2308 (0x0904)，响应 data[0]=充电状态(0未充/1充电/2满)，
  data[1]=电量百分比。已在 3837:1015 接收器上实测通过。

只做只读查询，不发送任何写配置指令。
"""
from __future__ import annotations

import json
import os
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import hid

HOST, PORT = "127.0.0.1", 17359
LOG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bridge.log")
# 唯一放行的设备：迈从 G98 V3 的 2.4G 接收器及其厂商集合。
# 任何不匹配 VID/PID/接口/厂商集合的设备都不会被打开，更不会收到报文。
TARGET_VID, TARGET_PID = 0x3837, 0x1015
TARGET_USAGE_PAGE, TARGET_USAGE, TARGET_INTERFACE = 0xFF80, 0x01, 2
REPORT_ID = 0x4D
CMD_BATTERY = 0x0904
REPORT_SIZE = 64
CACHE_SECONDS = 4
ATTEMPTS = 3
READ_TIMEOUT_MS = 120
CHARGING = {0: "no-charge", 1: "charging", 2: "full"}

_lock = threading.Lock()
# 缓存寿命用单调时钟计算：系统时间被往回调整时，缓存不会被当成永远新鲜
_cache = {"mono": float("-inf"), "at": 0.0, "payload": None}
_last_sample = {"at": 0}  # 最近一次真正读到数据的时刻（墙钟，用于展示）


def build_frame(command: int, data: bytes = b"", seq: int = 0) -> bytes:
    body = [0x01, 0x03, len(data), command & 0xFF, (command >> 8) & 0xFF, 0x00, seq & 0xFF]
    body += list(data)
    xor = 0
    for b in body[1:]:
        xor ^= b
    frame = bytes([REPORT_ID] + body + [xor & 0xFF])
    return frame + bytes(REPORT_SIZE - len(frame))


def parse_reply(buf) -> dict | None:
    """按 报告ID / 版本 / 命令 / 长度 / 电量范围 判定，不校验校验和。

    实测回包的校验和是「版本..数据」的异或（含 version），与驱动侧
    「flags..数据」的算法差一个 version 字节；两种口径都出现过，
    为避免版本差异导致误拒，这里只做结构校验。
    """
    b = bytes(buf)
    if len(b) < 10 or b[0] != REPORT_ID or b[1] != 0x01:
        return None
    length = b[3]
    command = b[4] | (b[5] << 8)
    if command != CMD_BATTERY or length < 2 or 8 + length > len(b):
        return None
    level = b[9]
    if level > 100:
        return None
    state = b[8]
    return {"battery": level, "chargeState": CHARGING.get(state, "unknown"),
            "charging": state == 1}


def is_target(entry: dict) -> bool:
    """只有这台接收器的这个集合会被打开。其余设备一律跳过，不发任何报文。"""
    return (
        entry.get("vendor_id") == TARGET_VID
        and entry.get("product_id") == TARGET_PID
        and entry.get("usage_page") == TARGET_USAGE_PAGE
        and entry.get("usage") == TARGET_USAGE
        and entry.get("interface_number") == TARGET_INTERFACE
    )


def target_collections():
    # 枚举时就带上 VID/PID，缩小到本机型；再用 is_target 复核接口与厂商集合。
    return [d for d in hid.enumerate(TARGET_VID, TARGET_PID) if is_target(d)]


def describe_targets():
    """只做枚举，不打开设备、不发报文，供 /diag 使用。"""
    return [{
        "path": d.get("path", b"").decode(errors="replace") if isinstance(d.get("path"), bytes) else d.get("path"),
        "vid": f"{d['vendor_id']:04x}",
        "pid": f"{d['product_id']:04x}",
        "usage_page": f"{d['usage_page']:04x}",
        "usage": f"{d['usage']:02x}",
        "interface": d.get("interface_number"),
    } for d in target_collections()]


def read_device(entry: dict) -> dict:
    if not is_target(entry):
        return {"online": False, "code": "skipped", "reason": "非目标设备，已跳过"}
    dev = hid.device()
    try:
        dev.open_path(entry["path"])
    except (OSError, IOError) as exc:
        return {"online": False, "code": "open-failed", "reason": f"打开失败：{exc}"}
    try:
        dev.set_nonblocking(1)
        frame = build_frame(CMD_BATTERY)
        for _ in range(ATTEMPTS):
            try:
                sent = dev.write(frame)
            except (OSError, ValueError) as exc:
                return {"online": False, "code": "write-failed", "reason": f"发送失败：{exc}"}
            if sent != REPORT_SIZE:
                return {"online": False, "code": "write-failed", "reason": f"报文被截断：{sent}/{REPORT_SIZE}"}
            deadline = time.time() + 0.3
            while time.time() < deadline:
                try:
                    resp = dev.read(REPORT_SIZE, timeout_ms=READ_TIMEOUT_MS)
                except (OSError, ValueError):
                    break
                got = parse_reply(resp) if resp else None
                if got:
                    return {"online": True, **got}
        return {"online": False, "code": "no-answer", "reason": "设备没有回应（键盘可能休眠）"}
    finally:
        try:
            dev.close()
        except Exception:
            pass


def collect() -> dict:
    devices, errors = [], []
    targets = target_collections()
    if not targets:
        errors.append({"id": f"{TARGET_VID:04x}:{TARGET_PID:04x}", "name": "迈从 G98 V3 接收器",
                       "code": "not-connected", "reason": "没有枚举到接收器"})
    for entry in targets:
        name = (entry.get("product_string") or "").strip() or "迈从 G98 V3 2.4G"
        reading = read_device(entry)
        if reading.get("online"):
            devices.append({
                "id": f"{TARGET_VID:04x}:{TARGET_PID:04x}",
                "name": name,
                "kind": "keyboard",
                "link": "2.4G",
                **reading,
            })
        else:
            errors.append({"id": f"{TARGET_VID:04x}:{TARGET_PID:04x}", "name": name,
                           "code": reading.get("code"), "reason": reading.get("reason")})
    now = int(time.time())
    if devices:
        _last_sample["at"] = now
    return {
        "ok": bool(devices),
        "updated": now,                          # 本次采集时刻
        "sampled": _last_sample["at"] or None,   # 最近一次真正读到数据的时刻，供插件判断新旧
        "devices": devices,
        "offline": errors,
        "bridge": "mchose-g98v3-battery 1.0.0",
    }


def peek_cache() -> dict | None:
    """只读缓存，绝不触发采集；缓存为空时返回 None。供 /diag 使用。"""
    with _lock:
        return _cache["payload"]


def cached_collect() -> dict:
    """所有结果都缓存（失败也缓存），失败时的重试间隔由 CACHE_SECONDS 决定。

    不缓存失败会导致键盘休眠时每个请求都去打 3 次报文，既吵设备也占线程。
    寿命按 time.monotonic() 计算：墙钟被往回拨时，缓存不会因为"差值是负数"而永不过期。
    """
    with _lock:
        if _cache["payload"] is not None and time.monotonic() - _cache["mono"] < CACHE_SECONDS:
            return _cache["payload"]
        payload = collect()
        _cache["mono"], _cache["at"], _cache["payload"] = time.monotonic(), time.time(), payload
        return payload


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):  # 保持安静
        pass

    def _send(self, code: int, body: bytes, ctype: str):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        try:
            if path in ("/", "/status"):
                body = json.dumps(cached_collect(), ensure_ascii=False).encode("utf-8")
                self._send(200, body, "application/json; charset=utf-8")
            elif path == "/diag":
                # 只回放缓存 + 枚举结果：不打开设备、不发报文，也不触发采集
                payload = {
                    "target": {
                        "vid": f"{TARGET_VID:04x}", "pid": f"{TARGET_PID:04x}",
                        "usage_page": f"{TARGET_USAGE_PAGE:04x}", "usage": f"{TARGET_USAGE:02x}",
                        "interface": TARGET_INTERFACE,
                    },
                    "matched": describe_targets(),
                    "status": peek_cache(),          # 无缓存时为 null，绝不现场查询
                    "cachedAt": int(_cache["at"]) or None,
                    "log": LOG_PATH,
                }
                self._send(200, json.dumps(payload, ensure_ascii=False, indent=1).encode("utf-8"),
                           "application/json; charset=utf-8")
            else:
                self._send(404, b'{"error":"not found"}', "application/json; charset=utf-8")
        except Exception:
            log("request failed:\n" + traceback.format_exc())
            try:
                self._send(500, b'{"ok":false,"error":"bridge error"}', "application/json; charset=utf-8")
            except Exception:
                pass


def log(msg: str):
    """pythonw 没有控制台，异常只能落到文件里。超过 256 KiB 就轮换一次。"""
    try:
        if os.path.exists(LOG_PATH) and os.path.getsize(LOG_PATH) > 256 * 1024:
            os.replace(LOG_PATH, LOG_PATH + ".1")
        with open(LOG_PATH, "a", encoding="utf-8") as fh:
            fh.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")
    except Exception:
        pass


def main():
    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as exc:
        log(f"start failed on {HOST}:{PORT}: {exc}")
        raise
    log(f"listening on http://{HOST}:{PORT}/status")
    try:
        server.serve_forever()
    except Exception:
        log("crashed:\n" + traceback.format_exc())
        raise


if __name__ == "__main__":
    main()
```
