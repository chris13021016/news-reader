@echo off
chcp 65001 >nul
echo ========================================
echo   NewsReader v2.0 - 新闻阅读器
echo ========================================
echo.

REM 查找 Python
set PYTHON_CMD=python
where python >nul 2>&1
if %ERRORLEVEL% neq 0 (
    where py >nul 2>&1
    if %ERRORLEVEL% equ 0 (
        set PYTHON_CMD=py
    ) else (
        echo [错误] 找不到 Python，请确保已安装 Python 3.8+
        pause
        exit /b 1
    )
)

REM 检查依赖
echo [1/3] 检查依赖...
%PYTHON_CMD% -c "import flask, feedparser" >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [1/3] 正在安装 flask 和 feedparser...
    %PYTHON_CMD% -m pip install flask feedparser -i https://pypi.tuna.tsinghua.edu.cn/simple
    if %ERRORLEVEL% neq 0 (
        echo [错误] 依赖安装失败
        pause
        exit /b 1
    )
) else (
    echo [1/3] 依赖已就绪
)

REM 启动
echo [2/3] 启动 NewsReader...
echo [3/3] 浏览器打开 http://localhost:5000
echo.
echo 按 Ctrl+C 停止服务
echo ========================================
%PYTHON_CMD% app.py
