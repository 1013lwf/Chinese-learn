(function () {
  "use strict";

  const C = window.CHAPTERS || [];
  const KEY = "chinese-learn-state-v1";
  const QMAP = {};
  const ALL_QS = [];

  C.forEach((ch) => {
    (ch.questions || []).forEach((q) => {
      const enriched = Object.assign({ chId: ch.id, chNum: ch.num, chTitle: ch.title }, q);
      QMAP[q.id] = enriched;
      ALL_QS.push(enriched);
    });
  });

  // ---------- 6 级语文成长称号 ----------
  const LEVELS = [
    { lv: 1, name: "启蒙小书童", minXp: 0 },
    { lv: 2, name: "识字小能手", minXp: 60 },
    { lv: 3, name: "诗词小秀才", minXp: 150 },
    { lv: 4, name: "词语小举人", minXp: 280 },
    { lv: 5, name: "博学小状元", minXp: 450 },
    { lv: 6, name: "语文大探险家", minXp: 650 }
  ];

  // ---------- 6 款星星装扮（小熊猫墨宝专属） ----------
  const ACCESSORIES = [
    { id: "scholar_hat", name: "书生小帽", ico: "🎓", cost: 6, desc: "朱红书童帽，满满书卷气" },
    { id: "bamboo_leaf", name: "翠竹新芽", ico: "🎋", cost: 8, desc: "清新竹叶戴头上，灵感不断" },
    { id: "glasses", name: "智慧眼镜", ico: "👓", cost: 10, desc: "金色圆框眼镜，火眼金睛辨错字" },
    { id: "red_scarf", name: "朱砂围巾", ico: "🧣", cost: 12, desc: "温暖中国红围巾，元气满满" },
    { id: "crown", name: "状元金冠", ico: "👑", cost: 18, desc: "闪耀状元金冠，独占鳌头" },
    { id: "cape", name: "诗仙披风", ico: "🦸", cost: 24, desc: "青竹侠客披风，出口成章" }
  ];

  // ---------- 8 枚成就勋章 ----------
  const BADGES = [
    { id: "first_ok", ico: "🌱", name: "初试锋芒", desc: "首次答对 1 道语文题" },
    { id: "combo3", ico: "✨", name: "妙笔生花", desc: "连续答对 3 题" },
    { id: "combo5", ico: "🔥", name: "出口成章", desc: "连续答对 5 题" },
    { id: "full_star", ico: "🌟", name: "一举夺魁", desc: "任意章节获得 3 星满星" },
    { id: "slayer3", ico: "⚔️", name: "错题克星", desc: "在错题本消灭 3 只错题怪" },
    { id: "arcade8", ico: "⚡", name: "极速诗仙", desc: "极速大挑战单局答对 8 题" },
    { id: "all_units", ico: "📚", name: "博览群书", desc: "完成第一至八单元各 1 次闯关" },
    { id: "rev_king", ico: "🏆", name: "状元及第", desc: "全书总复习获得 3 星通关" }
  ];

  // ---------- 持久化状态 ----------
  function defaultState() {
    return {
      xp: 0,
      stars: 0,
      muted: false,
      bestStars: {},      // chId -> 0..3
      bestAcc: {},        // chId -> 0..100
      cleared: {},        // chId -> count
      lastRoundIds: {},   // chId -> [qid...]
      mistakes: {},       // qid -> { id, chId, wrongCount, lastWrong }
      slayedCount: 0,
      totalCorrect: 0,
      maxCombo: 0,
      arcadeBest: 0,
      ownedAcc: [],
      equippedAcc: [],
      badges: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed || {});
    } catch {
      return defaultState();
    }
  }

  let S = loadState();
  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
  }

  function getLevel(xp) {
    let cur = LEVELS[0];
    let next = LEVELS[1];
    for (let i = 0; i < LEVELS.length; i++) {
      if (xp >= LEVELS[i].minXp) {
        cur = LEVELS[i];
        next = LEVELS[i + 1] || null;
      }
    }
    const pct = next ? Math.min(100, Math.round(((xp - cur.minXp) / (next.minXp - cur.minXp)) * 100)) : 100;
    return { cur, next, pct };
  }

  function grantBadge(id) {
    if (S.badges.includes(id)) return;
    S.badges.push(id);
    const b = BADGES.find((x) => x.id === id);
    if (b) showToast("🏅 解锁勋章：" + b.name);
  }

  // ---------- Web Audio API 离线合成音效 ----------
  let actx = null;
  function audio() {
    if (S.muted) return null;
    try {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) actx = new AC();
      }
      if (actx && actx.state === "suspended") actx.resume();
      return actx;
    } catch {
      return null;
    }
  }

  function tone(freq, dur, type = "sine", vol = 0.13, delay = 0) {
    const ctx = audio();
    if (!ctx) return;
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime + delay;
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch {}
  }

  const SFX = {
    click() { tone(540, 0.05, "triangle", 0.07); },
    correct(combo = 1) {
      const base = 523.25 * Math.pow(1.06, Math.min(combo - 1, 6));
      tone(base, 0.12, "sine", 0.14, 0);
      tone(base * 1.25, 0.17, "triangle", 0.14, 0.08);
      if (combo >= 3) tone(base * 1.5, 0.22, "sine", 0.13, 0.16);
    },
    wrong() {
      tone(240, 0.13, "sawtooth", 0.07, 0);
      tone(185, 0.19, "triangle", 0.08, 0.09);
    },
    coin() {
      tone(987.77, 0.09, "sine", 0.12, 0);
      tone(1318.5, 0.18, "sine", 0.12, 0.07);
    },
    fanfare() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.22, "triangle", 0.14, i * 0.09));
    }
  };

  // ---------- 飘字 & 彩带特效 ----------
  function showToast(text) {
    document.querySelectorAll(".float-toast").forEach((t) => t.remove());
    const el = document.createElement("div");
    el.className = "float-toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1180);
  }

  function burstConfetti(count = 24) {
    const colors = ["#c84b31", "#e0912a", "#257a5c", "#3b82f6", "#a855f7", "#f59e0b"];
    for (let i = 0; i < count; i++) {
      const el = document.createElement("div");
      el.className = "confetti-piece";
      el.style.left = (20 + Math.random() * 60) + "vw";
      el.style.top = (22 + Math.random() * 18) + "vh";
      el.style.background = colors[i % colors.length];
      el.style.setProperty("--dx", ((Math.random() - 0.5) * 260) + "px");
      el.style.setProperty("--dy", (120 + Math.random() * 220) + "px");
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 980);
    }
  }

  // ---------- 原创萌宠：小熊猫墨宝 inline SVG ----------
  function mascotSvg(mood = "idle", size = 76) {
    const eq = S.equippedAcc || [];
    const has = (id) => eq.includes(id);
    const animCls = mood === "happy" || mood === "cheer" ? "bounce" : mood === "oops" ? "shake" : "";

    const cape = has("cape")
      ? '<path d="M18 76 Q50 96 82 76 L90 96 Q50 104 10 96 Z" fill="#1f6f54" stroke="#144d39" stroke-width="2"/>'
      : "";
    const scarf = has("red_scarf")
      ? '<path d="M27 72 Q50 84 73 72 L75 82 Q50 92 25 82 Z" fill="#c84b31"/><rect x="56" y="77" width="10" height="17" rx="4" fill="#b03a23"/>'
      : "";
    const hat = has("scholar_hat")
      ? '<polygon points="24,25 50,9 76,25 50,33" fill="#c84b31" stroke="#8c261c" stroke-width="2"/><circle cx="50" cy="11" r="4.5" fill="#f5c542"/>'
      : "";
    const bamboo = has("bamboo_leaf")
      ? '<path d="M50 20 Q56 6 68 8 Q60 18 50 20 Z" fill="#2d9d6a"/><path d="M50 20 Q42 8 33 12 Q42 20 50 20 Z" fill="#46b881"/>'
      : "";
    const crown = has("crown")
      ? '<polygon points="31,24 36,10 45,18 50,6 55,18 64,10 69,24" fill="#f5b82e" stroke="#b4690e" stroke-width="2"/><circle cx="50" cy="16" r="2.5" fill="#c84b31"/>'
      : "";
    const glasses = has("glasses")
      ? '<circle cx="37" cy="48" r="9.5" fill="rgba(255,255,255,0.22)" stroke="#d9822b" stroke-width="2.4"/><circle cx="63" cy="48" r="9.5" fill="rgba(255,255,255,0.22)" stroke="#d9822b" stroke-width="2.4"/><line x1="46.5" y1="48" x2="53.5" y2="48" stroke="#d9822b" stroke-width="2.4"/>'
      : "";

    let eyes =
      '<circle cx="37" cy="48" r="3.8" fill="#fff"/><circle cx="37.8" cy="48" r="2" fill="#1e2428"/>' +
      '<circle cx="63" cy="48" r="3.8" fill="#fff"/><circle cx="62.2" cy="48" r="2" fill="#1e2428"/>';
    let mouth = '<path d="M44 61 Q50 66 56 61" fill="none" stroke="#262b30" stroke-width="2.4" stroke-linecap="round"/>';

    if (mood === "happy" || mood === "cheer") {
      eyes =
        '<path d="M32 49 Q37 43 42 49" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M58 49 Q63 43 68 49" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>';
      mouth = '<path d="M42 60 Q50 70 58 60 Z" fill="#e06358" stroke="#262b30" stroke-width="2"/>';
    } else if (mood === "think") {
      eyes =
        '<circle cx="37" cy="47" r="3.6" fill="#fff"/><circle cx="38.5" cy="46" r="2" fill="#1e2428"/>' +
        '<circle cx="63" cy="47" r="3.6" fill="#fff"/><circle cx="64.5" cy="46" r="2" fill="#1e2428"/>';
      mouth = '<circle cx="50" cy="63" r="3" fill="#262b30"/>';
    } else if (mood === "oops") {
      eyes =
        '<path d="M33 45 L41 51 M41 45 L33 51" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/>' +
        '<path d="M59 45 L67 51 M67 45 L59 51" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/>';
      mouth = '<path d="M44 65 Q50 60 56 65" fill="none" stroke="#262b30" stroke-width="2.3" stroke-linecap="round"/>';
    }

    return (
      '<svg class="mascot-svg ' + animCls + '" viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true">' +
      cape +
      '<circle cx="26" cy="28" r="11" fill="#262b30"/>' +
      '<circle cx="74" cy="28" r="11" fill="#262b30"/>' +
      '<ellipse cx="50" cy="54" rx="31" ry="27" fill="#fffdf8" stroke="#262b30" stroke-width="2.8"/>' +
      '<ellipse cx="37" cy="49" rx="9" ry="11" transform="rotate(-12 37 49)" fill="#262b30"/>' +
      '<ellipse cx="63" cy="49" rx="9" ry="11" transform="rotate(12 63 49)" fill="#262b30"/>' +
      eyes +
      '<ellipse cx="27" cy="58" rx="5.5" ry="3.3" fill="#ff9f9f" opacity="0.72"/>' +
      '<ellipse cx="73" cy="58" rx="5.5" ry="3.3" fill="#ff9f9f" opacity="0.72"/>' +
      '<ellipse cx="50" cy="56" rx="4.5" ry="3" fill="#262b30"/>' +
      mouth +
      glasses +
      scarf +
      bamboo +
      hat +
      crown +
      "</svg>"
    );
  }

  function monsterSvg(size = 44) {
    return (
      '<svg viewBox="0 0 64 64" width="' + size + '" height="' + size + '" aria-hidden="true">' +
      '<ellipse cx="32" cy="36" rx="22" ry="20" fill="#e06358" stroke="#8c261c" stroke-width="2.5"/>' +
      '<polygon points="16,22 22,8 28,20" fill="#f59e0b" stroke="#8c261c" stroke-width="2"/>' +
      '<polygon points="48,22 42,8 36,20" fill="#f59e0b" stroke="#8c261c" stroke-width="2"/>' +
      '<circle cx="24" cy="34" r="5" fill="#fff"/><circle cx="25" cy="34" r="2.4" fill="#222"/>' +
      '<circle cx="40" cy="34" r="5" fill="#fff"/><circle cx="39" cy="34" r="2.4" fill="#222"/>' +
      '<path d="M23 46 Q32 41 41 46" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>' +
      "</svg>"
    );
  }

  // ---------- 工具函数 ----------
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function prepareQuestion(q) {
    const indexed = q.opts.map((text, idx) => ({ text, isRight: idx === q.ans }));
    const mixed = q.keepOrder ? indexed : shuffle(indexed);
    const newAns = mixed.findIndex((o) => o.isRight);
    return {
      raw: q,
      id: q.id,
      chId: q.chId,
      tag: q.tag || "语文闯关",
      q: q.q,
      opts: mixed.map((o) => o.text),
      ans: newAns,
      hint: q.hint,
      explain: q.explain
    };
  }

  function drawChapterRound(ch) {
    const count = Math.min(ch.roundSize || 8, ch.questions.length);
    const prev = new Set(S.lastRoundIds[ch.id] || []);
    const fresh = shuffle(ch.questions.filter((q) => !prev.has(q.id)));
    const seen = shuffle(ch.questions.filter((q) => prev.has(q.id)));
    const picked = fresh.concat(seen).slice(0, count);
    S.lastRoundIds[ch.id] = picked.map((q) => q.id);
    saveState();
    return picked.map((q) => prepareQuestion(Object.assign({ chId: ch.id }, q)));
  }

  function starsText(n) {
    let s = "";
    for (let i = 0; i < 3; i++) s += i < n ? "⭐" : "☆";
    return s;
  }

  function chById(id) { return C.find((c) => c.id === id); }

  // ---------- 视图状态 ----------
  const root = document.getElementById("app");
  let view = "menu"; // menu | lesson | practice | result | mistakes | mistake-review | arcade | shop
  let curChId = null;
  let round = null;  // { chId, mode, qs, idx, correct, combo, maxCombo, answered, chosen, hintOpen, starsEarned, xpEarned }
  let arcade = null; // { timeLeft, hearts, score, combo, q, answered, chosen, timerId }
  let mistakeFilter = "all";

  function stopArcadeTimer() {
    if (arcade && arcade.timerId) {
      clearInterval(arcade.timerId);
      arcade.timerId = null;
    }
  }

  // ---------- 公共头部 ----------
  function header() {
    const lv = getLevel(S.xp);
    return (
      '<header class="top">' +
        '<div class="brand" data-go="menu"><span class="brand-seal">语</span>语文乐园</div>' +
        '<div class="top-stats">' +
          '<span class="pill lv">Lv.' + lv.cur.lv + " " + lv.cur.name + "</span>" +
          '<span class="pill stars">⭐ ' + S.stars + "</span>" +
          '<button class="icon-btn" id="btn-mute" title="开关音效" aria-label="开关音效">' + (S.muted ? "🔇" : "🔊") + "</button>" +
        "</div>" +
      "</header>"
    );
  }

  function bindCommon() {
    const muteBtn = document.getElementById("btn-mute");
    if (muteBtn) {
      muteBtn.onclick = () => {
        S.muted = !S.muted;
        saveState();
        muteBtn.textContent = S.muted ? "🔇" : "🔊";
        if (!S.muted) SFX.click();
      };
    }
    root.querySelectorAll("[data-go]").forEach((el) => {
      el.onclick = () => {
        SFX.click();
        const dest = el.getAttribute("data-go");
        if (dest === "menu") renderMenu();
        else if (dest === "mistakes") renderMistakes("all");
        else if (dest === "arcade") startArcade();
        else if (dest === "shop") renderShop();
      };
    });
  }

  // ---------- 首页 ----------
  function renderMenu() {
    stopArcadeTimer();
    view = "menu";
    const lv = getLevel(S.xp);
    const mCount = Object.keys(S.mistakes).length;
    const totalStars = C.reduce((acc, ch) => acc + (S.bestStars[ch.id] || 0), 0);
    const maxStars = C.length * 3;
    const greeting =
      mCount > 0
        ? "墨宝发现错题本里有 " + mCount + " 只错题怪，先去消灭它们，或者挑一个单元闯关吧！"
        : S.totalCorrect === 0
        ? "你好呀！我是小熊猫墨宝，陪你一起闯关《三年级上册语文》全书 9 大关卡！"
        : "太棒了！你已经累计答对 " + S.totalCorrect + " 题，继续向“语文大探险家”进发吧！";

    const cardsHtml = C.map((ch) => {
      const bs = S.bestStars[ch.id] || 0;
      const ba = S.bestAcc[ch.id];
      const isRev = ch.id === "rev";
      return (
        '<article class="card ' + (isRev ? "review-card" : "") + '" style="--accent:' + ch.color + '">' +
          '<div class="card-top">' +
            '<div>' +
              '<span class="ch-badge">' + esc(ch.num) + "</span>" +
              '<h3><span>' + ch.icon + "</span>" + esc(ch.title) + "</h3>" +
            "</div>" +
            '<div class="stars-txt" title="最高星级">' + starsText(bs) + "</div>" +
          "</div>" +
          '<div class="card-sub">' + esc(ch.subtitle) + "</div>" +
          '<div class="card-meta">' +
            '<span>题库 ' + ch.questions.length + " 题 · 每轮 " + (ch.roundSize || 8) + " 题</span>" +
            '<span>' + (ba != null ? "最高正确率 " + ba + "%" : "未挑战") + "</span>" +
          "</div>" +
          '<div class="card-actions">' +
            '<button class="btn soft" data-lesson="' + ch.id + '">📖 学一学</button>' +
            '<button class="btn ' + (isRev ? "gold" : "primary") + '" data-play="' + ch.id + '">🚀 闯关练</button>' +
          "</div>" +
        "</article>"
      );
    }).join("");

    root.innerHTML =
      header() +
      '<main class="menu">' +
        '<section class="hero">' +
          '<div class="mascot-wrap">' + mascotSvg("idle", 76) + "</div>" +
          '<div class="hero-info">' +
            '<div class="hero-title">小熊猫墨宝 · 三年级上册 <span class="lv-tag">' + lv.cur.name + "</span></div>" +
            '<div class="speech">' + esc(greeting) + "</div>" +
            '<div class="xp-row">' +
              '<span>经验 ' + S.xp + (lv.next ? " / " + lv.next.minXp : " (满级)") + "</span>" +
              '<span class="bar"><i style="width:' + lv.pct + '%"></i></span>' +
              '<span>通关星 ' + totalStars + "/" + maxStars + "</span>" +
            "</div>" +
          "</div>" +
        "</section>" +
        '<section class="quick-modes">' +
          '<button class="mode-card mistakes" data-go="mistakes">' +
            (mCount > 0 ? '<span class="badge-dot">' + mCount + "</span>" : "") +
            '<span class="mode-ico">👾</span>' +
            '<span class="mode-name">错题本</span>' +
            '<span class="mode-sub">' + (mCount > 0 ? "消灭错题怪" : "暂无错题") + "</span>" +
          "</button>" +
          '<button class="mode-card arcade" data-go="arcade">' +
            '<span class="mode-ico">⚡</span>' +
            '<span class="mode-name">极速挑战</span>' +
            '<span class="mode-sub">' + (S.arcadeBest > 0 ? "最高 " + S.arcadeBest + " 题" : "60秒3颗心") + "</span>" +
          "</button>" +
          '<button class="mode-card shop" data-go="shop">' +
            '<span class="mode-ico">🎀</span>' +
            '<span class="mode-name">装扮勋章</span>' +
            '<span class="mode-sub">已获 ' + S.badges.length + "/" + BADGES.length + " 枚</span>" +
          "</button>" +
        "</section>" +
        '<div class="sec-head"><h2>📚 课本闯关地图（共 9 章）</h2><span>全书题库 ' + ALL_QS.length + " 题</span></div>" +
        '<section class="grid">' + cardsHtml + "</section>" +
      "</main>";

    bindCommon();
    root.querySelectorAll("[data-lesson]").forEach((b) => {
      b.onclick = () => { SFX.click(); renderLesson(b.getAttribute("data-lesson")); };
    });
    root.querySelectorAll("[data-play]").forEach((b) => {
      b.onclick = () => { SFX.click(); startChapterRound(b.getAttribute("data-play")); };
    });
  }

  // ---------- 学一学（知识卡） ----------
  function renderLesson(chId) {
    stopArcadeTimer();
    const ch = chById(chId);
    if (!ch) return renderMenu();
    view = "lesson";
    curChId = chId;

    const cardsHtml = ch.cards.map((c) => (
      '<article class="kcard">' +
        '<div class="kcard-head"><h3>' + esc(c.title) + '</h3><span class="kbadge">' + esc(c.badge) + "</span></div>" +
        "<ul>" + c.items.map((it) => "<li>" + esc(it) + "</li>").join("") + "</ul>" +
      "</article>"
    )).join("");

    root.innerHTML =
      header() +
      '<main class="lesson">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 首页</button>' +
          '<h2>' + ch.icon + " " + esc(ch.num) + " · " + esc(ch.title) + "</h2>" +
          '<button class="btn primary sm" id="btn-go-play">去闯关</button>' +
        "</div>" +
        '<div class="lesson-list">' + cardsHtml + "</div>" +
        '<div class="lesson-foot">' +
          '<button class="btn soft" data-go="menu">返回地图</button>' +
          '<button class="btn primary" id="btn-go-play2">🚀 学完了，马上闯关！</button>' +
        "</div>" +
      "</main>";

    bindCommon();
    document.getElementById("btn-go-play").onclick = () => { SFX.click(); startChapterRound(chId); };
    document.getElementById("btn-go-play2").onclick = () => { SFX.click(); startChapterRound(chId); };
  }

  // ---------- 闯关练一练 & 错题消灭 ----------
  function startChapterRound(chId) {
    stopArcadeTimer();
    const ch = chById(chId);
    if (!ch) return renderMenu();
    curChId = chId;
    round = {
      chId,
      mode: "chapter",
      title: ch.num + " · " + ch.title,
      qs: drawChapterRound(ch),
      idx: 0,
      correct: 0,
      combo: 0,
      maxCombo: 0,
      answered: false,
      chosen: -1,
      hintOpen: false,
      starsEarned: 0,
      xpEarned: 0
    };
    view = "practice";
    renderPractice("idle");
  }

  function startMistakeReview(filterCh = "all") {
    stopArcadeTimer();
    const list = Object.values(S.mistakes)
      .filter((m) => (filterCh === "all" || m.chId === filterCh) && QMAP[m.id])
      .map((m) => prepareQuestion(QMAP[m.id]));
    if (list.length === 0) {
      showToast("错题本已经清空啦！");
      return renderMistakes("all");
    }
    round = {
      chId: filterCh,
      mode: "mistakes",
      title: "⚔️ 消灭错题怪",
      qs: shuffle(list).slice(0, 10),
      idx: 0,
      correct: 0,
      combo: 0,
      maxCombo: 0,
      answered: false,
      chosen: -1,
      hintOpen: false,
      starsEarned: 0,
      xpEarned: 0
    };
    view = "mistake-review";
    renderPractice("idle");
  }

  function renderPractice(mood = "idle") {
    const r = round;
    if (!r || r.idx >= r.qs.length) return renderResult();
    const q = r.qs[r.idx];
    const total = r.qs.length;
    const pct = Math.round(((r.idx + (r.answered ? 1 : 0)) / total) * 100);
    const letters = ["A", "B", "C", "D"];

    const optsHtml = q.opts.map((opt, i) => {
      let cls = "opt";
      if (r.answered) {
        if (i === q.ans) cls += " correct";
        else if (i === r.chosen) cls += " wrong";
      }
      return (
        '<button class="' + cls + '" data-opt="' + i + '" ' + (r.answered ? "disabled" : "") + ">" +
          '<span class="opt-letter">' + letters[i] + "</span>" +
          "<span>" + esc(opt) + "</span>" +
        "</button>"
      );
    }).join("");

    let fbHtml = "";
    if (r.answered) {
      const ok = r.chosen === q.ans;
      fbHtml =
        '<div class="feedback ' + (ok ? "ok" : "bad") + '">' +
          '<div class="feedback-title">' +
            (ok
              ? (r.mode === "mistakes" ? "💥 错题怪被消灭啦！已自动移出错题本" : "✅ 回答正确！" + (r.combo >= 3 ? " 妙笔生花 " + r.combo + " 连击！" : r.combo >= 2 ? " " + r.combo + " 连击！" : ""))
              : "💡 再仔细想想哦，这道题已自动收入错题本") +
          "</div>" +
          "<div><strong>解析：</strong>" + esc(q.explain) + "</div>" +
        "</div>";
    }

    root.innerHTML =
      header() +
      '<main class="practice">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 首页</button>' +
          "<h2>" + esc(r.title) + "</h2>" +
          (r.mode === "chapter"
            ? '<button class="btn outline sm" id="btn-reroll">🔄 换一组题</button>'
            : '<button class="btn soft sm" data-go="mistakes">错题本</button>') +
        "</div>" +
        '<div class="track-box">' +
          '<div class="track-top">' +
            '<span>第 ' + (r.idx + 1) + " / " + total + " 题 · 已答对 " + r.correct + " 题</span>" +
            (r.combo >= 2 ? '<span class="combo-badge">🔥 ' + r.combo + " 连击!</span>" : '<span>加油闯关</span>') +
          "</div>" +
          '<div class="track-rail">' +
            '<div class="track-bg"><div class="track-fill" style="width:' + pct + '%"></div></div>' +
            '<div class="track-runner" style="left:' + Math.max(7, Math.min(93, pct)) + '%">' + mascotSvg(mood, 38) + "</div>" +
          "</div>" +
        "</div>" +
        '<section class="qbox">' +
          '<div class="q-meta">' +
            '<span class="q-tag">' + esc(q.tag) + "</span>" +
            (!r.answered ? '<button class="btn soft sm" id="btn-hint">💡 小锦囊</button>' : '<span style="font-size:12px;color:#6b7280">题号 ' + esc(q.id) + "</span>") +
          "</div>" +
          '<p class="q-stem">' + esc(q.q) + "</p>" +
          (r.hintOpen && !r.answered ? '<div class="hint-box">💡 <strong>墨宝小锦囊：</strong>' + esc(q.hint) + "</div>" : "") +
          '<div class="opts">' + optsHtml + "</div>" +
          fbHtml +
          '<div class="q-actions">' +
            (r.answered
              ? '<button class="btn primary" id="btn-next">' + (r.idx + 1 < total ? "下一题 →" : "查看闯关成绩 🏆") + "</button>"
              : "") +
          "</div>" +
        "</section>" +
      "</main>";

    bindCommon();
    const reroll = document.getElementById("btn-reroll");
    if (reroll) {
      reroll.onclick = () => { SFX.click(); startChapterRound(r.chId); showToast("已为你换一组新题！"); };
    }
    const hintBtn = document.getElementById("btn-hint");
    if (hintBtn) {
      hintBtn.onclick = () => { SFX.click(); r.hintOpen = !r.hintOpen; renderPractice("think"); };
    }
    root.querySelectorAll("[data-opt]").forEach((btn) => {
      btn.onclick = () => {
        if (r.answered) return;
        const chosen = Number(btn.getAttribute("data-opt"));
        r.answered = true;
        r.chosen = chosen;
        const ok = chosen === q.ans;
        if (ok) {
          r.correct++;
          r.combo++;
          if (r.combo > r.maxCombo) r.maxCombo = r.combo;
          if (r.combo > S.maxCombo) S.maxCombo = r.combo;
          S.totalCorrect++;
          const bonusXp = r.combo >= 3 ? 12 : r.combo === 2 ? 9 : 7;
          S.xp += bonusXp;
          r.xpEarned += bonusXp;
          SFX.correct(r.combo);
          grantBadge("first_ok");
          if (r.combo >= 3) {
            grantBadge("combo3");
            burstConfetti(16);
            showToast("🔥 " + r.combo + " 连击！妙笔生花 +" + bonusXp + "经验");
          } else if (r.combo === 2) {
            showToast("✨ 2 连击！+" + bonusXp + "经验");
          }
          if (r.combo >= 5) grantBadge("combo5");

          if (r.mode === "mistakes" && S.mistakes[q.id]) {
            delete S.mistakes[q.id];
            S.slayedCount = (S.slayedCount || 0) + 1;
            burstConfetti(20);
            showToast("⚔️ 消灭 1 只错题怪！");
            if (S.slayedCount >= 3) grantBadge("slayer3");
          }
          saveState();
          renderPractice("happy");
        } else {
          r.combo = 0;
          SFX.wrong();
          const prev = S.mistakes[q.id];
          S.mistakes[q.id] = {
            id: q.id,
            chId: q.chId,
            wrongCount: (prev ? prev.wrongCount : 0) + 1,
            lastWrong: Date.now()
          };
          saveState();
          renderPractice("oops");
        }
      };
    });
    const nextBtn = document.getElementById("btn-next");
    if (nextBtn) {
      nextBtn.onclick = () => {
        SFX.click();
        r.idx++;
        r.answered = false;
        r.chosen = -1;
        r.hintOpen = false;
        if (r.idx >= r.qs.length) finishRound();
        else renderPractice("idle");
      };
    }
  }

  function finishRound() {
    const r = round;
    const total = r.qs.length;
    const acc = Math.round((r.correct / total) * 100);
    const earnedStars = acc >= 90 ? 3 : acc >= 70 ? 2 : acc >= 40 ? 1 : 0;
    r.starsEarned = earnedStars;

    if (earnedStars > 0) {
      S.stars += earnedStars;
      SFX.fanfare();
      burstConfetti(32);
    } else {
      SFX.click();
    }

    if (r.mode === "chapter") {
      S.cleared[r.chId] = (S.cleared[r.chId] || 0) + 1;
      if ((S.bestStars[r.chId] || 0) < earnedStars) S.bestStars[r.chId] = earnedStars;
      if ((S.bestAcc[r.chId] || -1) < acc) S.bestAcc[r.chId] = acc;
      if (earnedStars === 3) {
        grantBadge("full_star");
        if (r.chId === "rev") grantBadge("rev_king");
      }
      const all8 = ["u1", "u2", "u3", "u4", "u5", "u6", "u7", "u8"].every((id) => (S.cleared[id] || 0) > 0);
      if (all8) grantBadge("all_units");
    }
    saveState();
    view = "result";
    renderResult();
  }

  function renderResult() {
    const r = round;
    const total = r.qs.length;
    const acc = Math.round((r.correct / total) * 100);
    const title =
      r.starsEarned === 3 ? "太厉害啦！满分状元风采！" :
      r.starsEarned === 2 ? "干得漂亮！再接再厉冲满星！" :
      r.starsEarned === 1 ? "通关成功！去错题本巩固一下吧！" : "别气馁，先看知识卡再来一次！";

    root.innerHTML =
      header() +
      '<main class="result">' +
        '<section class="result-card">' +
          '<div style="display:flex;justify-content:center">' + mascotSvg(r.starsEarned >= 2 ? "cheer" : "idle", 92) + "</div>" +
          '<h2 style="margin:8px 0 4px;color:#1f5c45">' + esc(title) + "</h2>" +
          '<div style="font-size:13px;color:#6b7280">' + esc(r.title) + "</div>" +
          '<div class="result-stars">' + starsText(r.starsEarned) + "</div>" +
          '<div class="result-stats">' +
            '<div class="stat-box"><div class="stat-val">' + r.correct + "/" + total + '</div><div class="stat-lbl">答对题数</div></div>' +
            '<div class="stat-box"><div class="stat-val">' + acc + '%</div><div class="stat-lbl">正确率</div></div>' +
            '<div class="stat-box"><div class="stat-val">+' + r.starsEarned + '⭐</div><div class="stat-lbl">获得星星</div></div>' +
          "</div>" +
          '<div class="q-actions">' +
            (r.mode === "chapter"
              ? '<button class="btn primary" id="btn-again">🔄 换一组题再练</button>'
              : '<button class="btn warm" id="btn-again">⚔️ 继续消灭错题</button>') +
            '<button class="btn soft" data-go="menu">🏠 返回首页</button>' +
          "</div>" +
        "</section>" +
      "</main>";

    bindCommon();
    document.getElementById("btn-again").onclick = () => {
      SFX.click();
      if (r.mode === "chapter") startChapterRound(r.chId);
      else startMistakeReview("all");
    };
  }

  // ---------- 错题本（消灭错题怪） ----------
  function renderMistakes(filterCh = "all") {
    stopArcadeTimer();
    view = "mistakes";
    mistakeFilter = filterCh;
    const allM = Object.values(S.mistakes).filter((m) => QMAP[m.id]);
    const list = allM.filter((m) => filterCh === "all" || m.chId === filterCh);

    const chips =
      '<button class="chip ' + (filterCh === "all" ? "active" : "") + '" data-mf="all">全部 (' + allM.length + ")</button>" +
      C.map((ch) => {
        const cnt = allM.filter((m) => m.chId === ch.id).length;
        if (cnt === 0) return "";
        return '<button class="chip ' + (filterCh === ch.id ? "active" : "") + '" data-mf="' + ch.id + '">' + esc(ch.num) + " (" + cnt + ")</button>";
      }).join("");

    const listHtml = list.length === 0
      ? '<div class="empty-box"><div style="font-size:40px;margin-bottom:6px">🎉</div><strong>当前没有错题怪！</strong><div style="font-size:13px;margin-top:4px">继续保持，去挑战新单元或极速挑战吧！</div></div>'
      : list.map((m) => {
          const q = QMAP[m.id];
          return (
            '<article class="m-item">' +
              '<div class="m-item-head">' +
                '<span>' + esc(q.chNum) + " · " + esc(q.tag) + " · 错 " + m.wrongCount + " 次</span>" +
                '<button class="btn soft sm" data-del-m="' + q.id + '">移出</button>' +
              "</div>" +
              '<div class="m-q">' + esc(q.q) + "</div>" +
              '<div class="m-ans">正确答案：' + esc(q.opts[q.ans]) + "</div>" +
              '<div class="m-exp">解析：' + esc(q.explain) + "</div>" +
            "</article>"
          );
        }).join("");

    root.innerHTML =
      header() +
      '<main class="mistakes">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 首页</button>' +
          "<h2>👾 错题本（已消灭 " + (S.slayedCount || 0) + " 只）</h2>" +
          '<span style="width:52px"></span>' +
        "</div>" +
        (list.length > 0
          ? '<div class="m-banner">' +
              monsterSvg(48) +
              '<div style="flex:1"><div style="font-weight:800;font-size:15px">发现 ' + list.length + ' 只错题怪！</div><div style="font-size:12.5px;color:#7c4a1d">答对即可当场消灭并自动移出错题本</div></div>' +
              '<button class="btn warm sm" id="btn-slay">开始消灭错题怪</button>' +
            "</div>"
          : "") +
        '<div class="filter-row">' + chips + "</div>" +
        listHtml +
      "</main>";

    bindCommon();
    const slayBtn = document.getElementById("btn-slay");
    if (slayBtn) slayBtn.onclick = () => { SFX.click(); startMistakeReview(filterCh); };
    root.querySelectorAll("[data-mf]").forEach((b) => {
      b.onclick = () => { SFX.click(); renderMistakes(b.getAttribute("data-mf")); };
    });
    root.querySelectorAll("[data-del-m]").forEach((b) => {
      b.onclick = () => {
        SFX.click();
        delete S.mistakes[b.getAttribute("data-del-m")];
        saveState();
        showToast("已移出错题本");
        renderMistakes(filterCh);
      };
    });
  }

  // ---------- 极速大挑战（60秒 3颗心） ----------
  function startArcade() {
    stopArcadeTimer();
    view = "arcade";
    arcade = {
      timeLeft: 60,
      hearts: 3,
      score: 0,
      combo: 0,
      pool: shuffle(ALL_QS),
      poolIdx: 0,
      q: null,
      answered: false,
      chosen: -1,
      over: false,
      reason: "",
      timerId: null
    };
    nextArcadeQ();
    arcade.timerId = setInterval(() => {
      if (!arcade || arcade.over) return stopArcadeTimer();
      arcade.timeLeft--;
      const tEl = document.getElementById("arc-timer");
      if (tEl) tEl.textContent = "⏱ " + arcade.timeLeft + "s";
      if (arcade.timeLeft <= 0) {
        finishArcade("时间到！");
      }
    }, 1000);
  }

  function nextArcadeQ() {
    if (!arcade) return;
    if (arcade.poolIdx >= arcade.pool.length) {
      arcade.pool = shuffle(ALL_QS);
      arcade.poolIdx = 0;
    }
    arcade.q = prepareQuestion(arcade.pool[arcade.poolIdx++]);
    arcade.answered = false;
    arcade.chosen = -1;
    renderArcade();
  }

  function finishArcade(reason) {
    stopArcadeTimer();
    if (!arcade) return;
    arcade.over = true;
    arcade.reason = reason;
    const bonusStars = Math.floor(arcade.score / 3);
    if (bonusStars > 0) S.stars += bonusStars;
    if (arcade.score > S.arcadeBest) S.arcadeBest = arcade.score;
    if (arcade.score >= 8) grantBadge("arcade8");
    saveState();
    SFX.fanfare();
    if (arcade.score >= 5) burstConfetti(26);
    renderArcade();
  }

  function renderArcade() {
    const a = arcade;
    if (!a) return renderMenu();
    if (a.over) {
      const bonusStars = Math.floor(a.score / 3);
      root.innerHTML =
        header() +
        '<main class="arcade">' +
          '<section class="result-card">' +
            '<div style="display:flex;justify-content:center">' + mascotSvg(a.score >= 5 ? "cheer" : "idle", 90) + "</div>" +
            '<h2 style="margin:8px 0 4px;color:#1f5c45">⚡ 极速大挑战结束 · ' + esc(a.reason) + "</h2>" +
            '<div class="result-stats">' +
              '<div class="stat-box"><div class="stat-val">' + a.score + '</div><div class="stat-lbl">本局答对</div></div>' +
              '<div class="stat-box"><div class="stat-val">' + S.arcadeBest + '</div><div class="stat-lbl">历史最高</div></div>' +
              '<div class="stat-box"><div class="stat-val">+' + bonusStars + '⭐</div><div class="stat-lbl">奖励星星</div></div>' +
            "</div>" +
            '<div class="q-actions">' +
              '<button class="btn primary" id="btn-arc-again">⚡ 再战一局</button>' +
              '<button class="btn soft" data-go="menu">🏠 返回首页</button>' +
            "</div>" +
          "</section>" +
        "</main>";
      bindCommon();
      document.getElementById("btn-arc-again").onclick = () => { SFX.click(); startArcade(); };
      return;
    }

    const q = a.q;
    const letters = ["A", "B", "C", "D"];
    const heartsStr = "❤️".repeat(a.hearts) + "🤍".repeat(Math.max(0, 3 - a.hearts));

    root.innerHTML =
      header() +
      '<main class="arcade">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 退出</button>' +
          "<h2>⚡ 极速大挑战</h2>" +
          '<span style="font-size:12px;color:#6b7280">全书随机</span>' +
        "</div>" +
        '<div class="arcade-hud">' +
          '<span class="hud-timer" id="arc-timer">⏱ ' + a.timeLeft + "s</span>" +
          '<span class="hud-hearts">' + heartsStr + "</span>" +
          '<span class="hud-score">答对 ' + a.score + "</span>" +
        "</div>" +
        '<section class="qbox">' +
          '<div class="q-meta"><span class="q-tag">' + esc(q.tag) + '</span><span style="font-size:12px;color:#6b7280">' + (a.combo >= 2 ? "🔥 " + a.combo + "连击" : "全书总题库") + "</span></div>" +
          '<p class="q-stem">' + esc(q.q) + "</p>" +
          '<div class="opts">' +
            q.opts.map((opt, i) => {
              let cls = "opt";
              if (a.answered) {
                if (i === q.ans) cls += " correct";
                else if (i === a.chosen) cls += " wrong";
              }
              return '<button class="' + cls + '" data-aopt="' + i + '" ' + (a.answered ? "disabled" : "") + '><span class="opt-letter">' + letters[i] + "</span><span>" + esc(opt) + "</span></button>";
            }).join("") +
          "</div>" +
        "</section>" +
      "</main>";

    bindCommon();
    root.querySelectorAll("[data-aopt]").forEach((btn) => {
      btn.onclick = () => {
        if (a.answered || a.over) return;
        const chosen = Number(btn.getAttribute("data-aopt"));
        a.answered = true;
        a.chosen = chosen;
        if (chosen === q.ans) {
          a.score++;
          a.combo++;
          S.totalCorrect++;
          S.xp += 6;
          SFX.correct(a.combo);
          grantBadge("first_ok");
          if (a.combo >= 3) grantBadge("combo3");
          if (a.combo >= 5) grantBadge("combo5");
          saveState();
          renderArcade();
          setTimeout(() => { if (arcade && !arcade.over) nextArcadeQ(); }, 420);
        } else {
          a.combo = 0;
          a.hearts--;
          SFX.wrong();
          const prev = S.mistakes[q.id];
          S.mistakes[q.id] = { id: q.id, chId: q.chId, wrongCount: (prev ? prev.wrongCount : 0) + 1, lastWrong: Date.now() };
          saveState();
          renderArcade();
          setTimeout(() => {
            if (!arcade || arcade.over) return;
            if (arcade.hearts <= 0) finishArcade("爱心耗尽！");
            else nextArcadeQ();
          }, 680);
        }
      };
    });
  }

  // ---------- 装扮商店 & 勋章馆 ----------
  function renderShop() {
    stopArcadeTimer();
    view = "shop";

    const accHtml = ACCESSORIES.map((item) => {
      const owned = S.ownedAcc.includes(item.id);
      const equipped = S.equippedAcc.includes(item.id);
      return (
        '<div class="shop-card ' + (equipped ? "equipped" : "") + '">' +
          '<div class="shop-ico">' + item.ico + "</div>" +
          '<div class="shop-name">' + esc(item.name) + "</div>" +
          '<div class="shop-desc">' + esc(item.desc) + "</div>" +
          (owned
            ? '<button class="btn ' + (equipped ? "soft" : "primary") + ' sm" data-eq="' + item.id + '">' + (equipped ? "卸下装扮" : "立即穿戴") + "</button>"
            : '<button class="btn gold sm" data-buy="' + item.id + '">⭐ ' + item.cost + " 兑换</button>") +
        "</div>"
      );
    }).join("");

    const badgeHtml = BADGES.map((b) => {
      const unlocked = S.badges.includes(b.id);
      return (
        '<div class="b-card ' + (unlocked ? "" : "locked") + '">' +
          '<div class="b-ico">' + b.ico + "</div>" +
          '<div><div class="b-name">' + esc(b.name) + '</div><div class="b-desc">' + esc(b.desc) + "</div></div>" +
        "</div>"
      );
    }).join("");

    root.innerHTML =
      header() +
      '<main class="shop">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 首页</button>' +
          "<h2>🎀 墨宝装扮 & 勋章馆</h2>" +
          '<span class="pill stars">⭐ ' + S.stars + "</span>" +
        "</div>" +
        '<section class="hero" style="margin-bottom:14px">' +
          '<div class="mascot-wrap">' + mascotSvg("happy", 84) + "</div>" +
          '<div class="hero-info"><div class="hero-title">小熊猫墨宝试衣间</div><div class="speech">闯关攒星星，给我换上书生帽、智慧眼镜和状元金冠吧！</div></div>' +
        "</section>" +
        '<div class="sec-head"><h2>🛍️ 星星装扮商店</h2><span>共 6 款</span></div>' +
        '<div class="shop-grid">' + accHtml + "</div>" +
        '<div class="sec-head"><h2>🏅 语文成就勋章</h2><span>已解锁 ' + S.badges.length + "/" + BADGES.length + "</span></div>" +
        '<div class="badge-grid">' + badgeHtml + "</div>" +
      "</main>";

    bindCommon();
    root.querySelectorAll("[data-buy]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-buy");
        const item = ACCESSORIES.find((x) => x.id === id);
        if (!item) return;
        if (S.stars < item.cost) {
          SFX.wrong();
          showToast("星星还不够哦，快去闯关赚星星！");
          return;
        }
        S.stars -= item.cost;
        S.ownedAcc.push(id);
        S.equippedAcc.push(id);
        saveState();
        SFX.coin();
        burstConfetti(18);
        showToast("🎉 成功兑换并穿戴：" + item.name);
        renderShop();
      };
    });
    root.querySelectorAll("[data-eq]").forEach((btn) => {
      btn.onclick = () => {
        SFX.click();
        const id = btn.getAttribute("data-eq");
        if (S.equippedAcc.includes(id)) {
          S.equippedAcc = S.equippedAcc.filter((x) => x !== id);
        } else {
          S.equippedAcc.push(id);
        }
        saveState();
        renderShop();
      };
    });
  }

  // ---------- Android 实体返回键 Hook ----------
  function handleBack() {
    if (view === "menu") return "menu";
    stopArcadeTimer();
    renderMenu();
    return "went";
  }
  window.__chineseBack = handleBack;
  window.__mathBack = handleBack;

  // 启动首页
  renderMenu();
})();
