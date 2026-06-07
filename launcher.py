"""
NewsReader Launcher v2 — 系统托盘图标版
双击桌面快捷方式 → 托盘图标出现在右下角 → 浏览器自动打开
右键托盘图标 → "退出" 一键关闭
"""

import os
import sys
import time
import subprocess
import threading
import webbrowser
import urllib.request
import urllib.error
from io import BytesIO

# ── 路径设置 ──────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VENV_DIR = os.path.join(BASE_DIR, "venv")
VENV_PYTHON = os.path.join(VENV_DIR, "Scripts", "python.exe")
VENV_PIP = os.path.join(VENV_DIR, "Scripts", "pip.exe")

# 全局: Flask 进程引用
flask_process = None

# ── 辅助函数 ──────────────────────────────────────────────────
def ensure_venv():
    if os.path.exists(VENV_PYTHON):
        print("✅ 虚拟环境已存在", flush=True)
        return True
    print("📦 首次运行：创建虚拟环境...", flush=True)
    result = subprocess.run(
        [sys.executable, "-m", "venv", VENV_DIR],
        capture_output=True, text=True
    )
    if result.returncode != 0:
        print(f"❌ 创建失败：{result.stderr}", flush=True)
        return False
    print("✅ 虚拟环境创建成功", flush=True)
    return True

def ensure_deps():
    req_path = os.path.join(BASE_DIR, "requirements.txt")
    if not os.path.exists(req_path):
        return True
    print("📦 检查依赖...", flush=True)
    subprocess.run(
        [VENV_PIP, "install", "-r", req_path,
         "-i", "https://pypi.tuna.tsinghua.edu.cn/simple"],
        capture_output=True, timeout=180
    )
    print("✅ 依赖就绪", flush=True)
    return True

def start_flask():
    global flask_process
    app_py = os.path.join(BASE_DIR, "app.py")
    print("🚀 启动后端...", flush=True)
    flask_process = subprocess.Popen(
        [VENV_PYTHON, app_py],
        cwd=BASE_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return flask_process

def wait_for_server(timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            req = urllib.request.Request(
                "http://127.0.0.1:5000/api/sources",
                headers={"User-Agent": "NewsReader-Launcher"}
            )
            with urllib.request.urlopen(req, timeout=2) as resp:
                if resp.status == 200:
                    print("✅ 服务就绪", flush=True)
                    return True
        except Exception:
            time.sleep(0.5)
    print("⚠️  服务启动超时", flush=True)
    return False

def open_browser():
    url = "http://localhost:5000"
    try:
        webbrowser.open(url)
        print("🌐 浏览器已打开", flush=True)
    except Exception:
        pass

def stop_flask():
    """优雅关闭 Flask"""
    global flask_process
    if flask_process and flask_process.poll() is None:
        print("🛑 正在关闭后端服务...", flush=True)
        flask_process.terminate()
        try:
            flask_process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            flask_process.kill()
        print("✅ 后端已停止", flush=True)

# ── 托盘图标 ─────────────────────────────────────────────────
def create_icon_image():
    """用 Pillow 生成一个简单的新闻图标 (64x64)"""
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # 背景圆
    draw.ellipse([4, 4, 60, 60], fill="#2563EB")
    # 折线（代表报纸/新闻）
    draw.rectangle([16, 20, 48, 48], fill="white")
    draw.rectangle([20, 26, 44, 32], fill="#2563EB")
    draw.rectangle([20, 36, 44, 38], fill="#CBD5E1")
    draw.rectangle([20, 42, 38, 44], fill="#CBD5E1")
    return img


def run_tray():
    """启动系统托盘图标"""
    import pystray

    def on_open(icon, item):
        open_browser()

    def on_quit(icon, item):
        stop_flask()
        icon.stop()

    icon_image = create_icon_image()
    icon = pystray.Icon(
        "NewsReader",
        icon_image,
        "NewsReader — 外媒新闻阅读器",
        menu=pystray.Menu(
            pystray.MenuItem("📰 打开 NewsReader", on_open, default=True),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("❌ 退出", on_quit),
        ),
    )

    print("✅ 托盘图标已就绪（右下角 → 右键退出）", flush=True)
    icon.run()


# ── 主入口 ────────────────────────────────────────────────────
def main():
    os.chdir(BASE_DIR)
    print("=" * 45, flush=True)
    print("  NewsReader — 外媒新闻阅读器", flush=True)
    print("=" * 45, flush=True)

    if not ensure_venv():
        input("按 Enter 退出...")
        sys.exit(1)

    ensure_deps()
    start_flask()
    wait_for_server()
    open_browser()

    # 启动托盘图标（会阻塞主线程直到用户右键→退出）
    run_tray()

    # 托盘退出后清理
    stop_flask()
    print("👋 再见！", flush=True)


if __name__ == "__main__":
    main()
