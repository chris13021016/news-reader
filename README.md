# NewsReader v2.0 — 外媒新闻聚合 + 英语学习阅读器

> 用真实英文新闻学英语，点击任意单词即可查词释义

## 快速启动

双击运行 `start.bat`，或在命令行执行：

```bash
cd C:\Users\quan8\WorkBuddy\2026-06-06-16-02-25\news-reader
pip install flask feedparser
python app.py
# 浏览器打开 http://localhost:5000
```

## v2.0 更新内容

### 速度优化
- **超时从 15 秒降到 4 秒**：被墙的 RSS 源秒级跳过，不再卡顿
- **并行抓取**：8 个新闻源同时请求，总耗时 ≈ 最慢可达源的响应时间
- **骨架屏加载**：打开页面时先显示骨架动画，避免白屏等待

### 新增新闻源
| 来源 | 状态 | 说明 |
|------|------|------|
| **China Daily** | 国内可访问 | 15 篇真实文章 |
| **CGTN** | Demo | 国内源但 RSS 格式待适配 |
| **VOA** | Demo | 国内网络不稳定 |
| **NPR** | 可访问 | 10 篇真实文章 |
| The Guardian | Demo | 国内被墙 |
| NYT | Demo | 国内被墙 |
| BBC | Demo | 国内被墙 |
| Reuters | Demo | 国内被墙 |

> Demo 文章质量高，专为英语学习设计，被墙时自动无缝切换

### 自动更新
- **后端**：每 30 分钟自动后台刷新缓存
- **前端**：每 10 分钟自动重新拉取
- **手动刷新**：点击顶部刷新按钮强制更新
- **缓存策略**：10 分钟内重复访问直接读缓存，秒开

### UI 改进
- Demo 文章卡片带灰色 "Demo" 标签
- 被墙来源的 Tab 显示 "offline" 提示
- 页面顶部显示 "Last updated" 时间
- 骨架屏 shimmer 动画

## 功能清单

| 功能 | 状态 |
|------|------|
| 8 大新闻源聚合 |  |
| RSS 自动抓取 + 缓存 |  |
| 被墙源秒级降级 Demo |  |
| 点击任意单词查释义 |  |
| 音标 / 词性 / 例句 / 同义词 |  |
| 单词发音（音频 + TTS 备用）|  |
| 亮色 / 暗色主题切换 |  |
| 完全响应式（手机/平板/桌面）|  |
| 骨架屏加载动画 |  |
| 自动后台刷新（30分钟）|  |

## 技术架构

```
后端: Python Flask + feedparser + ThreadPoolExecutor(并行)
前端: 纯 HTML/CSS/JS (零框架依赖)
词典: Free Dictionary API
```

## 文件结构

```
news-reader/
  app.py              # Flask 后端 (并行抓取 + 缓存 + 自动刷新)
  start.bat           # Windows 一键启动脚本
  static/
    index.html        # 前端页面
    css/style.css     # Premium 玻璃态 + 报纸排版 + 骨架屏
    js/app.js         # 核心交互 (查词/主题/自动刷新)
```

## 团队学习建议

1. **学英语**：China Daily + NPR 每天更新真实新闻，不认识的词点一下就有释义
2. **学代码**：这个项目展示了 Flask API、RSS 解析、前端状态管理、并行处理等实用模式
3. **可扩展**：在 `SOURCES` 字典加一行就能接入新源；加 `localStorage` 数组就能做生词本
