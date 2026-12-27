"""Evaluate cached plugin canvases with the unmodified Daozai 0.6.80 Rust logic.
Run: python fixtures/cached_host.py /path/to/xiaotang-daozai-v0.6.80
Requires Node, Python and Rust/Cargo; no Windows, collector or network hosts.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HOST_COMMIT = "23a75ea2c3bc1d31ac35d489561c9ff2a44fce86"
HERE = Path(__file__).resolve().parent
T = 1800000000
host = Path(sys.argv[1]).resolve(strict=True)
assert subprocess.check_output(["git", "-C", str(host), "rev-parse", "HEAD"], text=True).strip() == HOST_COMMIT
assert not subprocess.check_output(["git", "-C", str(host), "status", "--porcelain", "--untracked-files=no"], text=True).strip()
METRICS = ("cpu", "gpu", "cpu_temp", "temp", "ram", "vram")


def mock(rows, opts, lag=0, view=None):
    settings = {"place_" + k: "off" for k in METRICS}
    settings.update(opts)
    return dict(now=(T+lag)*1000, settings=settings, storage={"page": 0},
                view=view, sources={"default": {"status": "ready", "text": json.dumps(
                    dict(schema=1, updated_at=T, hosts=rows))}})


def row(name, age, **sample):
    return dict(name=name, local=False, detail=False, failed=False, age=age, sample=sample)


def point(t, page=(), not_page=(), pin=(), not_pin=(), fresh=True, empty_pin=False):
    return dict(time=T+t, fresh=fresh, page=list(page), not_page=list(not_page),
                pin=list(pin), not_pin=list(not_pin), empty_pin=empty_pin)


def run_case(folder, name, rows, opts, points, lag=0, view=None):
    f = folder / "input.json"
    f.write_text(json.dumps(mock(rows, opts, lag, view)), encoding="utf8")
    out = subprocess.check_output(["node", str(HERE/"js_runtime.cjs"), "--plugin-test",
                                   str(HERE.parent/"plugin.json"), "--input", str(f)], text=True)
    return dict(name=name, output=json.loads(out), points=points)


with tempfile.TemporaryDirectory(prefix="daozai-680-") as directory:
    d = Path(directory)
    cases = []
    a = row("A", 110, cpu_load=31)
    b = row("B", 0, gpu_load=71)
    opts = dict(place_cpu="page", place_gpu="both")
    for lag in (0, 60):
        pts = []
        if lag == 0:
            pts.append(point(9, ("2 / 2 在线", "31%", "71%"), ("已过期",), ("B", "G71")))
        pts.extend(point(t, ("1 / 2 在线", "已过期", "71%"), ("31%", "2 / 2 在线"),
                         ("B", "G71")) for t in (10, 60) if t >= lag)
        pts.append(point(90, fresh=False, empty_pin=True))
        cases.append(run_case(d, "review-cached" if lag == 0 else "review-refreshed-at-60",
                              [a,b], opts, pts, lag))
    # Both hosts are selected for pinned display: the old slot disappears, not the new slot.
    a_gpu = row("A", 110, gpu_load=31)
    for style in ("classic", "rings"):
        opts = dict(place_gpu="both", bar_style=style)
        old, new = ("G31", "G71") if style == "classic" else ("31", "71")
        cases.append(run_case(d, "selected-" + style, [a_gpu,b], opts, [
            point(9, ("2 / 2 在线", "31%", "71%"), pin=("A",old,"B",new)),
            point(10, ("1 / 2 在线", "已过期","71%"), ("31%",), ("B",new), ("A",old)),
            point(60, ("1 / 2 在线", "71%"), ("31%",), ("B",new), ("A",old)),
            point(90, fresh=False, empty_pin=True)]))
    # Only selected host expires, no ghost reading remains before the next refresh.
    cases.append(run_case(d, "all-pinned-expired", [a_gpu], dict(place_gpu="both"), [
        point(9, ("1 / 1 在线", "31%"), pin=("A","G31")),
        point(10, ("0 / 1 在线", "已过期"), ("31%",), empty_pin=True),
        point(90, fresh=False, empty_pin=True)]))
    # A cached multi-card detail view must also hide expired device data.
    a_multi = row("A",110,gpu_load=31,gpus=[dict(index=0,gpu_load=30),dict(index=1,gpu_load=31)])
    cases.append(run_case(d, "device-view", [a_multi,b], dict(place_gpu="both"), [
        point(9, ("GPU 0","占用 30%","GPU 1","占用 31%"), pin=("G31","G71")),
        point(10, ("已过期 · 返回首页查看其他主机",), ("占用 31%","GPU 1"), ("G71",), ("G31",)),
        point(90, fresh=False, empty_pin=True)], view=dict(page=0,unit=0,part=0)))
    # Stress distinct/simultaneous deadlines across all pages, not only the visible rows.
    many = [row("H"+str(i),119-i//2,gpu_load=i) for i in range(20)]
    cases.append(run_case(d, "twenty-hosts", many, dict(place_gpu="both"), [
        point(0, ("20 / 20 在线",), pin=("G0","G1","G2")),
        point(1, ("18 / 20 在线",), pin=("G2",), not_pin=("G0","G1")),
        point(10, ("0 / 20 在线",), empty_pin=True),
        point(90, fresh=False, empty_pin=True)]))
    # Verify the host parser also accepts a time-aware device picker.
    cases.append(run_case(d, "picker", many, dict(place_gpu="both"), [
        point(9, ("选择设备",)), point(10, ("选择设备",), empty_pin=True)],
        view=dict(page=0,pages=True)))
    (d/"cases.json").write_text(json.dumps(cases, ensure_ascii=False), encoding="utf8")
    src = d/"src"
    src.mkdir()
    for name in ("plugin_canvas.rs","plugin_status.rs","plugin_status_realtime.rs"):
        shutil.copy2(host/"src"/name, src/name)
    shutil.copytree(host/"src/plugin_canvas", src/"plugin_canvas")
    shutil.copy2(HERE/"cached_host.rs", src/"main.rs")
    (d/"Cargo.toml").write_text("""[package]
name = "daozai-cached-host-fixture"
version = "0.1.0"
edition = "2021"
[dependencies]
serde = { version = "=1.0.229", features = ["derive"] }
serde_json = "=1.0.154"
chrono = "=0.4.45"
chrono-tz = { version = "=0.10.4", features = ["serde"] }
svgtypes = "=0.13.0"
""")
    shutil.copy2(host/"Cargo.lock", d/"Cargo.lock")
    subprocess.run(["cargo","run","--quiet","--manifest-path",str(d/"Cargo.toml"),"--",str(d/"cases.json")], check=True)
