/**
 * NewsReader v3.6 — app.js
 * Features: Multi-source news · Category filter · Click-to-lookup dictionary
 *           Word Book (localStorage) · Reader modal with tokenized text
 *           Read Aloud (Web Speech API)
 */

"use strict";

// ============================================================
// State
// ============================================================
const State = {
    articles: {},       // { sourceKey: [article, ...] }
    sources: {},        // { sourceKey: { name, color, icon, category, accessible } }
    currentSource: "all",
    currentCategory: "all",
    searchQuery: "",
    searchResults: [],
    isSearching: false,
    wordBook: JSON.parse(localStorage.getItem("newsreader_wordbook") || "{}"),
    dictAudio: null,
    currentDictWord: "",
    currentReaderArticle: null,
    isLoading: false,
    heroIndex: 0,
    heroTimer: null,
    heroArticles: [],
    lookupHistory: JSON.parse(localStorage.getItem("newsreader_lookup_history") || "[]"),
    renderLimit: 20,
    readerFontSize: localStorage.getItem("newsreader_fontsize") || "medium",
    flashcardMode: "flip",  // "flip" or "quiz"
    flashcardWords: [],
    flashcardIndex: 0,
};

// ============================================================
// DOM refs
// ============================================================
const $ = id => document.getElementById(id);
const els = {
    body:           document.body,
    categoryTabs:   $("category-tabs"),
    sourceTabs:     $("source-tabs"),
    articlesGrid:   $("articles-grid"),
    loading:        $("loading"),
    skeletonGrid:   $("skeleton-grid"),
    emptyState:     $("empty-state"),
    errorState:     $("error-state"),
    errorMsg:       $("error-msg"),
    updateBar:      $("update-info-bar"),
    updateText:     $("update-info-text"),

    searchBar:      $("search-bar"),
    searchInput:    $("search-input"),
    searchClear:    $("search-clear"),

    heroCarousel:   $("hero-carousel"),
    heroTrack:      $("hero-track"),
    heroDots:       $("hero-dots"),
    heroPrev:       $("hero-prev"),
    heroNext:       $("hero-next"),

    btnRefresh:     $("btn-refresh"),
    btnTheme:       $("btn-theme"),
    btnWordbook:    $("btn-wordbook"),
    wordbookBadge:  $("wordbook-badge"),

    dictBackdrop:   $("dict-backdrop"),
    dictPopover:    $("dict-popover"),
    dictWord:       $("dict-word"),
    dictPhonetic:   $("dict-phonetic"),
    dictBody:       $("dict-body"),
    dictClose:      $("dict-close"),
    dictSpeak:      $("dict-speak"),
    dictSave:       $("dict-save"),

    panelBackdrop:  $("panel-backdrop"),
    wordbookPanel:  $("wordbook-panel"),
    wordbookStats:  $("wordbook-stats"),
    wordbookList:   $("wordbook-list"),
    wordbookClose:  $("wordbook-close"),
    btnClearWB:     $("btn-clear-wordbook"),
    btnExportWB:    $("btn-export-wordbook"),

    readerBackdrop: $("reader-backdrop"),
    readerModal:    $("reader-modal"),
    readerClose:    $("reader-close"),
    readerOpenLink: $("reader-open-link"),
    readerSourceInfo: $("reader-source-info"),
    readerTitle:    $("reader-title"),
    readerMeta:     $("reader-meta"),
    readerContent:  $("reader-content"),

    audioControls:  $("audio-controls"),
    audioPlayPause: $("audio-play-pause"),
    audioStop:     $("audio-stop"),
    audioSpeed:    $("audio-speed"),
    audioStatus:   $("audio-status"),

    toast:          $("toast"),
    readerProgressBar: $("reader-progress-bar"),
    btnShareArticle: $("btn-share-article"),
    bottomNav:      $("bottom-nav"),
    bnWordbook:    $("bn-wordbook"),
    bnBadge:      $("bn-badge"),
    loadMoreBtn:   $("load-more-btn"),
    lookupHistoryList: $("lookup-history-list"),
    fontBtns:      document.querySelectorAll(".font-size-btn"),
    flashcardPanel: $("flashcard-panel"),
    flashcardBackdrop: $("flashcard-backdrop"),
    flashcardCard:  $("flashcard-card"),
    flashcardWord:  $("flashcard-word"),
    flashcardAnswer: $("flashcard-answer"),
    flashcardNext:  $("flashcard-next"),
    flashcardSkip:  $("flashcard-skip"),
    flashcardFlip:  $("flashcard-flip"),
    flashcardQuiz:  $("flashcard-quiz"),
    flashcardStats: $("flashcard-stats"),
    offlineBanner:  $("offline-banner"),
};

// ============================================================
// Utility
// ============================================================
let toastTimer;
function showToast(msg, duration = 2500) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), duration);
}

function timeSince(isoStr) {
    if (!isoStr) return "";
    const diff = (Date.now() - new Date(isoStr)) / 1000;
    if (diff < 60)   return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

function stripHtml(html) {
    const d = document.createElement("div");
    d.innerHTML = html;
    return d.textContent || d.innerText || "";
}

// Estimate reading time (avg 200 wpm for English)
function estimateReadTime(text) {
    if (!text) return "1 min read";
    const wordCount = text.trim().split(/\s+/).length;
    const minutes = Math.max(1, Math.round(wordCount / 200));
    return minutes === 1 ? "1 min read" : minutes + " min read";
}

// Estimate article difficulty based on vocabulary complexity
function estimateDifficulty(text) {
    if (!text) return { stars: 1, label: "Easy" };
    const clean = text.replace(/<[^>]+>/g, " ").replace(/[^a-zA-Z\s'-]/g, "");
    const words = clean.split(/\s+/).filter(w => w.length > 1);
    if (words.length < 10) return { stars: 1, label: "Easy" };
    // Heuristic: avg word length + long word ratio + unique word ratio
    const avgLen = words.reduce((s, w) => s + w.length, 0) / words.length;
    const longWords = words.filter(w => w.length > 9).length / words.length;
    const unique = new Set(words.map(w => w.toLowerCase())).size / words.length;
    const score = avgLen * 0.4 + longWords * 20 + unique * 5;
    if (score > 9) return { stars: 3, label: "Hard" };
    if (score > 6.5) return { stars: 2, label: "Medium" };
    return { stars: 1, label: "Easy" };
}

// Show placeholder when card image fails to load
function showPlaceholder(img) {
    const wrap = img.parentElement;
    if (!wrap) return;
    const color = wrap.dataset.color || "#6366f1";
    const icon = wrap.dataset.icon || "📰";
    wrap.innerHTML = `<div class="card-image-placeholder" style="--src-color:${color}">${icon}</div>`;
}

// Lookup history (last 20 words)
function recordLookupHistory(word) {
    if (!word) return;
    const h = State.lookupHistory;
    const idx = h.indexOf(word);
    if (idx > -1) h.splice(idx, 1);  // move to front
    h.unshift(word);
    if (h.length > 20) h.pop();
    localStorage.setItem("newsreader_lookup_history", JSON.stringify(h));
    renderLookupHistory();
}

function renderLookupHistory() {
    if (!els.lookupHistoryList) return;
    const words = State.lookupHistory;
    if (words.length === 0) {
        els.lookupHistoryList.innerHTML = '<span class="lh-empty">No recent lookups</span>';
        return;
    }
    els.lookupHistoryList.innerHTML = words.map((w, i) =>
        `<span class="lh-word" data-word="${w}" title="Look up again" style="opacity:${1 - i * 0.04}">${w}</span>`
    ).join("");
    els.lookupHistoryList.querySelectorAll(".lh-word").forEach(el => {
        el.addEventListener("click", (e) => {
            e.stopPropagation();
            lookupWord(el.dataset.word);
        });
    });
}

// Debounce utility
function debounce(fn, delay) {
    let timer;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

// ============================================================
// Blur-up Image Lazy Loading (Intersection Observer)
// ============================================================
const ImageLoader = {
    observer: null,

    init() {
        if ("IntersectionObserver" in window) {
            this.observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        this.loadImage(entry.target);
                        this.observer.unobserve(entry.target);
                    }
                });
            }, {
                rootMargin: "300px 0px",  // start loading 300px before visible
                threshold: 0.01
            });
        }
    },

    observe(img) {
        if (this.observer) {
            this.observer.observe(img);
        } else {
            // Fallback for browsers without IntersectionObserver
            this.loadImage(img);
        }
    },

    loadImage(img) {
        const src = img.dataset.src;
        if (!src) return;
        img.src = src;
        // Remove placeholder when image loads
        img.addEventListener("load", () => {
            img.classList.add("loaded");
            const placeholder = img.parentElement?.querySelector(".blur-placeholder");
            if (placeholder) placeholder.classList.add("fade-out");
        }, { once: true });
        img.addEventListener("error", () => {
            // Show source icon placeholder on error
            const wrap = img.parentElement;
            if (wrap) showPlaceholder(img);
        }, { once: true });
    },

    /** Generate a tiny blurred SVG placeholder using source brand color */
    placeholderSVG(color) {
        // Tiny 40x30 SVG with source color, used as blur-up
        const hex = color.replace("#", "");
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" viewBox="0 0 40 30">
            <rect width="40" height="30" fill="#${hex}" opacity="0.3"/>
        </svg>`;
        return "data:image/svg+xml," + encodeURIComponent(svg);
    }
};

// ============================================================
// Search Functions
// ============================================================
const SearchEngine = {
    debouncedSearch: null,

    init() {
        this.debouncedSearch = debounce((q) => this.performSearch(q), 400);
    },

    onInput(e) {
        const q = e.target.value.trim();
        if (q) {
            els.searchClear.style.display = "flex";
            this.debouncedSearch(q);
        } else {
            els.searchClear.style.display = "none";
            this.clearSearch();
        }
    },

    async performSearch(query) {
        if (!query) return;
        State.isSearching = true;
        State.searchQuery = query;

        try {
            const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
            if (!res.ok) throw new Error("Search failed");
            const data = await res.json();
            State.searchResults = data.results || [];
            this.renderSearchResults();
        } catch (e) {
            console.warn("Search error:", e);
            showToast("Search failed, please try again");
        } finally {
            State.isSearching = false;
        }
    },

    renderSearchResults() {
        const articles = State.searchResults;
        const query = State.searchQuery;

        // Hide hero carousel during search
        els.heroCarousel.style.display = "none";

        if (articles.length === 0 && query) {
            els.articlesGrid.innerHTML = "";
            els.articlesGrid.style.display = "none";
            els.emptyState.style.display = "block";
            els.emptyState.querySelector("h2").textContent = "No results found";
            els.emptyState.querySelector("p").textContent = `No articles matching "${query}". Try a different keyword.`;
            return;
        }

        els.emptyState.style.display = "none";
        els.errorState.style.display = "none";
        els.articlesGrid.style.display = "grid";

        const savedWords = new Set(Object.keys(State.wordBook));

        els.articlesGrid.innerHTML = `
            <div class="search-results-header">
                <h2>🔍 Search results for "<span class="search-query">${query}</span>"</h2>
                <span class="search-count">${articles.length} article${articles.length !== 1 ? 's' : ''} found</span>
                <button class="btn-small btn-clear-search" id="btn-clear-search">Clear Search</button>
            </div>
            ${articles.map((a, index) => {
                const src = State.sources[a.source_key] || {};
                const color = src.color || "#6366f1";
                const icon = src.icon || "📰";
                const timeAgo = timeSince(a.published_iso);
                const hasImage = !!a.image;

                return `
                <article class="article-card ${a.is_demo ? "is-demo" : ""}"
                         data-id="${a.id}"
                         data-source="${a.source_key}"
                         tabindex="0"
                         role="button"
                         aria-label="${a.title}"
                         style="--i:${index}">

            ${hasImage
                ? `<div class="card-image-wrap" data-color="${color}" data-icon="${icon}">
                    <div class="blur-placeholder" style="background:linear-gradient(135deg,${color}22,${color}0d)"></div>
                    <img class="card-image blur-up-pulse" data-src="${a.image}" alt="" referrerpolicy="no-referrer">
                   </div>`
                : `<div class="card-image-placeholder" style="--src-color:${color}">${icon}</div>`
            }

            <div class="card-body">
                <div class="card-meta-row">
                    <span class="card-source-badge" style="background:${color}">${icon} ${a.source_name}</span>
                    ${a.is_demo ? '<span class="card-demo-tag">Demo</span>' : ''}
                    <span class="card-difficulty" data-diff="${estimateDifficulty(a.content || a.summary).stars}" title="${estimateDifficulty(a.content || a.summary).label}">${'⭐'.repeat(estimateDifficulty(a.content || a.summary).stars)}</span>
                </div>
                <h2 class="card-title">${this.highlightText(a.title, query)}</h2>
                ${a.summary ? `<p class="card-summary">${this.highlightText(a.summary, query)}</p>` : ""}
                <div class="card-footer">
                    <span class="card-time">🕐 ${timeAgo || a.published}</span>
                    <span class="card-read-time">⏱ ${estimateReadTime(a.content || a.summary)}</span>
                    <span class="card-read-btn">Read &amp; Learn →</span>
                </div>
            </div>
        </article>`;
            }).join("")}
        `;

        // Observe lazy images in search results
        els.articlesGrid.querySelectorAll(".card-image[data-src]").forEach(img => {
            ImageLoader.observe(img);
        });

        // Attach click handler for clear search button
        const clearBtn = document.getElementById("btn-clear-search");
        if (clearBtn) {
            clearBtn.addEventListener("click", () => this.clearSearch());
        }

        // Attach click handlers for article cards
        els.articlesGrid.querySelectorAll(".article-card").forEach(card => {
            card.addEventListener("click", () => {
                const id = card.dataset.id;
                const src = card.dataset.source;
                const article = (State.articles[src] || []).find(a => a.id === id);
                if (article) openReader(article);
            });
            card.addEventListener("keydown", e => { if (e.key === "Enter") card.click(); });
        });
    },

    highlightText(text, query) {
        if (!query || !text) return text;
        const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return text.replace(regex, '<mark class="search-highlight">$1</mark>');
    },

    clearSearch() {
        State.searchQuery = "";
        State.searchResults = [];
        State.isSearching = false;
        els.searchInput.value = "";
        els.searchClear.style.display = "none";

        // Restore normal view
        els.emptyState.querySelector("h2").textContent = "No articles found";
        els.emptyState.querySelector("p").textContent = "Try refreshing or select a different source.";
        els.emptyState.style.display = "none";

        // Re-render articles
        renderArticles();

        // Restore hero carousel if appropriate
        if (State.heroArticles.length >= 2) {
            els.heroCarousel.style.display = "block";
        }
    },

    quietClear() {
        // Clear search state without re-rendering (caller will re-render)
        State.searchQuery = "";
        State.searchResults = [];
        State.isSearching = false;
        els.searchInput.value = "";
        els.searchClear.style.display = "none";
        els.emptyState.querySelector("h2").textContent = "No articles found";
        els.emptyState.querySelector("p").textContent = "Try refreshing or select a different source.";
        els.emptyState.style.display = "none";
    }
};

// ============================================================
// Mobile Gestures: Pull-to-refresh, Swipe-to-dismiss, Momentum scroll
// ============================================================
const TouchGestures = {
    // Pull-to-refresh
    pullStartY: 0,
    pullActive: false,
    pullThreshold: 80,
    indicator: null,

    init() {
        // Create pull-to-refresh indicator
        this.indicator = document.createElement("div");
        this.indicator.className = "pull-refresh-indicator";
        this.indicator.innerHTML = '<span class="pull-refresh-spinner"></span><span class="pull-refresh-text">↓ Pull to refresh</span>';
        document.body.appendChild(this.indicator);

        // Listen on main content for pull
        document.addEventListener("touchstart", (e) => this.onPullStart(e), { passive: true });
        document.addEventListener("touchmove", (e) => this.onPullMove(e), { passive: false });
        document.addEventListener("touchend", (e) => this.onPullEnd(e), { passive: true });

        // Swipe to dismiss reader modal
        this.initSwipeDismiss();

        // Momentum scroll for source tabs
        this.initMomentumScroll();
    },

    onPullStart(e) {
        if (window.scrollY > 5) return;
        if (els.readerModal.classList.contains("active")) return;
        if (els.wordbookPanel.classList.contains("active")) return;
        if (els.flashcardPanel.classList.contains("active")) return;
        this.pullStartY = e.touches[0].clientY;
        this.pullActive = true;
    },

    onPullMove(e) {
        if (!this.pullActive) return;
        const dy = e.touches[0].clientY - this.pullStartY;
        if (dy > 10 && window.scrollY <= 0) {
            e.preventDefault();
            const pct = Math.min(dy / this.pullThreshold, 1);
            this.indicator.style.transform = `translateX(-50%) translateY(${-60 + pct * 60}px)`;
            if (dy < this.pullThreshold) {
                this.indicator.classList.remove("refreshing");
                this.indicator.querySelector(".pull-refresh-text").textContent = "↓ Pull to refresh";
            } else {
                this.indicator.querySelector(".pull-refresh-text").textContent = "↑ Release to refresh";
            }
        }
    },

    onPullEnd(e) {
        if (!this.pullActive) return;
        this.pullActive = false;
        const dy = (e.changedTouches[0]?.clientY || this.pullStartY) - this.pullStartY;
        if (dy >= this.pullThreshold && window.scrollY <= 0) {
            this.indicator.classList.add("refreshing");
            this.indicator.classList.add("visible");
            loadArticles(true).then(() => {
                setTimeout(() => {
                    this.indicator.classList.remove("refreshing", "visible");
                }, 600);
            });
        } else {
            this.indicator.classList.remove("visible", "refreshing");
        }
    },

    // Swipe right to dismiss reader modal
    initSwipeDismiss() {
        let swipeStartX = 0, swiping = false;
        const modal = els.readerModal;

        modal.addEventListener("touchstart", (e) => {
            swipeStartX = e.touches[0].clientX;
            swiping = true;
            modal.style.transition = "none";
        }, { passive: true });

        modal.addEventListener("touchmove", (e) => {
            if (!swiping) return;
            const dx = e.touches[0].clientX - swipeStartX;
            if (dx > 0 && modal.scrollTop <= 5) {
                modal.style.transform = `translateX(${dx}px)`;
                modal.style.opacity = Math.max(0, 1 - dx / 350);
            }
        }, { passive: true });

        modal.addEventListener("touchend", (e) => {
            if (!swiping) return;
            swiping = false;
            const dx = (e.changedTouches[0]?.clientX || swipeStartX) - swipeStartX;
            modal.style.transition = "transform 0.3s ease, opacity 0.3s ease";
            if (dx > 120 && modal.scrollTop <= 5) {
                closeReader();
                modal.style.transform = "";
                modal.style.opacity = "";
            } else {
                modal.style.transform = "";
                modal.style.opacity = "";
            }
        });
    },

    // Momentum/inertia scrolling for tabs
    initMomentumScroll() {
        [els.categoryTabs, els.sourceTabs].forEach(container => {
            if (!container) return;
            let isDown = false, startX = 0, scrollLeft = 0, velX = 0;
            let lastX = 0, lastTime = 0;

            container.addEventListener("touchstart", (e) => {
                isDown = true;
                startX = e.touches[0].pageX;
                scrollLeft = container.scrollLeft;
                lastX = startX;
                lastTime = Date.now();
                velX = 0;
            }, { passive: true });

            container.addEventListener("touchmove", (e) => {
                if (!isDown) return;
                const x = e.touches[0].pageX;
                const dx = x - startX;
                container.scrollLeft = scrollLeft - dx;

                const now = Date.now();
                const dt = now - lastTime;
                if (dt > 0) velX = (x - lastX) / dt;
                lastX = x;
                lastTime = now;
            }, { passive: true });

            container.addEventListener("touchend", () => {
                isDown = false;
                // Apply momentum
                const momentum = velX * 120;
                const start = container.scrollLeft;
                const target = start - momentum;
                const duration = 400;

                const startTime = performance.now();
                const animate = (now) => {
                    const elapsed = now - startTime;
                    const progress = Math.min(elapsed / duration, 1);
                    const ease = 1 - Math.pow(1 - progress, 3); // easeOutCubic
                    container.scrollLeft = start + (target - start) * ease;
                    if (progress < 1) requestAnimationFrame(animate);
                };
                if (Math.abs(momentum) > 40) requestAnimationFrame(animate);
            }, { passive: true });
        });
    }
};
const Flashcard = {
    init() {
        this.updateWordPool();
    },

    updateWordPool() {
        State.flashcardWords = Object.keys(State.wordBook);
        State.flashcardIndex = 0;
    },

    open() {
        this.updateWordPool();
        if (State.flashcardWords.length === 0) {
            showToast("Save some words first to review them!");
            return;
        }
        State.flashcardIndex = 0;
        State.flashcardMode = "flip";
        if (els.flashcardFlip) els.flashcardFlip.textContent = "📝 Quiz Mode";
        this.render();
        els.flashcardPanel.classList.add("active");
        els.flashcardBackdrop.classList.add("active");
        document.body.style.overflow = "hidden";
        // Show stats
        this.updateStats();
    },

    close() {
        els.flashcardPanel.classList.remove("active");
        els.flashcardBackdrop.classList.remove("active");
        document.body.style.overflow = "";
    },

    render() {
        const word = State.flashcardWords[State.flashcardIndex];
        if (!word) {
            els.flashcardCard.innerHTML = `<div class="fc-complete">🎉 You've reviewed all words!</div>`;
            return;
        }
        const entry = State.wordBook[word] || {};
        if (State.flashcardMode === "flip") {
            els.flashcardCard.innerHTML = `
                <div class="fc-front">
                    <span class="fc-word">${word}</span>
                    <span class="fc-hint">Tap to reveal definition</span>
                </div>
                <div class="fc-back">
                    <span class="fc-word-sm">${word}</span>
                    <p class="fc-def">${entry.def || "No definition saved"}</p>
                </div>`;
            // Flip on click
            els.flashcardCard.classList.remove("flipped", "fc-quiz");
            els.flashcardCard.onclick = () => {
                els.flashcardCard.classList.toggle("flipped");
            };
        } else {
            // Quiz mode: generate 4 choices
            els.flashcardCard.onclick = null;  // clear flip handler
            els.flashcardCard.classList.add("fc-quiz");  // remove 3D transform for quiz
            const correct = entry.def || `the definition of "${word}"`;
            const allWords = Object.keys(State.wordBook).filter(w => w !== word);
            const shuffled = allWords.sort(() => Math.random() - 0.5);
            const wrongs = shuffled.slice(0, 3).map(w => {
                const e = State.wordBook[w] || {};
                return e.def || `the definition of "${w}"`;
            });
            while (wrongs.length < 3) wrongs.push("a type of measurement");
            const choices = [correct, ...wrongs].sort(() => Math.random() - 0.5);
            els.flashcardCard.innerHTML = `
                <div class="fc-quiz-q">What does <strong>"${word}"</strong> mean?</div>
                <div class="fc-choices">${choices.map((c, i) =>
                    `<button class="fc-choice" data-correct="${c === correct}">${String.fromCharCode(65 + i)}. ${c}</button>`
                ).join("")}</div>`;
            els.flashcardCard.querySelectorAll(".fc-choice").forEach(btn => {
                btn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    const isCorrect = btn.dataset.correct === "true";
                    btn.classList.add(isCorrect ? "correct" : "wrong");
                    // Disable all buttons
                    els.flashcardCard.querySelectorAll(".fc-choice").forEach(b => b.disabled = true);
                    // Show the correct one
                    els.flashcardCard.querySelector('.fc-choice[data-correct="true"]').classList.add("correct");
                    if (isCorrect) {
                        showToast("✓ Correct!");
                    } else {
                        showToast("✗ Wrong — answer highlighted in green");
                    }
                });
            });
        }
        this.updateStats();
    },

    updateStats() {
        if (!els.flashcardStats) return;
        const total = State.flashcardWords.length;
        const current = State.flashcardIndex + 1;
        els.flashcardStats.textContent = total > 0
            ? `${Math.min(current, total)} / ${total}`
            : "0 / 0";
    },

    next() {
        State.flashcardIndex++;
        if (State.flashcardIndex >= State.flashcardWords.length) {
            State.flashcardIndex = 0;
            els.flashcardCard.classList.remove("flipped");
            els.flashcardCard.innerHTML = `<div class="fc-complete">🎉 Round complete! Starting over...</div>`;
            setTimeout(() => this.render(), 1200);
            return;
        }
        els.flashcardCard.classList.remove("flipped");
        this.render();
    },

    skip() {
        State.flashcardIndex++;
        if (State.flashcardIndex >= State.flashcardWords.length) State.flashcardIndex = 0;
        els.flashcardCard.classList.remove("flipped");
        this.render();
    },

    toggleMode() {
        State.flashcardMode = State.flashcardMode === "flip" ? "quiz" : "flip";
        els.flashcardFlip.textContent = State.flashcardMode === "flip" ? "📝 Quiz Mode" : "🔄 Flip Mode";
        els.flashcardCard.classList.remove("flipped");
        this.render();
    }
};

// ============================================================
// Hero Carousel
// ============================================================
async function loadFeatured() {
    try {
        const res = await fetch("/api/featured");
        if (!res.ok) return;
        State.heroArticles = await res.json();
        if (State.heroArticles.length > 0) {
            renderHero();
        }
    } catch (e) {
        console.warn("Featured articles not available:", e);
    }
}

function renderHero() {
    const carousel = els.heroCarousel;
    const track = els.heroTrack;
    const dots = els.heroDots;
    const articles = State.heroArticles.slice(0, 8); // Max 8 slides

    if (articles.length < 2) {
        carousel.style.display = "none";
        return;
    }

    carousel.style.display = "block";
    State.heroIndex = 0;

    // Build slides
    track.innerHTML = articles.map((a, i) => {
        const src = State.sources[a.source_key] || {};
        const color = src.color || "#6366f1";
        const hasImg = !!a.image;
        return `
        <div class="hero-slide" data-index="${i}" data-id="${a.id}" data-source="${a.source_key}">
            ${hasImg
                ? (i < 2
                    ? `<img class="hero-slide-image" src="${a.image}" alt="" loading="eager" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`
                    : `<div class="blur-placeholder hero-ph" style="background:${color}22"></div><img class="hero-slide-image blur-up-pulse" data-src="${a.image}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`)
                : ''
            }
            <div class="hero-slide-noimage" style="display:${hasImg ? 'none' : 'flex'}">${src.icon || '📰'}</div>
            <div class="hero-slide-content">
                <span class="hero-slide-source" style="background:${color}99;border-color:${color}66">${src.icon || ''} ${a.source_name}</span>
                <h2 class="hero-slide-title">${a.title}</h2>
                <span class="hero-slide-readtime" style="color:rgba(255,255,255,0.7);font-size:0.68rem;font-weight:500;display:block;margin-bottom:4px">⏱ ${estimateReadTime(a.content || a.summary)}</span>
                ${a.summary ? `<p class="hero-slide-summary">${a.summary}</p>` : ''}
            </div>
        </div>`;
    }).join("");

    // Build dots
    dots.innerHTML = articles.map((_, i) =>
        `<button class="hero-dot ${i === 0 ? 'active' : ''}" data-index="${i}" aria-label="Slide ${i + 1}"></button>`
    ).join("");

    // Set position
    updateHeroSlide();

    // Event listeners
    track.querySelectorAll(".hero-slide").forEach(slide => {
        slide.addEventListener("click", () => {
            const id = slide.dataset.id;
            const src = slide.dataset.source;
            const article = (State.articles[src] || []).find(a => a.id === id)
                || State.heroArticles.find(a => a.id === id);
            if (article) openReader(article);
        });
    });

    // Observe lazy hero images (index >= 2)
    track.querySelectorAll(".hero-slide-image[data-src]").forEach(img => {
        ImageLoader.observe(img);
    });

    dots.querySelectorAll(".hero-dot").forEach(dot => {
        dot.addEventListener("click", e => {
            e.stopPropagation();
            goToHero(parseInt(dot.dataset.index));
        });
    });

    els.heroPrev.addEventListener("click", e => { e.stopPropagation(); prevHero(); });
    els.heroNext.addEventListener("click", e => { e.stopPropagation(); nextHero(); });

    // Touch swipe support (enhanced)
    let touchStartX = 0, touchCurrentX = 0, isSwiping = false;
    carousel.addEventListener("touchstart", e => {
        touchStartX = e.touches[0].clientX;
        touchCurrentX = touchStartX;
        isSwiping = true;
        stopHeroAutoplay();
        track.style.transition = "none";
    }, { passive: true });
    carousel.addEventListener("touchmove", e => {
        if (!isSwiping) return;
        touchCurrentX = e.touches[0].clientX;
        const diff = touchStartX - touchCurrentX;
        const pct = (diff / carousel.offsetWidth) * 100;
        track.style.transform = `translateX(calc(-${State.heroIndex * 100}% - ${pct}px))`;
    }, { passive: true });
    carousel.addEventListener("touchend", e => {
        if (!isSwiping) return;
        isSwiping = false;
        track.style.transition = "transform 0.45s cubic-bezier(0.16, 1, 0.3, 1)";
        const diff = touchStartX - e.changedTouches[0].clientX;
        if (Math.abs(diff) > 40) {
            diff > 0 ? nextHero() : prevHero();
        } else {
            updateHeroSlide(); // snap back
        }
        startHeroAutoplay();
    });

    // Start autoplay
    startHeroAutoplay();
}

function updateHeroSlide() {
    const track = els.heroTrack;
    const dots = els.heroDots;
    const total = State.heroArticles.slice(0, 8).length;
    const idx = State.heroIndex;

    track.style.transform = `translateX(-${idx * 100}%)`;

    dots.querySelectorAll(".hero-dot").forEach((d, i) => {
        d.classList.toggle("active", i === idx);
    });
}

function goToHero(idx) {
    const total = Math.min(State.heroArticles.length, 8);
    State.heroIndex = ((idx % total) + total) % total;
    updateHeroSlide();
    resetHeroAutoplay();
}

function nextHero() {
    const total = Math.min(State.heroArticles.length, 8);
    State.heroIndex = (State.heroIndex + 1) % total;
    updateHeroSlide();
    resetHeroAutoplay();
}

function prevHero() {
    const total = Math.min(State.heroArticles.length, 8);
    State.heroIndex = (State.heroIndex - 1 + total) % total;
    updateHeroSlide();
    resetHeroAutoplay();
}

function startHeroAutoplay() {
    stopHeroAutoplay();
    State.heroTimer = setInterval(() => {
        nextHero();
    }, 5000);
}

function stopHeroAutoplay() {
    if (State.heroTimer) {
        clearInterval(State.heroTimer);
        State.heroTimer = null;
    }
}

function resetHeroAutoplay() {
    stopHeroAutoplay();
    startHeroAutoplay();
}
function initTheme() {
    const saved = localStorage.getItem("newsreader_theme") || "light";
    applyTheme(saved);
}

function applyTheme(theme) {
    els.body.className = theme;
    localStorage.setItem("newsreader_theme", theme);
}

function toggleTheme() {
    applyTheme(els.body.classList.contains("light") ? "dark" : "light");
}

// ============================================================
// Skeleton Loading
// ============================================================
function showSkeleton(count = 8) {
    els.skeletonGrid.innerHTML = Array.from({ length: count }, () => `
        <div class="skeleton-card">
            <div class="skeleton-img"></div>
            <div class="skeleton-body">
                <div class="skeleton-line short"></div>
                <div class="skeleton-line medium"></div>
                <div class="skeleton-line"></div>
                <div class="skeleton-line short"></div>
            </div>
        </div>
    `).join("");
    els.loading.style.display = "block";
    els.articlesGrid.style.display = "none";
    els.emptyState.style.display = "none";
    els.errorState.style.display = "none";
}

function hideSkeleton() {
    els.loading.style.display = "none";
    els.articlesGrid.style.display = "grid";
}

// ============================================================
// Sources API
// ============================================================
async function loadSources() {
    try {
        const res = await fetch("/api/sources");
        if (!res.ok) throw new Error(res.status);
        State.sources = await res.json();
        renderSourceTabs();
    } catch (e) {
        console.warn("Could not load sources:", e);
    }
}

function renderSourceTabs() {
    // Keep the "All Sources" button
    const allBtn = els.sourceTabs.querySelector('[data-source="all"]');

    // Remove previously generated tabs (keep only the first)
    while (els.sourceTabs.children.length > 1) {
        els.sourceTabs.removeChild(els.sourceTabs.lastChild);
    }

    // Filter by current category
    const filtered = Object.entries(State.sources).filter(([, cfg]) => {
        if (State.currentCategory === "all") return true;
        return cfg.category === State.currentCategory;
    });

    filtered.forEach(([key, cfg]) => {
        const btn = document.createElement("button");
        btn.className = "tab";
        btn.dataset.source = key;
        if (key === State.currentSource) btn.classList.add("active");

        const dot = document.createElement("span");
        dot.className = "tab-dot";
        dot.style.background = cfg.color || "#888";

        btn.appendChild(dot);
        btn.appendChild(document.createTextNode(" " + cfg.icon + " " + cfg.name));

        if (cfg.accessible === false) {
            const tag = document.createElement("span");
            tag.className = "tab-offline";
            tag.textContent = "VPN";
            btn.appendChild(tag);
        }

        btn.addEventListener("click", () => selectSource(key));
        els.sourceTabs.appendChild(btn);
    });

    // Update "All" button state
    if (State.currentSource === "all") {
        allBtn.classList.add("active");
    } else {
        allBtn.classList.remove("active");
    }
}

// ============================================================
// Articles API
// ============================================================
async function loadArticles(force = false) {
    if (State.isLoading) return;
    State.isLoading = true;

    showSkeleton(10);
    els.btnRefresh.classList.add("spinning");

    try {
        const params = new URLSearchParams();
        if (force) params.set("force", "1");
        const res = await fetch("/api/articles?" + params);
        if (!res.ok) throw new Error("HTTP " + res.status);

        const data = await res.json();
        const meta = data._meta || {};
        delete data._meta;

        State.articles = data;

        // Update timestamp bar
        if (meta.last_updated) {
            els.updateText.textContent = `🕐 Last updated: ${meta.last_updated}  ·  ${meta.accessible_count || "?"} live sources`;
            els.updateBar.style.display = "block";
        }

        renderArticles();
    } catch (e) {
        hideSkeleton();
        els.articlesGrid.style.display = "none";
        els.errorMsg.textContent = e.message || "Network error.";
        els.errorState.style.display = "flex";
    } finally {
        State.isLoading = false;
        els.btnRefresh.classList.remove("spinning");
    }
}

function getFilteredArticles() {
    let articles = [];

    const sourceEntries = State.currentSource === "all"
        ? Object.entries(State.articles)
        : [[State.currentSource, State.articles[State.currentSource] || []]];

    for (const [key, list] of sourceEntries) {
        const srcCat = State.sources[key]?.category || "current-affairs";
        if (State.currentCategory !== "all" && srcCat !== State.currentCategory) continue;
        articles = articles.concat(list || []);
    }

    // Sort by date descending, demo articles last
    articles.sort((a, b) => {
        if (a.is_demo !== b.is_demo) return a.is_demo ? 1 : -1;
        const da = a.published_iso ? new Date(a.published_iso) : 0;
        const db = b.published_iso ? new Date(b.published_iso) : 0;
        return db - da;
    });

    return articles;
}

function renderArticles(loadMore = false) {
    if (!loadMore) {
        hideSkeleton();
        State.renderLimit = 20;
    }

    const articles = getFilteredArticles();

    // Restore hero carousel if not searching and hero articles exist
    if (!State.searchQuery && State.heroArticles.length >= 2) {
        els.heroCarousel.style.display = "block";
    }

    if (articles.length === 0) {
        els.articlesGrid.innerHTML = "";
        els.articlesGrid.style.display = "none";
        els.emptyState.style.display = "block";
        if (els.loadMoreBtn) els.loadMoreBtn.style.display = "none";
        return;
    }

    els.emptyState.style.display = "none";
    els.errorState.style.display = "none";

    const visibleArticles = articles.slice(0, State.renderLimit);
    const savedWords = new Set(Object.keys(State.wordBook));

    const cardsHTML = visibleArticles.map((a, index) => {
        const src = State.sources[a.source_key] || {};
        const color = src.color || "#6366f1";
        const icon = src.icon || "📰";
        const timeAgo = timeSince(a.published_iso);
        const hasImage = !!a.image;
        const diff = estimateDifficulty(a.content || a.summary);
        const diffStars = "⭐".repeat(diff.stars);
        const diffLabel = diff.label;

        return `
        <article class="article-card ${a.is_demo ? "is-demo" : ""}"
                 data-id="${a.id}"
                 data-source="${a.source_key}"
                 tabindex="0"
                 role="button"
                 aria-label="${a.title}"
                 style="--i:${index % 20}">

            ${hasImage
                ? `<div class="card-image-wrap" data-color="${color}" data-icon="${icon}">
                    <div class="blur-placeholder" style="background:linear-gradient(135deg,${color}22,${color}0d)"></div>
                    <img class="card-image blur-up-pulse" data-src="${a.image}" alt="" referrerpolicy="no-referrer">
                   </div>`
                : `<div class="card-image-placeholder" style="--src-color:${color}">${icon}</div>`
            }

            <div class="card-body">
                <div class="card-meta-row">
                    <span class="card-source-badge" style="background:${color}">${icon} ${a.source_name}</span>
                    ${a.is_demo ? '<span class="card-demo-tag">Demo</span>' : ''}
                    <span class="card-difficulty" data-diff="${diff.stars}" title="${diffLabel}">${diffStars}</span>
                </div>
                <h2 class="card-title">${a.title}</h2>
                ${a.summary ? `<p class="card-summary">${a.summary}</p>` : ""}
                <div class="card-footer">
                    <span class="card-time">🕐 ${timeAgo || a.published}</span>
                    <span class="card-read-time">⏱ ${estimateReadTime(a.content || a.summary)}</span>
                    <span class="card-read-btn">Read &amp; Learn →</span>
                </div>
            </div>
        </article>`;
    }).join("");

    els.articlesGrid.innerHTML = cardsHTML;

    // Observe lazy images
    els.articlesGrid.querySelectorAll(".card-image[data-src]").forEach(img => {
        ImageLoader.observe(img);
    });

    // Show/hide Load More button
    if (els.loadMoreBtn) {
        if (State.renderLimit < articles.length) {
            els.loadMoreBtn.style.display = "flex";
            els.loadMoreBtn.querySelector(".lm-count").textContent =
                `${articles.length - State.renderLimit} more articles`;
        } else {
            els.loadMoreBtn.style.display = "none";
        }
    }

    // Attach click handlers
    els.articlesGrid.querySelectorAll(".article-card").forEach(card => {
        card.addEventListener("click", () => {
            const id = card.dataset.id;
            const src = card.dataset.source;
            const article = (State.articles[src] || []).find(a => a.id === id);
            if (article) openReader(article);
        });
        card.addEventListener("keydown", e => { if (e.key === "Enter") card.click(); });
    });
}

function loadMoreArticles() {
    State.renderLimit += 20;
    renderArticles(true);
    // Scroll to roughly where new articles start
    const newStart = State.renderLimit - 20;
    const cards = els.articlesGrid.querySelectorAll(".article-card");
    if (cards[newStart]) {
        cards[newStart].scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

// ============================================================
// Source & Category Selection
// ============================================================
function selectSource(key) {
    State.currentSource = key;
    // Clear search when switching source
    if (State.searchQuery) SearchEngine.quietClear();

    // Update source tab highlight
    els.sourceTabs.querySelectorAll(".tab").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.source === key);
    });

    renderArticles();
}

function selectCategory(cat) {
    State.currentCategory = cat;
    State.currentSource = "all"; // Reset source when changing category
    // Clear search when switching category
    if (State.searchQuery) SearchEngine.quietClear();

    // Update category tab
    els.categoryTabs.querySelectorAll(".cat-tab").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.category === cat);
    });

    // Re-render source tabs filtered by category
    renderSourceTabs();

    // Sync bottom nav active state
    if (els.bottomNav) {
        els.bottomNav.querySelectorAll(".bottom-nav-item[data-cat]").forEach(b => {
            b.classList.toggle("active", b.dataset.cat === cat);
        });
    }

    renderArticles();
}

// ============================================================
// Speech / Read Aloud Engine
// ============================================================
const SpeechEngine = {
    synth: ("speechSynthesis" in window) ? window.speechSynthesis : null,
    utterance: null,
    voices: [],
    isPlaying: false,
    isPaused: false,
    currentWordSpans: [],

    init() {
        // Load voices (some browsers need a delay)
        const loadVoices = () => {
            this.voices = this.synth.getVoices();
        };
        loadVoices();
        if (this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = loadVoices;
        }
    },

    getBestVoice() {
        // Prefer English voices, prefer US/UK, prefer female-ish
        const preferred = this.voices.filter(v =>
            v.lang.startsWith("en") && (v.name.includes("US") || v.name.includes("UK") || v.name.includes("GB"))
        );
        if (preferred.length) return preferred[0];
        const en = this.voices.filter(v => v.lang.startsWith("en"));
        if (en.length) return en[0];
        return this.voices[0] || null;
    },

    speak(text) {
        if (!this.synth) return;
        this.stop(); // stop any current speech

        // Clean text: remove HTML tags, normalize whitespace
        const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (!clean) return;

        this.utterance = new SpeechSynthesisUtterance(clean);
        const voice = this.getBestVoice();
        if (voice) this.utterance.voice = voice;
        this.utterance.lang = "en-US";
        this.utterance.rate = parseFloat($("audio-speed")?.value || "1");
        this.utterance.pitch = 1;
        this.utterance.volume = 1;

        // Word boundary highlighting
        this.utterance.onboundary = (e) => {
            this.highlightWord(e.charIndex, e.charLength || 0);
        };

        this.utterance.onend = () => {
            this.isPlaying = false;
            this.isPaused = false;
            this.updateUI();
            this.clearHighlight();
        };

        this.utterance.onerror = (e) => {
            if (e.error !== "interrupted" && e.error !== "canceled") {
                console.warn("Speech error:", e.error);
            }
            this.isPlaying = false;
            this.isPaused = false;
            this.updateUI();
        };

        this.synth.speak(this.utterance);
        this.isPlaying = true;
        this.isPaused = false;
        this.updateUI();
    },

    pause() {
        if (this.synth.speaking && !this.synth.paused) {
            this.synth.pause();
            this.isPaused = true;
            this.updateUI();
        }
    },

    resume() {
        if (this.synth.paused) {
            this.synth.resume();
            this.isPaused = false;
            this.updateUI();
        }
    },

    stop() {
        if (this.synth.speaking || this.synth.pending) {
            this.synth.cancel();
        }
        this.isPlaying = false;
        this.isPaused = false;
        this.utterance = null;
        this.updateUI();
        this.clearHighlight();
    },

    setSpeed(rate) {
        if (this.utterance) {
            this.utterance.rate = rate;
        }
    },

    highlightWord(charIndex, charLength) {
        this.clearHighlight();
        const content = $("reader-content");
        if (!content) return;
        const spans = content.querySelectorAll(".word-token");
        // Find which span contains charIndex
        let idx = 0;
        for (const span of spans) {
            const text = span.textContent;
            if (idx <= charIndex && charIndex < idx + text.length + 1) {
                span.classList.add("speaking");
                span.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
                break;
            }
            idx += text.length + 1; // +1 for space
        }
    },

    clearHighlight() {
        document.querySelectorAll(".word-token.speaking").forEach(s => s.classList.remove("speaking"));
    },

    updateUI() {
        const playPauseBtn = $("audio-play-pause");
        const stopBtn = $("audio-stop");
        const statusEl = $("audio-status");
        const controls = $("audio-controls");

        if (!playPauseBtn) return;

        if (this.isPlaying && !this.isPaused) {
            playPauseBtn.textContent = "⏸";
            playPauseBtn.classList.add("active");
            statusEl.textContent = "Reading...";
            controls.style.display = "flex";
        } else if (this.isPaused) {
            playPauseBtn.textContent = "▶";
            playPauseBtn.classList.remove("active");
            statusEl.textContent = "Paused";
        } else {
            playPauseBtn.textContent = "▶";
            playPauseBtn.classList.remove("active");
            statusEl.textContent = "Ready";
            // Keep controls visible after stop (user might want to replay)
        }
    }
};

// ============================================================
// Reader Modal
// ============================================================
function openReader(article) {
    State.currentReaderArticle = article;
    SpeechEngine.stop(); // Stop any ongoing speech
    const src = State.sources[article.source_key] || {};
    const color = src.color || "#6366f1";

    // Header
    els.readerSourceInfo.innerHTML = `
        <span class="reader-source-badge" style="background:${color}">${src.icon || "📰"} ${article.source_name}</span>
        ${article.is_demo ? '<span class="card-demo-tag">Demo</span>' : ""}
    `;
    els.readerOpenLink.href = article.link || "#";
    els.readerTitle.textContent = article.title;
    const readTime = estimateReadTime(article.content || article.summary);
    const diff = estimateDifficulty(article.content || article.summary);
    els.readerMeta.textContent = (article.published || "") + "  ·  ⏱ " + readTime + "  ·  " + "⭐".repeat(diff.stars) + " " + diff.label;

    // Apply saved font size
    els.readerContent.className = "reader-content readable-text fs-" + State.readerFontSize;
    // Update font size toggle buttons
    document.querySelectorAll(".font-size-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.size === State.readerFontSize);
    });

    // Share button handler
    els.btnShareArticle.onclick = () => {
        const shareData = {
            title: article.title,
            text: (article.summary || "").substring(0, 120),
            url: article.link || window.location.href
        };
        if (navigator.share) {
            navigator.share(shareData).catch(() => {});
        } else {
            // Fallback: copy link
            navigator.clipboard.writeText(article.link || window.location.href).then(() => {
                showToast("Link copied to clipboard!");
            }).catch(() => {});
        }
    };

    // Tokenize text for click-to-lookup
    const text = article.content || article.summary || "No content available. Click \"Open Original\" to read the full article.";
    // Also show image in reader if available
    const imgHTML = article.image
        ? `<img class="reader-image" src="${article.image}" alt="" loading="eager" referrerpolicy="no-referrer" onerror="this.style.display='none'" style="width:100%;max-height:400px;object-fit:cover;border-radius:12px;margin-bottom:20px">`
        : "";
    els.readerContent.innerHTML = imgHTML + tokenizeText(text);

    // Attach word-click
    els.readerContent.querySelectorAll(".word-token").forEach(span => {
        if (State.wordBook[span.dataset.word]) span.classList.add("saved");
        span.addEventListener("click", e => {
            e.stopPropagation();
            lookupWord(span.dataset.word);
        });
    });

    // Show modal with animation
    els.readerModal.style.display = "flex";
    requestAnimationFrame(() => {
        els.readerModal.classList.add("active");
        els.readerBackdrop.classList.add("active");
    });
    document.body.style.overflow = "hidden";

    // Reading progress bar
    const readerBody = els.readerModal.querySelector(".reader-body");
    els.readerProgressBar.style.width = "0%";
    const onScroll = () => {
        const scrollTop = readerBody.scrollTop;
        const scrollHeight = readerBody.scrollHeight - readerBody.clientHeight;
        const pct = scrollHeight > 0 ? Math.min(100, (scrollTop / scrollHeight) * 100) : 0;
        els.readerProgressBar.style.width = pct + "%";
    };
    readerBody.addEventListener("scroll", onScroll, { passive: true });
    // Store cleanup ref
    els.readerModal._progressCleanup = () => readerBody.removeEventListener("scroll", onScroll);

    // Update read-aloud button state
    const readBtn = $("btn-read-aloud");
    if (readBtn) {
        readBtn.onclick = () => {
            if (SpeechEngine.isPlaying && !SpeechEngine.isPaused) {
                SpeechEngine.pause();
            } else if (SpeechEngine.isPaused) {
                SpeechEngine.resume();
            } else {
                SpeechEngine.speak(text);
            }
        };
    }
}

function setReaderFontSize(size) {
    State.readerFontSize = size;
    localStorage.setItem("newsreader_fontsize", size);
    if (els.readerModal.classList.contains("active")) {
        els.readerContent.className = "reader-content readable-text fs-" + size;
    }
    document.querySelectorAll(".font-size-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.size === size);
    });
}

function closeReader() {
    SpeechEngine.stop();
    els.readerProgressBar.style.width = "0%";
    if (els.readerModal._progressCleanup) {
        els.readerModal._progressCleanup();
        els.readerModal._progressCleanup = null;
    }
    els.readerModal.classList.remove("active");
    els.readerBackdrop.classList.remove("active");
    setTimeout(() => {
        els.readerModal.style.display = "none";
        document.body.style.overflow = "";
    }, 280);
}

/**
 * Split text into word tokens and punctuation spans for click-to-lookup
 */
function tokenizeText(text) {
    return text.replace(/([A-Za-z'-]+)|([^A-Za-z'-]+)/g, (_, word, other) => {
        if (word && word.length > 1 && /[A-Za-z]/.test(word)) {
            const clean = word.replace(/^'+|'+$/g, "").replace(/-+$|^-+/, "").toLowerCase();
            return `<span class="word-token" data-word="${clean}">${word}</span>`;
        }
        return other || word;
    });
}

// ============================================================
// Dictionary
// ============================================================
async function lookupWord(word) {
    if (!word || word.length < 2) return;
    const clean = word.toLowerCase().replace(/[^a-z'-]/g, "");
    if (!clean) return;

    State.currentDictWord = clean;
    recordLookupHistory(clean);

    // Show popover immediately with loading
    els.dictWord.textContent = clean;
    els.dictPhonetic.textContent = "";
    els.dictBody.innerHTML = `<div class="dict-loading">Looking up...</div>`;

    if (State.wordBook[clean]) {
        els.dictSave.textContent = "✓ Saved";
        els.dictSave.style.background = "rgba(22,163,74,0.12)";
        els.dictSave.style.color = "var(--success)";
    } else {
        els.dictSave.textContent = "+ Save";
        els.dictSave.style.background = "";
        els.dictSave.style.color = "";
    }

    els.dictPopover.classList.add("active");
    els.dictBackdrop.classList.add("active");

    try {
        const res = await fetch(`/api/dictionary/${encodeURIComponent(clean)}`);
        const data = await res.json();

        if (!res.ok || data.error) {
            els.dictBody.innerHTML = `<div class="dict-not-found">
                No definition found for "<strong>${clean}</strong>"
            </div>`;
            return;
        }

        renderDictResult(data, clean);
    } catch (e) {
        els.dictBody.innerHTML = `<div class="dict-not-found">Network error. Please try again.</div>`;
    }
}

function renderDictResult(data, word) {
    const entry = Array.isArray(data) ? data[0] : data;
    if (!entry) return;

    // Phonetic
    const phonetic = entry.phonetic || entry.phonetics?.find(p => p.text)?.text || "";
    els.dictPhonetic.textContent = phonetic ? `/${phonetic}/` : "";

    // Audio
    State.dictAudio = null;
    const audioEntry = entry.phonetics?.find(p => p.audio);
    if (audioEntry?.audio) {
        State.dictAudio = new Audio(audioEntry.audio.startsWith("//") ? "https:" + audioEntry.audio : audioEntry.audio);
    }

    // Meanings
    const meanings = entry.meanings || [];
    els.dictBody.innerHTML = meanings.slice(0, 4).map(m => {
        const defs = m.definitions?.slice(0, 2) || [];
        const syns = m.synonyms?.slice(0, 5) || [];

        return `<div class="dict-meaning">
            <span class="dict-pos">${m.partOfSpeech}</span>
            ${defs.map((d, i) => `
                <div class="dict-def">${i + 1}. ${d.definition}</div>
                ${d.example ? `<div class="dict-example">"${d.example}"</div>` : ""}
            `).join("")}
            ${syns.length ? `<div class="dict-synonyms">Synonyms: ${syns.map(s =>
                `<span class="dict-syn-tag" onclick="lookupWord('${s}')">${s}</span>`
            ).join("")}</div>` : ""}
        </div>`;
    }).join("") || `<div class="dict-not-found">No definitions available.</div>`;

    // Cache definition for wordbook
    State._lastDef = meanings[0]?.definitions?.[0]?.definition || "";
}

function closeDictionary() {
    els.dictPopover.classList.remove("active");
    els.dictBackdrop.classList.remove("active");
}

// ============================================================
// Word Book
// ============================================================
function saveToWordBook(word) {
    if (!word) return;
    const def = State._lastDef || "";
    State.wordBook[word] = { word, def, savedAt: new Date().toISOString() };
    localStorage.setItem("newsreader_wordbook", JSON.stringify(State.wordBook));
    updateWordBookBadge();
    renderWordBookPanel();

    // Update UI
    els.dictSave.textContent = "✓ Saved";
    els.dictSave.style.background = "rgba(22,163,74,0.12)";
    els.dictSave.style.color = "var(--success)";

    // Mark token in reader
    if (els.readerModal.classList.contains("active")) {
        els.readerContent.querySelectorAll(`.word-token[data-word="${word}"]`).forEach(el => {
            el.classList.add("saved");
        });
    }

    showToast(`"${word}" saved to Word Book 📚`);
}

function removeFromWordBook(word) {
    delete State.wordBook[word];
    localStorage.setItem("newsreader_wordbook", JSON.stringify(State.wordBook));
    updateWordBookBadge();
    renderWordBookPanel();
}

function updateWordBookBadge() {
    const count = Object.keys(State.wordBook).length;
    if (count > 0) {
        els.wordbookBadge.textContent = count > 99 ? "99+" : count;
        els.wordbookBadge.style.display = "flex";
        if (els.bnBadge) {
            els.bnBadge.textContent = count > 99 ? "99+" : count;
            els.bnBadge.style.display = "flex";
        }
    } else {
        els.wordbookBadge.style.display = "none";
        if (els.bnBadge) els.bnBadge.style.display = "none";
    }
}

function openWordBook() {
    renderWordBookPanel();
    els.wordbookPanel.classList.add("active");
    els.panelBackdrop.classList.add("active");
    document.body.style.overflow = "hidden";
}

function closeWordBook() {
    els.wordbookPanel.classList.remove("active");
    els.panelBackdrop.classList.remove("active");
    document.body.style.overflow = "";
}

function renderWordBookPanel() {
    const words = Object.values(State.wordBook).sort((a, b) =>
        new Date(b.savedAt) - new Date(a.savedAt)
    );

    els.wordbookStats.textContent = `${words.length} word${words.length !== 1 ? "s" : ""} saved`;

    if (words.length === 0) {
        els.wordbookList.innerHTML = `<div class="wordbook-empty">
            <span class="wb-icon">📭</span>
            Click any word in an article to look it up,<br>then save it here.
        </div>`;
        return;
    }

    els.wordbookList.innerHTML = words.map(entry => `
        <div class="wordbook-item" data-word="${entry.word}">
            <span class="wordbook-item-word">${entry.word}</span>
            <span class="wordbook-item-def">${entry.def || "—"}</span>
            <button class="wordbook-item-del" data-del="${entry.word}" title="Remove">✕</button>
        </div>
    `).join("");

    // Click to re-lookup
    els.wordbookList.querySelectorAll(".wordbook-item").forEach(item => {
        item.addEventListener("click", e => {
            if (e.target.dataset.del) return;
            lookupWord(item.dataset.word);
        });
    });

    // Delete buttons
    els.wordbookList.querySelectorAll("[data-del]").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            removeFromWordBook(btn.dataset.del);
        });
    });
}

function exportWordBook() {
    const words = Object.values(State.wordBook);
    if (!words.length) { showToast("No words to export"); return; }

    const csv = ["Word,Definition,Saved At",
        ...words.map(w => `"${w.word}","${(w.def || "").replace(/"/g, '""')}","${w.savedAt}"`)
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wordbook_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Word book exported!");
}

// ============================================================
// Auto-refresh
// ============================================================
setInterval(() => {
    if (!document.hidden) {
        // Preserve scroll position
        const scrollY = window.scrollY;
        fetch("/api/articles").then(r => r.json()).then(data => {
            const meta = data._meta || {};
            delete data._meta;
            State.articles = data;
            if (meta.last_updated) {
                els.updateText.textContent = `🕐 Last updated: ${meta.last_updated}  ·  ${meta.accessible_count || "?"} live sources`;
            }
            renderArticles(false);
            // Restore scroll position (with a frame delay for rendering)
            requestAnimationFrame(() => {
                window.scrollTo({ top: Math.min(scrollY, document.body.scrollHeight) });
            });
        }).catch(() => {});
    }
}, 10 * 60 * 1000); // Every 10 minutes

// ============================================================
// Event Listeners
// ============================================================
function bindEvents() {
    // Theme
    els.btnTheme.addEventListener("click", toggleTheme);

    // Refresh
    els.btnRefresh.addEventListener("click", () => loadArticles(true));

    // Load More
    if (els.loadMoreBtn) {
        els.loadMoreBtn.addEventListener("click", loadMoreArticles);
    }

    // Font size buttons
    document.querySelectorAll(".font-size-btn").forEach(btn => {
        btn.addEventListener("click", () => setReaderFontSize(btn.dataset.size));
    });

    // Flashcard buttons
    const btnFlashcard = $("btn-flashcard");
    if (btnFlashcard) {
        btnFlashcard.addEventListener("click", () => Flashcard.open());
    }
    if (els.flashcardNext) {
        els.flashcardNext.addEventListener("click", () => Flashcard.next());
    }
    if (els.flashcardSkip) {
        els.flashcardSkip.addEventListener("click", () => Flashcard.skip());
    }
    if (els.flashcardFlip) {
        els.flashcardFlip.addEventListener("click", () => Flashcard.toggleMode());
    }
    if (els.flashcardBackdrop) {
        els.flashcardBackdrop.addEventListener("click", () => Flashcard.close());
    }
    const fcClose = $("flashcard-close");
    if (fcClose) {
        fcClose.addEventListener("click", () => Flashcard.close());
    }

    // Search
    els.searchInput.addEventListener("input", (e) => SearchEngine.onInput(e));
    els.searchClear.addEventListener("click", () => SearchEngine.clearSearch());
    // Search with Enter key
    els.searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            const q = els.searchInput.value.trim();
            if (q) SearchEngine.performSearch(q);
        }
    });

    // Category tabs
    els.categoryTabs.addEventListener("click", e => {
        const btn = e.target.closest(".cat-tab");
        if (btn) selectCategory(btn.dataset.category);
    });

    // Source tabs — "All" button
    els.sourceTabs.addEventListener("click", e => {
        const btn = e.target.closest(".tab[data-source='all']");
        if (btn) selectSource("all");
    });

    // Dictionary close
    els.dictClose.addEventListener("click", closeDictionary);
    els.dictBackdrop.addEventListener("click", closeDictionary);

    // Dictionary speak
    els.dictSpeak.addEventListener("click", () => {
        if (State.dictAudio) {
            State.dictAudio.play().catch(() => {
                // Fallback to browser TTS
                if ("speechSynthesis" in window) {
                    const utterance = new SpeechSynthesisUtterance(State.currentDictWord);
                    utterance.lang = "en-US";
                    window.speechSynthesis.speak(utterance);
                } else {
                    showToast("No audio available");
                }
            });
        } else if ("speechSynthesis" in window && State.currentDictWord) {
            const utterance = new SpeechSynthesisUtterance(State.currentDictWord);
            utterance.lang = "en-US";
            window.speechSynthesis.speak(utterance);
        } else {
            showToast("No audio available");
        }
    });

    // Dictionary save to wordbook
    els.dictSave.addEventListener("click", () => {
        saveToWordBook(State.currentDictWord);
    });

    // Wordbook
    els.btnWordbook.addEventListener("click", openWordBook);
    els.wordbookClose.addEventListener("click", closeWordBook);
    els.panelBackdrop.addEventListener("click", closeWordBook);
    els.btnClearWB.addEventListener("click", () => {
        if (confirm("Clear all saved words?")) {
            State.wordBook = {};
            localStorage.removeItem("newsreader_wordbook");
            updateWordBookBadge();
            renderWordBookPanel();
            showToast("Word book cleared");
        }
    });
    els.btnExportWB.addEventListener("click", exportWordBook);

    // Reader
    els.readerClose.addEventListener("click", closeReader);
    els.readerBackdrop.addEventListener("click", closeReader);

    // Audio controls
    const audioPlayPause = $("audio-play-pause");
    const audioStop = $("audio-stop");
    const audioSpeed = $("audio-speed");
    if (audioPlayPause) {
        audioPlayPause.addEventListener("click", () => {
            if (SpeechEngine.isPlaying && !SpeechEngine.isPaused) {
                SpeechEngine.pause();
            } else if (SpeechEngine.isPaused) {
                SpeechEngine.resume();
            } else {
                // Re-start from beginning
                const article = State.currentReaderArticle;
                if (article) {
                    const text = article.content || article.summary || "";
                    SpeechEngine.speak(text);
                }
            }
        });
    }
    if (audioStop) {
        audioStop.addEventListener("click", () => {
            SpeechEngine.stop();
        });
    }
    if (audioSpeed) {
        audioSpeed.addEventListener("change", () => {
            SpeechEngine.setSpeed(parseFloat(audioSpeed.value));
        });
    }

    // Bottom nav: category switching
    if (els.bottomNav) {
        els.bottomNav.querySelectorAll(".bottom-nav-item[data-cat]").forEach(btn => {
            btn.addEventListener("click", () => {
                const cat = btn.dataset.cat;
                if (cat) selectCategory(cat);
                // Update active state
                els.bottomNav.querySelectorAll(".bottom-nav-item").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
            });
        });
        // Wordbook button in bottom nav
        const bnWb = els.bottomNav.querySelector('[data-panel="wordbook"]');
        if (bnWb) {
            bnWb.addEventListener("click", () => {
                openWordBook();
                els.bottomNav.querySelectorAll(".bottom-nav-item").forEach(b => b.classList.remove("active"));
                bnWb.classList.add("active");
            });
        }
    }

    // Keyboard shortcuts
    document.addEventListener("keydown", e => {
        if (e.key === "Escape") {
            if (els.readerModal.classList.contains("active")) { closeReader(); return; }
            if (els.wordbookPanel.classList.contains("active")) { closeWordBook(); return; }
            closeDictionary();
        }
    });

    // Global word click (for card summaries — disabled in cards, only reader modal)
    // Cards open reader modal instead
}

// ============================================================
// Init
// ============================================================
async function init() {
    initTheme();
    bindEvents();
    SpeechEngine.init();
    SearchEngine.init();
    ImageLoader.init();
    TouchGestures.init();
    updateWordBookBadge();

    // Load sources first, then articles
    await loadSources();
    await loadArticles(false);
    // Load featured articles for hero carousel
    await loadFeatured();

    // Initialize flashcard module
    Flashcard.init();
    renderLookupHistory();

    // Register Service Worker
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").then(() => {
            console.log("[SW] Registered");
        }).catch(() => {
            console.warn("[SW] Registration failed");
        });
    }

    // Offline detection
    window.addEventListener("online", () => {
        if (els.offlineBanner) els.offlineBanner.style.display = "none";
    });
    window.addEventListener("offline", () => {
        if (els.offlineBanner) els.offlineBanner.style.display = "flex";
        showToast("📡 You are offline — cached content available", 4000);
    });
    if (!navigator.onLine && els.offlineBanner) {
        els.offlineBanner.style.display = "flex";
    }
}

init();
