# NewsReader 使用说明

## 快速启动（推荐方式）

### 方式一：桌面快捷方式（最方便）

1. 打开文件夹：
   ```
   C:\Users\quan8\WorkBuddy\2026-06-06-16-02-25\news-reader
   ```

2. 找到 `NewsReader.vbs`，**右键点击**它

3. 选择 **「创建快捷方式」**（或「发送到」→「桌面快捷方式」）

4. 桌面上会出现 `NewsReader.vbs - 快捷方式`，把它**重命名**为 `NewsReader`

5. 以后**双击桌面上的 `NewsReader`** 就能直接打开！

---

### 方式二：直接双击 `NewsReader.vbs`

每次打开文件夹 `news-reader`，双击 `NewsReader.vbs` 即可。

---

### 方式三：命令行启动（开发者用）

```cmd
cd C:\Users\quan8\WorkBuddy\2026-06-06-16-02-25\news-reader
python launcher.py
```

---

## 启动后会发生什么？

1. 自动检查并安装依赖（首次运行需等待约 1 分钟）
2. 启动后端服务（Flask，占用端口 5000）
3. 自动打开浏览器，进入 `http://localhost:5000`
4. **右下角任务栏出现 NewsReader 托盘图标** 🟦
5. 开始阅读新闻！

---

## 如何关闭服务？

### 🎯 方法一：任务栏托盘图标（推荐！）

启动后右下角会出现一个 **蓝色图标**，**右键点击它** → 选择 **「❌ 退出」** 即可一键关闭！

```
┌─────────────────────┐
│ 📰 打开 NewsReader  │  ← 左键/双击：重新打开浏览器
│ ─────────────────── │
│ ❌ 退出             │  ← 右键：完全关闭程序 ✅
└─────────────────────┘
```

> 💡 托盘图标在右下角系统托盘区，如果找不到就点 `∧` 展开隐藏图标。

### 方法二：双击 `stop.vbs`

在 `news-reader` 文件夹里双击 `stop.vbs`，自动停止服务。

### 方法三：任务管理器

`Ctrl + Shift + Esc` → 找到 `python.exe` → 右键 → 结束任务。

---

## 常见问题

### Q：双击 `NewsReader.vbs` 没反应？

**A**：检查是否有 Python  installed。打开 cmd 输入 `python --version`，如果没显示版本号，先安装 Python：https://www.python.org/downloads/

### Q：浏览器显示「无法访问此网站」？

**A**：服务可能还在启动中，等 10 秒再刷新。或者检查端口 5000 是否被占用。

### Q：如何更换端口（5000 被占用）？

**A**：编辑 `app.py` 最后一行，把 `port=5000` 改成 `port=8080`，然后访问 `http://localhost:8080`。

---

## 目录结构

```
news-reader/
├── NewsReader.vbs   ← 双击这个启动（桌面快捷方式指向它）
├── stop.vbs         ← 双击这个停止服务
├── launcher.py       ← 启动器核心程序
├── app.py            ← 后端服务（Flask）
├── start.bat         ← 旧版启动脚本（备用）
├── requirements.txt   ← Python 依赖列表
└── static/           ← 前端页面
    ├── index.html
    ├── css/style.css
    └── js/app.js
```
