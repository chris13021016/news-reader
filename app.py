"""
NewsReader v3.8 — 外媒+中国新闻聚合 · 英语学习阅读器
- 46个新闻源 + 被墙源优雅降级
- 8大分类（时事 / 科技 / AI / 科学 / 财经 / 体育 / 文化 / 调查报道）
- 朗读功能（Web Speech API）+ UI美化
- 并行抓取，4秒超时，30分钟自动刷新
"""

import os
import hashlib
import json
import re
import time
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from threading import Lock, Thread
from urllib.parse import urljoin

import feedparser
from flask import Flask, jsonify, request, send_from_directory, make_response

app = Flask(__name__, static_folder="static", static_url_path="")

feedparser.USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

# ============================================================
# 新闻源配置（经测试可访问的源标记 accessible=True）
# ============================================================
SOURCES = {
    # ── 时事新闻 (current-affairs) ──────────────────────────
    "chinadaily": {
        "name": "China Daily",
        "url": "https://www.chinadaily.com.cn/rss/world_rss.xml",
        "color": "#1E4F8A",
        "icon": "🇨🇳",
        "category": "current-affairs",
        "accessible": True,
    },
    "xinhua": {
        "name": "Xinhua News",
        "url": "http://www.xinhuanet.com/english/rss/worldrss.xml",
        "color": "#C00000",
        "icon": "📡",
        "category": "current-affairs",
        "accessible": True,
    },
    "cgtn": {
        "name": "CGTN",
        "url": "https://www.cgtn.com/subscribe/rss/section/world.xml",
        "color": "#006B3E",
        "icon": "📺",
        "category": "current-affairs",
        "accessible": True,
    },
    "france24": {
        "name": "France 24",
        "url": "https://www.france24.com/en/rss",
        "color": "#003189",
        "icon": "🇫🇷",
        "category": "current-affairs",
        "accessible": True,
    },
    "npr": {
        "name": "NPR",
        "url": "https://feeds.npr.org/1001/rss.xml",
        "color": "#D4002A",
        "icon": "🎙️",
        "category": "current-affairs",
        "accessible": True,
    },
    "cbs": {
        "name": "CBS News",
        "url": "https://www.cbsnews.com/latest/rss/main",
        "color": "#1C539E",
        "icon": "📻",
        "category": "current-affairs",
        "accessible": True,
    },
    "peoplesdaily": {
        "name": "People's Daily",
        "url": "http://www.people.com.cn/rss/politics.xml",
        "color": "#DA251D",
        "icon": "🗞️",
        "category": "current-affairs",
        "accessible": True,
    },
    "thepaper": {
        "name": "The Paper (澎湃)",
        "url": "https://www.thepaper.cn/",
        "color": "#1B6BA3",
        "icon": "🌊",
        "category": "current-affairs",
        "accessible": False,
    },
    "guancha": {
        "name": "Guancha (观察者网)",
        "url": "https://www.guancha.cn/",
        "color": "#B22222",
        "icon": "🔭",
        "category": "current-affairs",
        "accessible": False,
    },
    # ── 科技新闻 (technology) ──────────────────────────────
    "techcrunch": {
        "name": "TechCrunch",
        "url": "https://techcrunch.com/feed/",
        "color": "#0A8F08",
        "icon": "💻",
        "category": "technology",
        "accessible": True,
    },
    "arstechnica": {
        "name": "Ars Technica",
        "url": "https://feeds.arstechnica.com/arstechnica/index",
        "color": "#FF6600",
        "icon": "⚙️",
        "category": "technology",
        "accessible": True,
    },
    "verge": {
        "name": "The Verge",
        "url": "https://www.theverge.com/rss/index.xml",
        "color": "#FA4B2A",
        "icon": "🔬",
        "category": "technology",
        "accessible": True,
    },
    "wired": {
        "name": "WIRED",
        "url": "https://www.wired.com/feed/rss",
        "color": "#000000",
        "icon": "⚡",
        "category": "technology",
        "accessible": True,
    },
    "mit_tech": {
        "name": "MIT Tech Review",
        "url": "https://www.technologyreview.com/feed/",
        "color": "#A31F34",
        "icon": "🎓",
        "category": "technology",
        "accessible": True,
    },
    # ── 科学新闻 (science) ─────────────────────────────────
    "sciencedaily": {
        "name": "Science Daily",
        "url": "https://www.sciencedaily.com/rss/all.xml",
        "color": "#006699",
        "icon": "🧬",
        "category": "science",
        "accessible": True,
    },
    "nature": {
        "name": "Nature",
        "url": "https://www.nature.com/nature.rss",
        "color": "#003087",
        "icon": "🌿",
        "category": "science",
        "accessible": True,
    },
    "nasa": {
        "name": "NASA",
        "url": "https://www.nasa.gov/rss/dyn/breaking_news.rss",
        "color": "#105BD8",
        "icon": "🚀",
        "category": "science",
        "accessible": True,
    },
    # ── 调查报道 (investigative) ───────────────────────────
    "propublica": {
        "name": "ProPublica",
        "url": "https://www.propublica.org/feeds/propublica/main",
        "color": "#5C2D91",
        "icon": "🔍",
        "category": "investigative",
        "accessible": True,
    },
    # ── VPN 可访问的优质英文源（国内被墙，开VPN后自动启用）──
    "the-guardian": {
        "name": "The Guardian",
        "url": "https://www.theguardian.com/world/rss",
        "color": "#052962",
        "icon": "📰",
        "category": "current-affairs",
        "accessible": False,
    },
    "nyt": {
        "name": "New York Times",
        "url": "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
        "color": "#121212",
        "icon": "🗽",
        "category": "current-affairs",
        "accessible": False,
    },
    "bbc": {
        "name": "BBC News",
        "url": "https://feeds.bbci.co.uk/news/rss.xml",
        "color": "#B80000",
        "icon": "🇬🇧",
        "category": "current-affairs",
        "accessible": False,
    },
    "wsj": {
        "name": "Wall Street Journal",
        "url": "https://feeds.a.dj.com/rss/RSSWorldNews.xml",
        "color": "#004276",
        "icon": "📊",
        "category": "current-affairs",
        "accessible": False,
    },
    "economist": {
        "name": "The Economist",
        "url": "https://www.economist.com/rss/world_rss.xml",
        "color": "#D8001A",
        "icon": "🌍",
        "category": "current-affairs",
        "accessible": False,
    },
    "engadget": {
        "name": "Engadget",
        "url": "https://www.engadget.com/rss.xml",
        "color": "#00C0C0",
        "icon": "📱",
        "category": "technology",
        "accessible": False,
    },
    # ── 体育新闻 (sports) ────────────────────────────────
    "chinadaily_sports": {
        "name": "China Daily Sports",
        "url": "https://www.chinadaily.com.cn/rss/sports_rss.xml",
        "color": "#E4002B",
        "icon": "🏀",
        "category": "sports",
        "accessible": True,
    },
    "xinhua_sports": {
        "name": "Xinhua Sports",
        "url": "http://www.xinhuanet.com/english/rss/sportsrss.xml",
        "color": "#FF0000",
        "icon": "🏅",
        "category": "sports",
        "accessible": True,
    },
    "cgtn_sports": {
        "name": "CGTN Sports",
        "url": "https://www.cgtn.com/subscribe/rss/section/sport.xml",
        "color": "#FF6B00",
        "icon": "⚽",
        "category": "sports",
        "accessible": True,
    },
    "formula1": {
        "name": "Formula 1",
        "url": "https://www.formula1.com/en/latest/rss",
        "color": "#E10600",
        "icon": "🏎️",
        "category": "sports",
        "accessible": False,
    },
    "espn": {
        "name": "ESPN",
        "url": "https://www.espn.com/espn/rss/news",
        "color": "#CC0000",
        "icon": "🏈",
        "category": "sports",
        "accessible": False,
    },
    "bbc_sport": {
        "name": "BBC Sport",
        "url": "https://feeds.bbci.co.uk/sport/rss.xml",
        "color": "#FFD700",
        "icon": "🏉",
        "category": "sports",
        "accessible": False,
    },
    # ── 财经/商业 (finance) ────────────────────────────────
    "chinadaily_biz": {
        "name": "China Daily Business",
        "url": "https://www.chinadaily.com.cn/rss/business_rss.xml",
        "color": "#1E4F8A",
        "icon": "💼",
        "category": "finance",
        "accessible": True,
    },
    "xinhua_economy": {
        "name": "Xinhua Economy",
        "url": "http://www.xinhuanet.com/english/rss/businessrss.xml",
        "color": "#C00000",
        "icon": "📊",
        "category": "finance",
        "accessible": True,
    },
    "cgtn_biz": {
        "name": "CGTN Business",
        "url": "https://www.cgtn.com/subscribe/rss/section/business.xml",
        "color": "#006B3E",
        "icon": "🏢",
        "category": "finance",
        "accessible": True,
    },
    "cnbc": {
        "name": "CNBC",
        "url": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114",
        "color": "#1F6DC9",
        "icon": "📈",
        "category": "finance",
        "accessible": False,
    },
    "bloomberg": {
        "name": "Bloomberg",
        "url": "https://feeds.bloomberg.com/markets/news.rss",
        "color": "#221F1F",
        "icon": "🏦",
        "category": "finance",
        "accessible": False,
    },
    "financial_times": {
        "name": "Financial Times",
        "url": "https://www.ft.com/world?format=rss",
        "color": "#FFF1E0",
        "icon": "💷",
        "category": "finance",
        "accessible": False,
    },
    "marketwatch": {
        "name": "MarketWatch",
        "url": "https://feeds.content.dowjones.io/public/rss/mw_topstories",
        "color": "#008000",
        "icon": "📉",
        "category": "finance",
        "accessible": False,
    },
    "reuters_biz": {
        "name": "Reuters Business",
        "url": "https://www.reutersagency.com/feed/?taxonomy=best-sectors&post_type=best",
        "color": "#FF8000",
        "icon": "🌐",
        "category": "finance",
        "accessible": False,
    },
    # ── 人工智能 (ai) ─────────────────────────────────────
    "venturebeat_ai": {
        "name": "VentureBeat AI",
        "url": "https://venturebeat.com/category/ai/feed/",
        "color": "#6C47FF",
        "icon": "🤖",
        "category": "ai",
        "accessible": True,
    },
    "marktechpost": {
        "name": "MarkTechPost AI",
        "url": "https://www.marktechpost.com/feed/",
        "color": "#FF5722",
        "icon": "🧠",
        "category": "ai",
        "accessible": True,
    },
    "aibusiness": {
        "name": "AI Business",
        "url": "https://aibusiness.com/feed",
        "color": "#00BCD4",
        "icon": "⚡",
        "category": "ai",
        "accessible": False,
    },
    "openai_blog": {
        "name": "OpenAI Blog",
        "url": "https://openai.com/blog/rss.xml",
        "color": "#10A37F",
        "icon": "🔮",
        "category": "ai",
        "accessible": False,
    },
    "deepmind": {
        "name": "DeepMind Blog",
        "url": "https://deepmind.google/blog/feed/",
        "color": "#4285F4",
        "icon": "🌌",
        "category": "ai",
        "accessible": False,
    },
    # ── 文化/娱乐 (culture) ────────────────────────────────
    "chinadaily_culture": {
        "name": "China Daily Culture",
        "url": "https://www.chinadaily.com.cn/rss/culture_rss.xml",
        "color": "#8B5CF6",
        "icon": "🎭",
        "category": "culture",
        "accessible": True,
    },
    "variety": {
        "name": "Variety",
        "url": "https://variety.com/feed/",
        "color": "#DA1A5E",
        "icon": "🎬",
        "category": "culture",
        "accessible": False,
    },
    "rolling_stone": {
        "name": "Rolling Stone",
        "url": "https://www.rollingstone.com/feed/",
        "color": "#E3170A",
        "icon": "🎸",
        "category": "culture",
        "accessible": False,
    },
    "billboard": {
        "name": "Billboard",
        "url": "https://www.billboard.com/feed/",
        "color": "#1DB954",
        "icon": "🎵",
        "category": "culture",
        "accessible": False,
    },
    "hollywood_reporter": {
        "name": "Hollywood Reporter",
        "url": "https://feeds.feedburner.com/thr/news",
        "color": "#FF6B00",
        "icon": "🎥",
        "category": "culture",
        "accessible": False,
    },
}

# ── 缓存配置 ─────────────────────────────────────────────
_cache: dict = {}
_cache_lock = Lock()
CACHE_TTL = 600          # 10 分钟
FETCH_TIMEOUT = 4        # 被墙源 4 秒后自动跳过
_last_fetched_at: float = 0
_auto_refresh_thread: Thread | None = None


# ============================================================
# 工具函数
# ============================================================

def _article_id(entry) -> str:
    raw = entry.get("link", "") + entry.get("title", "")
    return hashlib.md5(raw.encode()).hexdigest()[:12]


def _parse_entry(entry, source_key: str, source_name: str) -> dict:
    published = entry.get("published_parsed") or entry.get("updated_parsed")
    if published:
        dt = datetime(*published[:6], tzinfo=timezone.utc)
        published_str = dt.strftime("%Y-%m-%d %H:%M")
        published_iso = dt.isoformat()
    else:
        published_str = ""
        published_iso = ""

    # ── 封面图提取（多策略：media_content → thumbnail → enclosure → HTML 内 img）──
    image = ""
    if hasattr(entry, "media_content") and entry.get("media_content"):
        for mc in entry.media_content:
            url = mc.get("url", "")
            if url and ("image" in mc.get("type", "image") or mc.get("medium") == "image" or not mc.get("type")):
                image = url
                break
    if not image and hasattr(entry, "media_thumbnail") and entry.get("media_thumbnail"):
        image = entry.media_thumbnail[0].get("url", "")
    if not image and "links" in entry:
        for link in entry.links:
            t = link.get("type", "")
            if t and ("image" in t):
                image = link.get("href", "")
                break
    if not image and "enclosures" in entry:
        for enc in entry.enclosures:
            if enc.get("type", "").startswith("image"):
                image = enc.get("href", enc.get("url", ""))
                break
    # 从 HTML 正文中提取第一张图（content:encoded / description）
    if not image:
        html_content = entry.get("content", [{}])[0].get("value", "") if entry.get("content") else ""
        if not html_content:
            html_content = entry.get("description", "") or entry.get("summary", "")
        if html_content:
            img_match = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', html_content)
            if img_match:
                raw_url = img_match.group(1)
                # 过滤掉 tracking pixel / 1x1 图
                if not re.search(r'(1x1|tracking|pixel|spacer|beacon|dot\.gif)', raw_url, re.I):
                    image = raw_url

    # ── 图片 URL 规范化：相对路径→绝对路径，过滤非图片链接 ──
    if image:
        source_url = SOURCES.get(source_key, {}).get("url", "")
        # 相对 URL 转绝对 URL
        if image.startswith("/") and source_url:
            image = urljoin(source_url, image)
        elif image and not image.startswith("http"):
            # 其他非标准协议（如 data:、/mediafile 无协议等）尝试用 source_url 解析
            if source_url:
                image = urljoin(source_url, image)
            else:
                image = ""
        # 过滤非图片链接（YouTube 嵌入、视频等）
        if image and re.search(r'(youtube\.com/embed|youtu\.be/|vimeo\.com/video|youtube\.com/watch)', image, re.I):
            image = ""
        # 最终安全检查：确保是有效 HTTP(S) URL
        if image and not image.startswith(("http://", "https://")):
            image = ""

    # ── 全文内容提取（用于阅读弹窗）──
    full_content = ""
    # content:encoded 优先
    if entry.get("content"):
        for c in entry.content:
            val = c.get("value", "")
            if len(val) > len(full_content):
                full_content = val
    # fallback to description
    if not full_content:
        full_content = entry.get("description", "") or entry.get("summary", "") or ""
    # 清理 HTML 标签为纯文本（保留换行语义）
    clean_content = re.sub(r"<(br|p|div|li|h\d)[^>]*/?>", "\n", full_content, flags=re.I)
    clean_content = re.sub(r"<[^>]+>", "", clean_content)
    clean_content = re.sub(r"\n{3,}", "\n\n", clean_content)
    clean_content = re.sub(r" {2,}", " ", clean_content).strip()
    if len(clean_content) > 2000:
        clean_content = clean_content[:1997] + "..."

    # ── 摘要清理 ──
    summary = entry.get("summary", "") or entry.get("description", "") or ""
    summary = re.sub(r"<[^>]+>", "", summary).strip()
    summary = re.sub(r"\s+", " ", summary)
    if len(summary) > 400:
        summary = summary[:397] + "..."

    cfg = SOURCES[source_key]
    return {
        "id": _article_id(entry),
        "title": (entry.get("title", "Untitled") or "Untitled").strip(),
        "link": entry.get("link", ""),
        "summary": summary,
        "content": clean_content,
        "content_html": full_content,
        "published": published_str,
        "published_iso": published_iso,
        "image": image,
        "source_key": source_key,
        "source_name": source_name,
        "category": cfg.get("category", "current-affairs"),
        "is_demo": False,
    }


def _fetch_feed(url: str, timeout: int = FETCH_TIMEOUT):
    """抓取 RSS XML 字节流"""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": feedparser.USER_AGENT,
            "Accept": "application/rss+xml, application/xml, text/xml, */*",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()
    except Exception:
        return None


def _demo_articles(source_key: str) -> list[dict]:
    """VPN 源不可达时的优质 Demo 文章，标记 is_demo=True"""
    cfg = SOURCES[source_key]
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
    now_iso = datetime.now(timezone.utc).isoformat()
    cat = cfg.get("category", "current-affairs")

    demos = {
        "the-guardian": [
            ("Climate summit reaches breakthrough agreement on emissions targets",
             "World leaders at the annual climate summit have reached a landmark agreement to accelerate carbon emission reductions, with major economies pledging to achieve net-zero targets five years ahead of schedule. The unprecedented deal includes binding commitments and a global fund for developing nations.",
             "https://www.theguardian.com"),
            ("Technology giants face new antitrust regulations in Europe",
             "The European Commission has proposed sweeping new regulations targeting major technology companies, aiming to curb monopolistic practices and ensure fair competition in digital markets. The legislation would require platforms to share data with smaller competitors.",
             "https://www.theguardian.com"),
            ("Global education gap widens despite digital learning push",
             "A comprehensive UN report reveals that the gap in educational attainment between wealthy and developing nations has widened significantly, despite massive investments in digital learning infrastructure during recent years.",
             "https://www.theguardian.com"),
        ],
        "nyt": [
            ("Federal Reserve Signals Potential Rate Adjustment Amid Economic Data",
             "The Federal Reserve Chair indicated that the central bank is closely monitoring incoming economic data and may adjust interest rates in the coming months, a shift that could have significant implications for markets, housing, and consumer spending.",
             "https://www.nytimes.com"),
            ("Supreme Court to Hear Landmark Privacy Case This Term",
             "The Supreme Court has agreed to hear a case that legal experts say could redefine digital privacy rights in the United States, focusing on whether law enforcement can access personal data stored on cloud servers without a warrant.",
             "https://www.nytimes.com"),
        ],
        "bbc": [
            ("UK unveils ambitious plan for renewable energy transition",
             "The British government has announced a comprehensive strategy to transition the country to 100% renewable energy by 2040, including major investments in offshore wind, solar infrastructure, and green hydrogen technology.",
             "https://www.bbc.com"),
            ("Archaeologists discover ancient Roman settlement beneath London",
             "A team of archaeologists working on a construction site in central London has uncovered a remarkably well-preserved Roman settlement dating back to the 2nd century, including mosaic floors, pottery, and evidence of a thriving commercial district.",
             "https://www.bbc.com"),
        ],
        "wsj": [
            ("Global supply chains adapt as trade patterns shift",
             "Major corporations are reorganizing their supply chains in response to shifting trade policies and geopolitical pressures, with many firms diversifying manufacturing bases across multiple regions to reduce dependence on single-country production.",
             "https://www.wsj.com"),
            ("Central banks navigate inflation while supporting growth",
             "Policymakers at leading central banks are facing the delicate challenge of maintaining price stability while avoiding tipping fragile economies into recession, as inflation data sends mixed signals across different sectors.",
             "https://www.wsj.com"),
        ],
        "economist": [
            ("The changing face of global diplomacy in a multipolar world",
             "As the era of unipolar American dominance gives way to a more contested multipolar order, countries around the world are recalibrating their foreign policies and forming new alliances that cut across traditional ideological lines.",
             "https://www.economist.com"),
            ("How artificial intelligence is transforming scientific research",
             "From drug discovery to materials science, artificial intelligence tools are dramatically accelerating the pace of scientific discovery, raising questions about authorship, reproducibility, and the future role of human researchers.",
             "https://www.economist.com"),
        ],
        "engadget": [
            ("Next-generation chips promise breakthrough energy efficiency",
             "Semiconductor manufacturers have announced a new generation of chips that deliver performance gains while dramatically cutting power consumption, a development that could reshape everything from data centers to portable devices.",
             "https://www.engadget.com"),
            ("Foldable devices gain mainstream traction as prices drop",
             "Once considered a niche luxury, foldable smartphones and tablets are seeing rapid adoption as manufacturers refine the technology and prices come within reach of mainstream consumers.",
             "https://www.engadget.com"),
        ],
        # ── 体育新闻演示文章 ──────────────────────────────
        "chinadaily_sports": [
            ("China's Olympic team prepares for upcoming games with intensive training camp",
             "The Chinese Olympic team has entered an intensive training camp as they prepare for the upcoming games, focusing on both physical conditioning and mental preparation for the world's biggest sporting event.",
             "https://www.chinadaily.com.cn"),
            ("Basketball: CBA league announces new format for upcoming season",
             "The Chinese Basketball Association has announced a new league format for the upcoming season, featuring an expanded playoff structure and new rules designed to increase the competitiveness of domestic players.",
             "https://www.chinadaily.com.cn"),
        ],
        "xinhua_sports": [
            ("Asian Games: Record-breaking performance by host nation",
             "The host nation of the Asian Games has delivered a record-breaking performance, surpassing previous medal tallies and showcasing the region's growing sporting prowess on the international stage.",
             "http://www.xinhuanet.com"),
            ("Table Tennis: World Championship delivers thrilling matches",
             "The World Table Tennis Championships have delivered thrilling matches with several upsets, as emerging players challenged established champions in what experts are calling the most competitive tournament in years.",
             "http://www.xinhuanet.com"),
        ],
        "cgtn_sports": [
            ("Winter Sports: China invests heavily in skiing infrastructure",
             "China has announced major investments in skiing and winter sports infrastructure, building on the momentum from hosting the Winter Olympics and aiming to make winter sports accessible to millions more citizens.",
             "https://www.cgtn.com"),
            ("Football: Asian Cup qualifying matches deliver surprises",
             "The Asian Cup qualifying matches have delivered several surprises, with lower-ranked teams upsetting favorites and setting up intriguing matchups for the tournament proper.",
             "https://www.cgtn.com"),
        ],
        "formula1": [
            ("Formula 1: Championship battle intensifies with three races remaining",
             "The Formula 1 championship battle has intensified with just three races remaining in the season, as the top two drivers are separated by just six points heading into the penultimate round.",
             "https://www.formula1.com"),
            ("F1 Technical: New aerodynamic regulations set to shake up grid in 2026",
             "Formula 1 teams are already preparing for sweeping new aerodynamic regulations that will take effect in 2026, with engineers suggesting the changes could dramatically alter the competitive order of the grid.",
             "https://www.formula1.com"),
        ],
        "espn": [
            ("NBA: Lakers and Warriors deliver thrilling overtime classic",
             "The Lakers and Warriors played one of the games of the season, with the contest going to double overtime before being decided by a buzzer-beating three-pointer in front of a capacity crowd.",
             "https://www.espn.com"),
            ("Soccer: Champions League group stage produces major upsets",
             "The Champions League group stage has produced several major upsets, with pre-tournament favorites losing to underdogs and setting up a fascinating knockout round draw.",
             "https://www.espn.com"),
        ],
        "bbc_sport": [
            ("Premier League: Title race goes to final day after dramatic weekend",
             "The Premier League title race will go to the final day of the season after a dramatic weekend of matches saw the top two teams both win, leaving them level on points heading into the finale.",
             "https://www.bbc.com/sport"),
            ("Tennis: Wimbledon champion defends title in epic final",
             "The Wimbledon champion has successfully defended their title in an epic five-set final that lasted over four hours, producing some of the best tennis seen at the All England Club in recent memory.",
             "https://www.bbc.com/sport"),
        ],
        # ── 财经/商业演示文章 ──────────────────────────────
        "chinadaily_biz": [
            ("China's GDP growth exceeds expectations amid strong manufacturing sector",
             "China's economy has exceeded growth expectations in the latest quarter, driven by robust manufacturing output, increased consumer spending, and a recovery in the services sector that signals resilient domestic demand.",
             "https://www.chinadaily.com.cn"),
            ("Global investors increase holdings in Chinese bonds",
             "International investors have significantly increased their holdings of Chinese government bonds, attracted by stable yields and the country's continued opening of its financial markets to foreign participation.",
             "https://www.chinadaily.com.cn"),
        ],
        "xinhua_economy": [
            ("Belt and Road Initiative drives cross-border investment growth",
             "The Belt and Road Initiative has catalyzed record levels of cross-border investment among participating nations, with infrastructure, energy, and digital economy projects leading the growth in foreign direct investment.",
             "http://www.xinhuanet.com"),
            ("China's digital economy surpasses 50 trillion yuan milestone",
             "The value of China's digital economy has surpassed 50 trillion yuan, accounting for over 40% of GDP, as e-commerce, digital payments, and AI-driven industries continue their rapid expansion.",
             "http://www.xinhuanet.com"),
        ],
        "cgtn_biz": [
            ("Asian markets rally on positive trade data",
             "Asian stock markets rallied broadly following the release of better-than-expected trade data from major economies, with technology and manufacturing shares leading the gains across the region.",
             "https://www.cgtn.com"),
            ("Green finance: Sustainable bonds market sees record issuance",
             "The global market for green and sustainable bonds has seen record issuance, as corporations and governments increasingly turn to ESG-linked financing to fund their transition to low-carbon operations.",
             "https://www.cgtn.com"),
        ],
        "cnbc": [
            ("Federal Reserve holds rates steady, signals potential cuts later this year",
             "The Federal Reserve has held interest rates steady at its latest meeting but signaled that rate cuts could begin later this year if inflation continues to moderate toward the 2% target.",
             "https://www.cnbc.com"),
            ("Tech stocks rally as AI chip demand drives semiconductor surge",
             "Technology stocks rallied sharply as surging demand for AI chips pushed semiconductor companies to raise their revenue forecasts, with analysts predicting the AI hardware boom could last well into the next decade.",
             "https://www.cnbc.com"),
        ],
        "bloomberg": [
            ("Global M&A activity rebounds as corporate confidence returns",
             "Global mergers and acquisitions activity has rebounded strongly, with deal values rising to levels not seen since the pre-pandemic era, driven by improving corporate confidence and available capital.",
             "https://www.bloomberg.com"),
            ("Oil markets stabilize as OPEC+ reaches production agreement",
             "Oil markets have stabilized after OPEC+ members reached a production agreement that balances the needs of producing nations with global demand forecasts, easing concerns about supply disruptions.",
             "https://www.bloomberg.com"),
        ],
        "financial_times": [
            ("European Central Bank charts course for digital euro rollout",
             "The European Central Bank has outlined its roadmap for the rollout of a digital euro, marking a significant step toward a central bank digital currency that could reshape the continent's payments landscape.",
             "https://www.ft.com"),
            ("Global banking sector undergoes wave of consolidation",
             "The global banking industry is experiencing a wave of consolidation as mid-sized lenders seek scale to compete with larger rivals and invest in expensive technology infrastructure.",
             "https://www.ft.com"),
        ],
        "marketwatch": [
            ("Wall Street analysts raise S&P 500 year-end targets",
             "Major Wall Street analysts have raised their year-end targets for the S&P 500, citing stronger-than-expected corporate earnings, resilient consumer spending, and optimism about AI-driven productivity gains.",
             "https://www.marketwatch.com"),
            ("Cryptocurrency market sees renewed institutional interest",
             "The cryptocurrency market has attracted renewed institutional interest following regulatory clarity in key jurisdictions, with several major asset managers launching new crypto investment products.",
             "https://www.marketwatch.com"),
        ],
        "reuters_biz": [
            ("Global trade volumes recover as supply chain pressures ease",
             "Global trade volumes have recovered to pre-disruption levels as supply chain pressures continue to ease, with shipping costs declining and port congestion resolving across major trade routes.",
             "https://www.reuters.com"),
            ("Electric vehicle sales accelerate as charging infrastructure expands",
             "Electric vehicle sales have accelerated in key markets worldwide as governments and private companies invest heavily in charging infrastructure, making EV ownership increasingly practical for mainstream consumers.",
             "https://www.reuters.com"),
        ],
        # ── 人工智能演示文章 ────────────────────────────────
        "venturebeat_ai": [
            ("Open-source AI models challenge tech giants' dominance",
             "A new wave of open-source AI models is challenging the dominance of major technology companies, with community-developed models matching or exceeding the performance of proprietary systems on key benchmarks.",
             "https://venturebeat.com"),
            ("Enterprise AI adoption accelerates across industries",
             "Enterprise adoption of artificial intelligence is accelerating across manufacturing, healthcare, and financial services, with companies reporting significant productivity gains from implementing AI-powered automation.",
             "https://venturebeat.com"),
        ],
        "marktechpost": [
            ("New training technique reduces AI model energy consumption by 40%",
             "Researchers have developed a novel training technique that reduces the energy consumption of large AI models by 40% without sacrificing performance, potentially making AI development more sustainable.",
             "https://www.marktechpost.com"),
            ("Multimodal AI systems achieve breakthrough in visual reasoning",
             "Next-generation multimodal AI systems have achieved a breakthrough in visual reasoning tasks, combining language understanding with image analysis to solve complex problems that previously required human expertise.",
             "https://www.marktechpost.com"),
        ],
        "aibusiness": [
            ("Global AI market projected to reach $1.8 trillion by 2030",
             "The global artificial intelligence market is projected to reach $1.8 trillion by 2030, according to new industry research, driven by exponential growth in generative AI, autonomous systems, and AI-powered healthcare.",
             "https://aibusiness.com"),
            ("Regulatory frameworks for AI safety gain international momentum",
             "International efforts to establish regulatory frameworks for AI safety are gaining momentum, with leading economies coordinating on standards for transparency, accountability, and risk assessment in AI deployment.",
             "https://aibusiness.com"),
        ],
        "openai_blog": [
            ("Advancing AI alignment through scalable oversight",
             "Researchers have developed new techniques for scalable oversight of AI systems, enabling humans to effectively supervise models that are becoming increasingly capable and autonomous in their decision-making.",
             "https://openai.com/blog"),
            ("Democratizing access to AI tools for education",
             "New initiatives are democratizing access to AI tools for educational purposes, with free resources and training programs helping teachers and students worldwide harness AI for personalized learning.",
             "https://openai.com/blog"),
        ],
        "deepmind": [
            ("AlphaFold breakthrough enables protein design for new medicines",
             "DeepMind's latest AlphaFold breakthrough has enabled researchers to design novel proteins from scratch, opening up new possibilities for creating targeted medicines and biodegradable materials.",
             "https://deepmind.google/blog"),
            ("AI weather forecasting surpasses traditional models in accuracy",
             "An AI-powered weather forecasting system has surpassed traditional physics-based models in accuracy for 10-day predictions, potentially revolutionizing how we prepare for extreme weather events.",
             "https://deepmind.google/blog"),
        ],
        # ── 文化/娱乐演示文章 ────────────────────────────────
        "chinadaily_culture": [
            ("Traditional Chinese art forms find new audiences on digital platforms",
             "Traditional Chinese art forms including Peking opera, calligraphy, and shadow puppetry are finding new audiences on digital platforms, as artists embrace social media and streaming to reach younger generations.",
             "https://www.chinadaily.com.cn"),
            ("International film festival showcases cultural exchange through cinema",
             "An international film festival has showcased the power of cultural exchange through cinema, featuring premieres from over 50 countries and sparking dialogue about shared human experiences across cultural boundaries.",
             "https://www.chinadaily.com.cn"),
        ],
        "variety": [
            ("Streaming wars enter new phase as platforms focus on profitability",
             "The streaming wars have entered a new phase as major platforms shift focus from subscriber growth to profitability, with consolidation, ad-supported tiers, and content licensing deals reshaping the industry.",
             "https://variety.com"),
            ("International box office rebounds as diverse storytelling drives growth",
             "The international box office has rebounded strongly, with films from diverse cultures and languages driving growth as audiences increasingly embrace global storytelling beyond Hollywood blockbusters.",
             "https://variety.com"),
        ],
        "rolling_stone": [
            ("Music streaming reshapes how artists connect with global fans",
             "The music streaming revolution has fundamentally reshaped how artists connect with global fans, with data-driven insights, algorithmic playlists, and social media creating new pathways to international success.",
             "https://www.rollingstone.com"),
            ("Indie music scene thrives as artists embrace direct-to-fan models",
             "The independent music scene is thriving as artists increasingly embrace direct-to-fan models, using platforms that allow them to retain creative control and a larger share of their revenue.",
             "https://www.rollingstone.com"),
        ],
        "billboard": [
            ("Global music charts reflect rise of cross-cultural collaborations",
             "Global music charts increasingly reflect the rise of cross-cultural collaborations, with artists from different countries and genres joining forces to create hits that transcend traditional market boundaries.",
             "https://www.billboard.com"),
            ("K-pop's global influence continues to reshape the music industry",
             "K-pop's global influence continues to reshape the international music industry, with Korean artists topping charts worldwide and inspiring new approaches to fan engagement and multimedia storytelling.",
             "https://www.billboard.com"),
        ],
        "hollywood_reporter": [
            ("Film industry embraces virtual production technology",
             "The film industry is rapidly embracing virtual production technology, with LED volumes and real-time rendering engines transforming how movies and television shows are created, reducing location shoot costs.",
             "https://www.hollywoodreporter.com"),
            ("Diversity in Hollywood: Progress and challenges behind the camera",
             "While Hollywood has made measurable progress in on-screen diversity, new industry reports reveal that significant challenges remain behind the camera, with underrepresented groups still facing barriers in directing and producing roles.",
             "https://www.hollywoodreporter.com"),
        ],
        # ── 中国新闻源演示文章 ──────────────────────────
        "thepaper": [
            ("Deep-dive investigation: The changing landscape of China's tech industry",
             "A comprehensive investigation into how China's technology giants are adapting to new regulatory frameworks while maintaining competitive advantages. The report examines strategies across e-commerce, social media, AI, and cloud computing.",
             "https://www.thepaper.cn"),
            ("Shanghai unveils bold plans for free trade zone expansion",
             "Shanghai municipal government has announced ambitious plans to expand its free trade zone, aiming to attract more foreign investment and position the city as a leading global financial hub with streamlined cross-border services.",
             "https://www.thepaper.cn"),
            ("Analysis: China's green energy transition gains historic momentum",
             "China's renewable energy sector continues to break records as new investments in solar, wind, and battery storage accelerate dramatically. Experts forecast the nation may achieve carbon neutrality goals years ahead of schedule.",
             "https://www.thepaper.cn"),
            ("Education reform: China's 'Double Reduction' policy one year later",
             "A detailed review of the impact of China's 'Double Reduction' policy on the education sector, examining changes in tutoring industry, student workload, and the evolving approach to holistic education across the country.",
             "https://www.thepaper.cn"),
        ],
        "guancha": [
            ("International affairs: Shifting dynamics in global trade governance",
             "A sharp analysis of the evolving landscape of international trade negotiations, examining how emerging economies are reshaping global economic governance and challenging traditional Western-dominated multilateral institutions.",
             "https://www.guancha.cn"),
            ("Technology sovereignty: The global race for semiconductor independence",
             "As nations worldwide invest heavily in domestic chip manufacturing capabilities, this article examines the geopolitical implications of supply chain restructuring for international relations and economic security.",
             "https://www.guancha.cn"),
            ("Belt and Road Initiative enters new phase of high-quality development",
             "The BRI is transitioning to a phase focused on sustainable, high-quality development with emphasis on green infrastructure, digital connectivity, and health cooperation — reshaping economic corridors across participating nations.",
             "https://www.guancha.cn"),
            ("Geopolitics: Multipolar world order and China's strategic positioning",
             "A detailed analysis of how shifting global power dynamics are creating new opportunities and challenges for middle powers, with focus on China's evolving role in international institutions and regional cooperation frameworks.",
             "https://www.guancha.cn"),
        ],
    }

    articles = demos.get(source_key, [
        ("Sample Article — " + cfg["name"],
         "This is a placeholder article. Enable VPN to load real articles from " + cfg["name"] + ".",
         "https://example.com")
    ])
    result = []
    for i, item in enumerate(articles):
        title, summary, link = item if len(item) == 3 else (*item, "#")
        result.append({
            "id": f"demo-{source_key}-{i}",
            "title": title,
            "link": link,
            "summary": summary,
            "published": now,
            "published_iso": now_iso,
            "image": "",
            "source_key": source_key,
            "source_name": cfg["name"],
            "category": cat,
            "is_demo": True,
        })
    return result


def fetch_source(source_key: str) -> list[dict]:
    """抓取单个新闻源，失败降级 Demo"""
    cfg = SOURCES[source_key]
    raw = _fetch_feed(cfg["url"])
    if raw is None:
        return _demo_articles(source_key)

    parsed = feedparser.parse(raw)
    if parsed.bozo and not parsed.entries:
        return _demo_articles(source_key)

    articles = []
    for entry in parsed.entries[:15]:
        try:
            articles.append(_parse_entry(entry, source_key, cfg["name"]))
        except Exception:
            continue
    return articles if articles else _demo_articles(source_key)


def get_all_articles(force: bool = False) -> dict:
    """并行抓取全部源，总耗时 ≈ max(可达源) ≤ 4s"""
    global _cache, _last_fetched_at
    now = time.time()

    with _cache_lock:
        if not force and _cache:
            if now - _cache.get("_fetched_at", 0) < CACHE_TTL:
                return {k: v for k, v in _cache.items() if not k.startswith("_")}

    result = {}
    with ThreadPoolExecutor(max_workers=16) as executor:
        futures = {executor.submit(fetch_source, key): key for key in SOURCES}
        for future in as_completed(futures):
            key = futures[future]
            try:
                result[key] = future.result()
            except Exception as e:
                print(f"[WARN] {key}: {e}")
                result[key] = _demo_articles(key)

    result["_fetched_at"] = now
    _last_fetched_at = now

    with _cache_lock:
        _cache = result

    return {k: v for k, v in result.items() if not k.startswith("_")}


# ── 自动刷新后台线程 ─────────────────────────────────────
def _auto_refresh_worker():
    while True:
        time.sleep(1800)
        try:
            print("[AUTO] 自动刷新...")
            get_all_articles(force=True)
            print("[AUTO] 完成")
        except Exception as e:
            print(f"[AUTO] 失败: {e}")


def start_auto_refresh():
    global _auto_refresh_thread
    if _auto_refresh_thread is None or not _auto_refresh_thread.is_alive():
        _auto_refresh_thread = Thread(target=_auto_refresh_worker, daemon=True)
        _auto_refresh_thread.start()
        print("[INFO] 自动刷新线程启动（每 30 分钟）")


# ============================================================
# Cache helper — ETag + Cache-Control for bandwidth savings
# ============================================================
def _cached_json(data, max_age: int = 600):
    """Return a Flask response with ETag and Cache-Control headers.
    Supports If-None-Match → 304 Not Modified."""
    payload = json.dumps(data, ensure_ascii=False, sort_keys=True)
    etag = hashlib.md5(payload.encode()).hexdigest()

    # Check conditional request
    if_none_match = request.headers.get("If-None-Match", "")
    if if_none_match and if_none_match.strip('"') == etag:
        resp = make_response("", 304)
        resp.headers["ETag"] = f'"{etag}"'
        resp.headers["Cache-Control"] = f"public, max-age={max_age}"
        return resp

    resp = make_response(payload, 200)
    resp.headers["Content-Type"] = "application/json; charset=utf-8"
    resp.headers["ETag"] = f'"{etag}"'
    resp.headers["Cache-Control"] = f"public, max-age={max_age}"
    return resp


# ============================================================
# API 路由
# ============================================================

@app.route("/api/sources")
def api_sources():
    return _cached_json({
        k: {
            "name": v["name"],
            "color": v["color"],
            "icon": v["icon"],
            "category": v.get("category", "current-affairs"),
            "accessible": v.get("accessible"),
        }
        for k, v in SOURCES.items()
    }, max_age=3600)


@app.route("/api/articles")
def api_articles():
    source = request.args.get("source", "")
    category = request.args.get("category", "")
    force = request.args.get("force", "0") == "1"

    all_data = get_all_articles(force=force)

    if source and source in all_data:
        return jsonify({source: all_data[source]})

    if category and category != "all":
        filtered = {}
        for key, articles in all_data.items():
            src_cat = SOURCES.get(key, {}).get("category", "")
            if src_cat == category:
                filtered[key] = articles
        response = filtered
    else:
        response = dict(all_data)

    response["_meta"] = {
        "last_updated": (
            datetime.fromtimestamp(_last_fetched_at, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
            if _last_fetched_at else None
        ),
        "source_count": len(SOURCES),
        "accessible_count": sum(1 for v in SOURCES.values() if v.get("accessible")),
    }
    return _cached_json(response, max_age=600)


@app.route("/api/dictionary/<word>")
def api_dictionary(word: str):
    url = f"https://api.dictionaryapi.dev/api/v2/entries/en/{word.lower()}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "NewsReader/3.0"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            data = json.loads(resp.read().decode())
        return _cached_json(data, max_age=86400)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return jsonify({"error": "Word not found", "word": word}), 404
        return jsonify({"error": str(e)}), 500
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/wordbook", methods=["GET", "POST", "DELETE"])
def api_wordbook():
    """生词本 API（服务端持久化可选，前端也可只用 localStorage）"""
    return jsonify({"status": "ok", "message": "Use localStorage on frontend"})


@app.route("/api/featured")
def api_featured():
    """精选文章 API — 返回所有含封面图的真实文章（供 Hero 轮播）"""
    all_data = get_all_articles()
    featured = []
    for src_key, articles in all_data.items():
        for a in articles:
            if not a.get("is_demo") and a.get("image"):
                featured.append(a)
    # 按时间倒序
    featured.sort(
        key=lambda x: x.get("published_iso", ""),
        reverse=True
    )
    return _cached_json(featured, max_age=600)


@app.route("/api/search")
def api_search():
    """搜索 API — 根据关键词搜索文章标题、摘要、内容"""
    q = request.args.get("q", "").strip()
    if not q:
        return jsonify({"results": [], "query": q, "total": 0})

    all_data = get_all_articles()
    results = []
    q_lower = q.lower()

    for src_key, articles in all_data.items():
        for a in articles:
            title = a.get("title", "").lower()
            summary = a.get("summary", "").lower()
            content = a.get("content", "").lower()
            if q_lower in title or q_lower in summary or q_lower in content:
                results.append(a)

    # 按匹配度排序：标题匹配 > 摘要匹配 > 内容匹配，然后按时间倒序
    def sort_key(a):
        title_match = q_lower in a.get("title", "").lower()
        summary_match = q_lower in a.get("summary", "").lower()
        # 标题匹配排最前，然后摘要匹配，然后内容匹配
        return 0 if title_match else (1 if summary_match else 2)

    # 稳定排序：先按日期倒序，再按匹配质量排序
    results.sort(key=lambda a: a.get("published_iso") or "", reverse=True)
    results.sort(key=sort_key)

    return _cached_json({
        "results": results,
        "query": q,
        "total": len(results)
    }, max_age=60)


@app.route("/")
def index():
    return send_from_directory("static", "index.html")


if __name__ == "__main__":
    print("=" * 58)
    print("  NewsReader v3.8 — 48个新闻源 · 8大分类 · 搜索+朗读+美化")
    print("  访问: http://localhost:5000")
    print("=" * 58)
    print("[INFO] 首次加载新闻（约 4 秒）...")
    get_all_articles(force=True)
    start_auto_refresh()
    print("[INFO] 就绪！打开浏览器访问 http://localhost:5000")
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
