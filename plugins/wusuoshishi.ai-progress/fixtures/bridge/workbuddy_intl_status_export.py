"""WorkBuddy 国际版（WorkBuddyAI）状态导出。

国际版的 transcript 格式与国内版完全一致
（%USERPROFILE%\\.workbuddy-ai\\projects\\<编码路径>\\<session>.jsonl），
5.12 起主进程名是 WorkBuddyAI-app.exe，数据根是 .workbuddy-ai。
解析逻辑直接复用 workbuddy_status_export.py，只换数据根 / 进程名 / 输出文件 / pidfile。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import workbuddy_status_export as base

base.wb_root = os.path.join(base.home, ".workbuddy-ai")
base.projects = os.path.join(base.wb_root, "projects")
base.out_path = os.path.join(base.out_dir, "workbuddy-intl-status.json")
base.PROC_NAMES = ("WorkBuddyAI.exe", "WorkBuddyAI-app.exe")
base._PIDFILE = os.path.join(base.out_dir, "workbuddy_intl_status_export.pid")

if __name__ == "__main__":
    if not base.acquire_pidfile():
        sys.exit(0)
    base.main_loop()
