@echo off
chcp 65001 >nul
title NewsReader — 外媒新闻阅读器

echo.
echo   ╔══════════════════════════════════════════════╗
echo   ║     📰  NewsReader — 外媒新闻阅读器        ║
echo   ║         Friend Edition 朋友版               ║
echo   ╚══════════════════════════════════════════════╝
echo.

:: 1. 检查 Python 是否安装
where python >nul 2>&1
if %errorlevel% neq 0 (
    where python3 >nul 2>&1
    if %errorlevel% neq 0 (
        where py >nul 2>&1
        if %errorlevel% neq 0 (
            echo   ❌ 未检测到 Python！
            echo.
            echo   👉 请先安装 Python：
            echo      1. 打开 https://www.python.org/downloads/
            echo      2. 下载 Python 3.10+ 版本
            echo      3. 安装时务必勾选 ✅ "Add Python to PATH"
            echo      4. 安装完成后重新运行本脚本
            echo.
            pause
            exit /b 1
        )
        set PYTHON_CMD=py
    ) else (
        set PYTHON_CMD=python3
    )
) else (
    set PYTHON_CMD=python
)

echo   ✅ 检测到 Python
echo.

:: 2. 检查/创建虚拟环境
set "VENV_DIR=%~dp0venv"
set "VENV_PYTHON=%VENV_DIR%\Scripts\python.exe"

if exist "%VENV_PYTHON%" (
    echo   ✅ 虚拟环境已存在，跳过创建
) else (
    echo   📦 首次运行：正在创建虚拟环境...
    %PYTHON_CMD% -m venv "%VENV_DIR%"
    if %errorlevel% neq 0 (
        echo   ❌ 虚拟环境创建失败，请确认 Python 安装正确
        pause
        exit /b 1
    )
    echo   ✅ 虚拟环境创建成功
)

echo.

:: 3. 安装依赖
echo   📦 正在安装依赖（首次约需 1 分钟）...
"%VENV_PYTHON%" -m pip install -r "%~dp0requirements.txt" -i https://pypi.tuna.tsinghua.edu.cn/simple --quiet
if %errorlevel% neq 0 (
    echo   ⚠️ 清华镜像失败，尝试默认源...
    "%VENV_PYTHON%" -m pip install -r "%~dp0requirements.txt" --quiet
)
echo   ✅ 依赖安装完成

echo.

:: 4. 启动 NewsReader
echo   🚀 正在启动...
start "" /MIN "%VENV_PYTHON%" "%~dp0launcher.py"

echo   ✅ 启动成功！
echo.
echo   ┌─────────────────────────────────────────────┐
echo   │  🌐 浏览器将自动打开 http://localhost:5000  │
echo   │  🟦 右下角托盘图标右键可退出程序              │
echo   │  📖 点击新闻中的单词可查词典                  │
echo   │  📚 查过的单词可保存到生词本                  │
echo   └─────────────────────────────────────────────┘
echo.
echo   如果浏览器没有自动打开，请手动访问：
echo   👉 http://localhost:5000
echo.

timeout /t 3 >nul
