(function () {
  "use strict";

  const C = window.CHAPTERS || [];
  const KEY = "chinese_learn_g5_state_v1";
  const QMAP = {};
  const ALL_QS = [];

  C.forEach((ch) => {
    (ch.questions || []).forEach((q) => {
      if (!q.type) q.type = "choice";
      const enriched = Object.assign({ chId: ch.id, chNum: ch.num, chTitle: ch.title }, q);
      QMAP[q.id] = enriched;
      ALL_QS.push(enriched);
    });
  });

  const QTYPES = {
    all: { name: "全部题型", ico: "🎯", cls: "type-all" },
    choice: { name: "选择题", ico: "🅰️", cls: "type-choice" },
    fill: { name: "填空题", ico: "✏️", cls: "type-fill" },
    reading: { name: "阅读理解", ico: "📖", cls: "type-reading" },
    short: { name: "简答题", ico: "💬", cls: "type-short" },
    dictation: { name: "默写题", ico: "📝", cls: "type-dictation" }
  };

  const LEVELS = [
    { lv: 1, name: "启蒙小书童", minXp: 0 },
    { lv: 2, name: "识字小能手", minXp: 60 },
    { lv: 3, name: "诗词小秀才", minXp: 150 },
    { lv: 4, name: "词语小举人", minXp: 280 },
    { lv: 5, name: "博学小状元", minXp: 450 },
    { lv: 6, name: "语文大探险家", minXp: 650 }
  ];

  const ACCESSORIES = [
    { id: "scholar_hat", name: "书生小帽", ico: "🎓", cost: 6, desc: "朱红书童帽，满满书卷气" },
    { id: "bamboo_leaf", name: "翠竹新芽", ico: "🎋", cost: 8, desc: "清新竹叶戴头上，灵感不断" },
    { id: "glasses", name: "智慧眼镜", ico: "👓", cost: 10, desc: "金色圆框眼镜，火眼金睛辨错字" },
    { id: "red_scarf", name: "朱砂围巾", ico: "🧣", cost: 12, desc: "温暖中国红围巾，元气满满" },
    { id: "crown", name: "状元金冠", ico: "👑", cost: 18, desc: "闪耀状元金冠，独占鳌头" },
    { id: "cape", name: "诗仙披风", ico: "🦸", cost: 24, desc: "青竹侠客披风，出口成章" }
  ];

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

  function defaultState() {
    return {
      xp: 0,
      stars: 0,
      muted: false,
      bestStars: {},
      bestAcc: {},
      cleared: {},
      lastRoundIds: {},
      mistakes: {},
      slayedCount: 0,
      totalCorrect: 0,
      maxCombo: 0,
      arcadeBest: 0,
      ownedAcc: [],
      equippedAcc: [],
      badges: [],
      lastTypeFilter: "all"
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const merged = Object.assign(defaultState(), parsed || {});
      merged.bestStars = merged.bestStars || {};
      merged.bestAcc = merged.bestAcc || {};
      merged.cleared = merged.cleared || {};
      merged.lastRoundIds = merged.lastRoundIds || {};
      merged.mistakes = merged.mistakes || {};
      merged.ownedAcc = Array.isArray(merged.ownedAcc) ? merged.ownedAcc : [];
      merged.equippedAcc = Array.isArray(merged.equippedAcc) ? merged.equippedAcc : [];
      merged.badges = Array.isArray(merged.badges) ? merged.badges : [];
      return merged;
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

  function showToast(text) {
    document.querySelectorAll(".float-toast").forEach((t) => t.remove());
    const el = document.createElement("div");
    el.className = "float-toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1180);
  }

  function burstConfetti(count = 24) {
    const colors = ["#c84b31", "#e0912a", "#2f4a8a", "#3b82f6", "#a855f7", "#f59e0b"];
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

  function mascotSvg(mood = "idle", size = 76) {
    const eq = S.equippedAcc || [];
    const has = (id) => eq.includes(id);
    const animCls = mood === "happy" || mood === "cheer" ? "bounce" : mood === "oops" ? "shake" : "";

    const cape = has("cape")
      ? '<path d="M20 78 Q50 98 80 78 L88 96 Q50 106 12 96 Z" fill="#2f4a8a" stroke="#1c315c" stroke-width="2"/>'
      : "";
    const scarf = has("red_scarf")
      ? '<path d="M28 76 Q50 88 72 76 L74 86 Q50 96 26 86 Z" fill="#c84b31"/><rect x="56" y="81" width="10" height="16" rx="4" fill="#b03a23"/>'
      : "";
    const hat = has("scholar_hat")
      ? '<polygon points="26,26 50,8 74,26 50,34" fill="#c84b31" stroke="#8c261c" stroke-width="2"/><circle cx="50" cy="10" r="4.5" fill="#f5c542"/>'
      : "";
    const bamboo = has("bamboo_leaf")
      ? '<path d="M50 22 Q57 6 70 8 Q61 20 50 22 Z" fill="#2d9d6a"/><path d="M50 22 Q41 8 32 12 Q42 22 50 22 Z" fill="#46b881"/>'
      : "";
    const crown = has("crown")
      ? '<polygon points="32,26 37,11 45,19 50,6 55,19 64,11 68,26" fill="#f5b82e" stroke="#b4690e" stroke-width="2"/><circle cx="50" cy="17" r="2.5" fill="#c84b31"/>'
      : "";
    const glasses = has("glasses")
      ? '<circle cx="37" cy="50" r="9.5" fill="rgba(255,255,255,0.22)" stroke="#d9822b" stroke-width="2.4"/><circle cx="63" cy="50" r="9.5" fill="rgba(255,255,255,0.22)" stroke="#d9822b" stroke-width="2.4"/><line x1="46.5" y1="50" x2="53.5" y2="50" stroke="#d9822b" stroke-width="2.4"/>'
      : "";

    let eyes =
      '<path d="M32 51 Q37 45 42 51" fill="none" stroke="#5a3b1a" stroke-width="2.8" stroke-linecap="round"/>' +
      '<path d="M58 51 Q63 45 68 51" fill="none" stroke="#5a3b1a" stroke-width="2.8" stroke-linecap="round"/>';
    let mouth = '<path d="M40 64 Q50 73 60 64" fill="none" stroke="#5a3b1a" stroke-width="2.6" stroke-linecap="round"/>';
    let extra = "";

    if (mood === "happy" || mood === "cheer") {
      eyes =
        '<path d="M31 52 Q37 44 43 52" fill="none" stroke="#5a3b1a" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M57 52 Q63 44 69 52" fill="none" stroke="#5a3b1a" stroke-width="3" stroke-linecap="round"/>';
      mouth = '<path d="M38 63 Q50 78 62 63 Z" fill="#e86b5c" stroke="#5a3b1a" stroke-width="2"/>';
    } else if (mood === "think") {
      eyes =
        '<circle cx="37" cy="49" r="3.3" fill="#5a3b1a"/>' +
        '<circle cx="63" cy="47" r="3.3" fill="#5a3b1a"/>';
      mouth = '<circle cx="52" cy="66" r="2.7" fill="#5a3b1a"/>';
      extra =
        '<path d="M72 32 Q78 26 82 32" fill="none" stroke="#d4a24a" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="84" cy="26" r="2.1" fill="#f5c542"/>';
    } else if (mood === "oops") {
      eyes =
        '<path d="M33 50 m-4.2 0 a4.2 4.2 0 1 1 8.4 0 a2.8 2.8 0 1 1 -5.6 0" fill="none" stroke="#5a3b1a" stroke-width="2.1" stroke-linecap="round"/>' +
        '<path d="M67 50 m-4.2 0 a4.2 4.2 0 1 1 8.4 0 a2.8 2.8 0 1 1 -5.6 0" fill="none" stroke="#5a3b1a" stroke-width="2.1" stroke-linecap="round"/>';
      mouth = '<path d="M42 66 Q50 72 58 66" fill="none" stroke="#5a3b1a" stroke-width="2.4" stroke-linecap="round"/>';
      extra = '<path d="M74 40 Q78 46 74 50" fill="none" stroke="#7eb6d9" stroke-width="2" stroke-linecap="round"/>';
    }

    return (
      '<svg class="mascot-svg ' + animCls + '" viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true">' +
      cape +
      '<circle cx="50" cy="56" r="31" fill="#ffe08a" stroke="#e0b14a" stroke-width="2.6"/>' +
      '<ellipse cx="41" cy="44" rx="13" ry="7.5" fill="#fff4c8" opacity="0.55"/>' +
      eyes +
      extra +
      '<ellipse cx="32" cy="61" rx="6.2" ry="3.6" fill="#ff9b8a" opacity="0.72"/>' +
      '<ellipse cx="68" cy="61" rx="6.2" ry="3.6" fill="#ff9b8a" opacity="0.72"/>' +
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

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(str) {
    return esc(str).replace(/\[\[([^\[\]]+?)\]\]/g, function (_, word) {
      return '<span class="dot-word">' + Array.from(word).map(function (ch) {
        return '<span class="dot-char">' + ch + "</span>";
      }).join("") + "</span>";
    });
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function qType(q) { return (q && q.type) || "choice"; }

  function typeBadge(type) {
    const meta = QTYPES[type] || QTYPES.choice;
    return '<span class="type-badge ' + meta.cls + '">' + meta.ico + " " + meta.name + "</span>";
  }

  function toHalfWidth(str) {
    return String(str || "").replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, " ");
  }

  function normalizeAnswer(str, stripPunct) {
    let s = toHalfWidth(String(str || "")).trim().toLowerCase();
    s = s.replace(/\s+/g, "");
    s = s.replace(/[“”"']/g, "").replace(/[‘’]/g, "");
    if (stripPunct) {
      s = s.replace(/[，。！？；：、,.!?;:·…—\-～~（）()《》〈〉【】\[\]]/g, "");
    } else {
      s = s.replace(/,/g, "，").replace(/\./g, "。").replace(/!/g, "！").replace(/\?/g, "？")
        .replace(/:/g, "：").replace(/;/g, "；");
    }
    return s;
  }

  function answersMatch(user, accepted, loosePunct) {
    const u = normalizeAnswer(user, loosePunct);
    if (!u) return false;
    return (accepted || []).some((a) => normalizeAnswer(a, loosePunct) === u);
  }

  function gradeFill(q, values) {
    const blanks = q.blanks || [];
    const details = blanks.map((b, i) => {
      const val = (values && values[i]) || "";
      const ok = answersMatch(val, b.answers || [], true);
      return { ok, user: val, expect: (b.answers && b.answers[0]) || "" };
    });
    return { ok: details.length > 0 && details.every((d) => d.ok), details };
  }

  function gradeShort(q, text) {
    const raw = String(text || "").trim();
    const hits = [];
    const misses = [];
    (q.keywords || []).forEach((kw) => {
      const ok = (kw.any || []).some((k) => raw.indexOf(k) !== -1);
      (ok ? hits : misses).push(kw.label || "要点");
    });
    const need = q.minHits || Math.max(1, Math.ceil((q.keywords || []).length * 0.5));
    const longEnough = raw.length >= (q.minChars || 6);
    return { ok: longEnough && hits.length >= need, hits, misses, chars: raw.length, need };
  }

  function stripForDictation(str) {
    return normalizeAnswer(str, true);
  }

  function hanCount(str) {
    return (String(str || "").match(/[\u4e00-\u9fff]/g) || []).length;
  }

  function dictationSentenceCount(str) {
    const parts = String(str || "").split(/[。！？]/).map((s) => s.trim()).filter(Boolean);
    return Math.max(parts.length, 1);
  }

  function dictationFullText(q) {
    if (q && q.full) return q.full;
    return String((q && q.lead) || "") + String((q && q.answer) || "");
  }

  function renderDictationGuide(q) {
    const lead = (q && q.lead) || "";
    const needHan = hanCount((q && q.answer) || "");
    const needSent = dictationSentenceCount((q && q.answer) || "");
    const source = q && q.prompt
      ? '<div class="dict-source"><span class="dict-kicker">出处 / 要求</span><div class="dict-source-text">' + esc(q.prompt) + "</div></div>"
      : "";
    if (!lead) {
      return source + (q && q.prompt ? "" : "");
    }
    return source +
      '<div class="dict-lead-box">' +
        '<div class="dict-kicker">引子 · 已给出的小半句</div>' +
        '<div class="dict-lead-text">' + esc(lead) + '<span class="dict-blank" aria-hidden="true">________</span></div>' +
        '<div class="dict-need">请接着默写后面的大部分内容 · 约 ' + needHan + " 字" +
          (needSent > 1 ? " · " + needSent + " 句" : "") +
          "。如果把前面的引子一起写上，也会按正确来判。</div>" +
      "</div>";
  }

  function gradeDictationAnswer(user, q) {
    const lead = (q && q.lead) || "";
    const answer = (q && q.answer) || "";
    const full = dictationFullText(q);
    const u = stripForDictation(user);
    const a = stripForDictation(answer);
    const f = stripForDictation(full);
    const l = stripForDictation(lead);
    if (u && a && u === a) return diffDictation(user, answer);
    if (u && f && u === f) return diffDictation(user, full);
    if (l && u.indexOf(l) === 0) return diffDictation(user, full);
    return diffDictation(user, answer);
  }

  function diffDictation(user, standard) {
    const u = stripForDictation(user);
    const s = stripForDictation(standard);
    const n = u.length;
    const m = s.length;
    const dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
    for (let i = 0; i <= n; i++) dp[i][0] = i;
    for (let j = 0; j <= m; j++) dp[0][j] = j;
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const cost = u[i - 1] === s[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    const ops = [];
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && u[i - 1] === s[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
        ops.push({ t: "ok", ch: u[i - 1] });
        i--; j--;
      } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
        ops.push({ t: "bad", ch: u[i - 1], expect: s[j - 1] });
        i--; j--;
      } else if (j > 0 && dp[i][j] === dp[i][j - 1] + 1) {
        ops.push({ t: "miss", ch: s[j - 1] });
        j--;
      } else {
        ops.push({ t: "extra", ch: u[i - 1] });
        i--;
      }
    }
    ops.reverse();
    const ok = u.length > 0 && u === s;
    return { ok, ops, userPlain: u, stdPlain: s };
  }

  function gradeChoice(q, chosen) {
    return { ok: chosen === q.ans, chosen };
  }

  function prepareQuestion(q) {
    const type = qType(q);
    const base = Object.assign({}, q, {
      raw: q,
      type,
      id: q.id,
      chId: q.chId,
      tag: q.tag || "语文闯关",
      hint: q.hint,
      explain: q.explain
    });
    if (type === "choice") {
      const indexed = (q.opts || []).map((text, idx) => ({ text, isRight: idx === q.ans }));
      const mixed = q.keepOrder ? indexed : shuffle(indexed);
      base.opts = mixed.map((o) => o.text);
      base.ans = mixed.findIndex((o) => o.isRight);
    }
    if (type === "reading") {
      base.items = (q.items || []).map((it, idx) => prepareQuestion(Object.assign({
        id: (q.id || "r") + "_s" + idx,
        chId: q.chId
      }, it, { type: it.type || "choice" })));
    }
    return base;
  }

  function questionsOfType(ch, type) {
    return (ch.questions || []).filter((q) => qType(q) === type);
  }

  const TOPICS = {
    words: { name: "字词", ico: "🔤", match: (tag) => /字词|多音字|形近字|词义语境|同音|看拼音|语境/.test(tag) },
    usage: { name: "词句段运用", ico: "🧩", match: (tag) => tag === "词句段运用" },
    transform: { name: "句型转换", ico: "🔁", match: (tag) => tag === "句型转换" },
    sick: { name: "病句修改", ico: "🛠️", match: (tag) => /病句/.test(tag) },
    oral: { name: "口语交际", ico: "🗣️", match: (tag) => /口语/.test(tag) }
  };

  function questionsOfTopic(topicId) {
    const topic = TOPICS[topicId];
    if (!topic) return [];
    return ALL_QS.filter((q) => topic.match(q.tag || "") && qType(q) !== "reading" && qType(q) !== "dictation");
  }

  function typeCounts(ch) {
    const counts = { choice: 0, fill: 0, reading: 0, short: 0, dictation: 0 };
    (ch.questions || []).forEach((q) => { counts[qType(q)] = (counts[qType(q)] || 0) + 1; });
    return counts;
  }

  function pickAvoiding(pool, n, prevSet) {
    const fresh = shuffle(pool.filter((q) => !prevSet.has(q.id)));
    const seen = shuffle(pool.filter((q) => prevSet.has(q.id)));
    return fresh.concat(seen).slice(0, n);
  }

  function drawChapterRound(ch, typeFilter) {
    const filter = typeFilter || "all";
    const prev = new Set(S.lastRoundIds[ch.id] || []);
    let picked = [];
    if (filter !== "all") {
      const pool = questionsOfType(ch, filter);
      const count = Math.min(ch.roundSize || 8, pool.length);
      picked = pickAvoiding(pool, count, prev);
    } else {
      const quotas = ch.id === "rev"
        ? { choice: 2, fill: 2, reading: 2, short: 2, dictation: 2 }
        : { choice: 2, fill: 2, reading: 1, short: 1, dictation: 2 };
      const used = new Set();
      ["choice", "fill", "reading", "short", "dictation"].forEach((t) => {
        const pool = questionsOfType(ch, t).filter((q) => !used.has(q.id));
        pickAvoiding(pool, quotas[t] || 0, prev).forEach((q) => {
          picked.push(q);
          used.add(q.id);
        });
      });
      const need = Math.min(ch.roundSize || 8, ch.questions.length);
      if (picked.length < need) {
        pickAvoiding(ch.questions.filter((q) => !used.has(q.id)), need - picked.length, prev).forEach((q) => picked.push(q));
      }
      picked = shuffle(picked).slice(0, need);
    }
    S.lastRoundIds[ch.id] = picked.map((q) => q.id);
    S.lastTypeFilter = filter;
    saveState();
    return picked.map((q) => prepareQuestion(Object.assign({ chId: ch.id }, q)));
  }

  function isArcadeFriendly(q) {
    const t = qType(q);
    if (t === "choice") return true;
    if (t === "fill") {
      if (q.arcade) return true;
      const blanks = q.blanks || [];
      if (blanks.length !== 1) return false;
      const ans = ((blanks[0].answers || [])[0] || "").replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "");
      return ans.length > 0 && ans.length <= 8;
    }
    if (t === "dictation") {
      if (q.arcade || q.fast) return true;
      const ans = stripForDictation(q.answer || "");
      return ans.length > 0 && ans.length <= 16;
    }
    return false;
  }

  function arcadePool() {
    return ALL_QS.filter(isArcadeFriendly);
  }

  function starsText(n) {
    let s = "";
    for (let i = 0; i < 3; i++) s += i < n ? "⭐" : "☆";
    return s;
  }

  function chById(id) { return C.find((c) => c.id === id); }

  function correctAnswerText(q) {
    const t = qType(q);
    if (t === "choice") return (q.opts && q.opts[q.ans]) || "";
    if (t === "fill") return (q.blanks || []).map((b) => (b.answers && b.answers[0]) || "").join(" / ");
    if (t === "short") return q.sample || "见参考范例";
    if (t === "dictation") return dictationFullText(q) || q.answer || "";
    if (t === "reading") {
      return (q.items || []).map((it, i) => (i + 1) + ". " + correctAnswerText(it)).join("；");
    }
    return "";
  }

  const CIRCLED_NOS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";

  function paraLabel(idx) {
    return CIRCLED_NOS.charAt(idx) || String(idx + 1);
  }

  function materialPlainText(mat) {
    if (!mat) return "";
    if (mat.type === "table") {
      const head = (mat.headers || []).join("");
      const rows = (mat.rows || []).map((row) => (row || []).join("")).join("");
      return String(mat.title || "") + head + rows + String(mat.note || "");
    }
    return String(mat.title || "") + ((mat.paras || []).join("") || String(mat.text || ""));
  }

  function passageParas(passage) {
    if (!passage) return [];
    if (passage.materials && passage.materials.length) {
      return passage.materials.map(materialPlainText).filter(Boolean);
    }
    if (passage.paras && passage.paras.length) return passage.paras;
    const text = String(passage.text || "").trim();
    if (!text) return [];
    const byNl = text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (byNl.length > 1) return byNl;
    const parts = text.match(/[^。]+。?/g) || [text];
    return parts.map((s) => s.trim()).filter(Boolean);
  }

  function isUsagePractice(q) {
    return !!(q && q.tag === "词句段运用" && qType(q) === "short");
  }

  function renderUsageGuide(q) {
    if (!isUsagePractice(q)) return "";
    const goal = q.goal || "紧扣本单元语文园地“词句段运用”，把学到的写法用到自己的表达中。";
    const tips = q.tips || q.hint || "先读清要求，再写完整的句子或一段话，不要只填一个词。";
    return (
      '<div class="usage-guide">' +
        '<div class="usage-goal"><strong>🎯 单元练笔目标</strong><p>' + fmt(goal) + "</p></div>" +
        '<div class="usage-tips"><strong>📝 审题与写作小贴士</strong><p>' + fmt(tips) + "</p></div>" +
      "</div>"
    );
  }

  function renderMaterialBlock(mat) {
    const label = esc(mat.label || "材料");
    const title = mat.title ? "<strong>" + fmt(mat.title) + "</strong>" : "";
    let body = "";
    if (mat.type === "table") {
      const headers = mat.headers || [];
      const rows = mat.rows || [];
      body =
        '<div class="mat-table-wrap"><table class="mat-table">' +
          (headers.length
            ? "<thead><tr>" + headers.map((h) => "<th>" + fmt(h) + "</th>").join("") + "</tr></thead>"
            : "") +
          "<tbody>" +
            rows.map((row) => "<tr>" + (row || []).map((cell) => "<td>" + fmt(cell) + "</td>").join("") + "</tr>").join("") +
          "</tbody>" +
        "</table></div>" +
        (mat.note ? '<p class="mat-note">' + fmt(mat.note) + "</p>" : "");
    } else {
      const paras = (mat.paras && mat.paras.length) ? mat.paras : [String(mat.text || "")];
      body = paras.map((p) => "<p>" + fmt(p) + "</p>").join("");
    }
    return (
      '<section class="mat-card">' +
        '<div class="mat-head"><span class="mat-label">' + label + "</span>" + title + "</div>" +
        '<div class="mat-body">' + body + "</div>" +
      "</section>"
    );
  }

  function renderPassageBody(passage) {
    if (!passage) return '<div class="read-body"><p>暂无短文。</p></div>';
    const notes = passage.notes && passage.notes.length
      ? '<div class="read-notes"><strong>注释</strong><ul>' + passage.notes.map((n) => "<li>" + fmt(n) + "</li>").join("") + "</ul></div>"
      : "";
    if (passage.materials && passage.materials.length) {
      return '<div class="read-body materials-body">' + passage.materials.map(renderMaterialBlock).join("") + notes + "</div>";
    }
    const paras = passageParas(passage);
    return (
      '<div class="read-body">' +
        paras.map((p, i) => '<p><span class="para-no" title="第' + (i + 1) + '自然段">' + paraLabel(i) + "</span>" + fmt(p) + "</p>").join("") +
        notes +
      "</div>"
    );
  }

  const root = document.getElementById("app");
  let view = "menu";
  let curChId = null;
  let round = null;
  let arcade = null;
  let lastPracticeKey = "";
  let mistakeFilter = "all";
  let pendingTypeFilter = "all";

  function stopArcadeTimer() {
    if (arcade && arcade.timerId) {
      clearInterval(arcade.timerId);
      arcade.timerId = null;
    }
  }

  function header() {
    const lv = getLevel(S.xp);
    return (
      '<header class="top">' +
        '<div class="brand" data-go="menu"><span class="brand-seal">语</span><span class="brand-text">语文乐园</span></div>' +
        '<nav class="grade-switch" aria-label="年级切换">' +
          '<a class="gs-link" href="../" title="三年级上册"><span class="gs-full">三年级上册</span><span class="gs-short">三上</span></a>' +
          '<a class="gs-link on" href="./" title="五年级上册"><span class="gs-full">五年级上册</span><span class="gs-short">五上</span></a>' +
        "</nav>" +
        '<div class="top-stats">' +
          '<span class="pill lv">Lv.' + lv.cur.lv + ' <span class="lv-name">' + lv.cur.name + "</span></span>" +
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


  const DAILY_KEY = "chinese_learn_g5_daily_v1";
  const AREA_META = {
    words: { name: "字词", kind: "topic", topicId: "words" },
    usage: { name: "词句段运用", kind: "topic", topicId: "usage" },
    transform: { name: "句型转换", kind: "topic", topicId: "transform" },
    sick: { name: "病句修改", kind: "topic", topicId: "sick" },
    oral: { name: "口语交际", kind: "topic", topicId: "oral" },
    reading: { name: "阅读理解", kind: "type", typeId: "reading" },
    dictation: { name: "默写", kind: "type", typeId: "dictation" },
    choice: { name: "选择", kind: "type", typeId: "choice" },
    fill: { name: "填空", kind: "type", typeId: "fill" },
    short: { name: "简答", kind: "type", typeId: "short" }
  };
  const AREA_ADVICE = {
    words: "把今天错过的多音字、形近字各抄两遍，每个字组两个词语，晚上合上本子再默写一遍。",
    usage: "回到课文原句，先圈出关键词，再口头说一遍这个词或句子为什么要这样用。",
    transform: "先找出原句主干，再按把字句、被字句或反问句的规则一步步改，改完读一遍是否通顺。",
    sick: "先判断病因是成分残缺、搭配不当、重复还是前后矛盾，改完再读，确认意思没有变。",
    oral: "按“先打招呼、再说清事情、最后礼貌结束”对着家人完整说一遍，请对方提一个追问。",
    reading: "先读题目，再回短文找出原句，用笔标出答题依据，不要只凭印象选择。",
    dictation: "先看引子回忆后文，把易错字单独写三遍，再整段默写，写完对照原文圈出错字。",
    choice: "把每个选项和题干逐条对照，先排除明显不符的，再比较剩下两项的差别。",
    fill: "先把整句读完整再填空，填好后连起来读一遍，确认词语和句子都通顺。",
    short: "按“先说观点、再引课文依据、最后用自己的话收束”三步来写，至少写满两个要点。"
  };

  function localDateKey(d) {
    const dt = d || new Date();
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }

  function emptyBucket() {
    return { total: 0, correct: 0, wrong: 0 };
  }

  function emptyDay() {
    return { total: 0, correct: 0, wrong: 0, maxCombo: 0, stars: 0, types: {}, topics: {}, chapters: {} };
  }

  function loadDaily() {
    try {
      const raw = localStorage.getItem(DAILY_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function pruneDaily(store) {
    const keys = Object.keys(store).sort();
    while (keys.length > 7) delete store[keys.shift()];
    return store;
  }

  function saveDaily(store) {
    try { localStorage.setItem(DAILY_KEY, JSON.stringify(pruneDaily(store))); } catch {}
  }

  function bumpBucket(map, key, ok) {
    if (!key) return;
    const b = map[key] || emptyBucket();
    b.total += 1;
    if (ok) b.correct += 1;
    else b.wrong += 1;
    map[key] = b;
  }

  function topicKeysOf(q) {
    const keys = [];
    const type = qType(q);
    const tag = (q && q.tag) || "";
    if (AREA_META[type]) keys.push(type);
    Object.keys(TOPICS).forEach((id) => {
      if (TOPICS[id].match(tag) && type !== "reading" && type !== "dictation") keys.push(id);
    });
    return keys;
  }

  function todayRecord() {
    const store = loadDaily();
    const key = localDateKey();
    return Object.assign(emptyDay(), store[key] || {});
  }

  function recordDailyAnswer(q, ok, combo) {
    if (!q) return;
    const store = loadDaily();
    const key = localDateKey();
    const day = Object.assign(emptyDay(), store[key] || {});
    day.types = day.types || {};
    day.topics = day.topics || {};
    day.chapters = day.chapters || {};
    day.total += 1;
    if (ok) day.correct += 1;
    else day.wrong += 1;
    if ((combo || 0) > (day.maxCombo || 0)) day.maxCombo = combo || 0;
    bumpBucket(day.types, qType(q), ok);
    topicKeysOf(q).forEach((k) => bumpBucket(day.topics, k, ok));
    bumpBucket(day.chapters, q.chId || "rev", ok);
    store[key] = day;
    saveDaily(store);
  }

  function recordDailyStars(n) {
    if (!n) return;
    const store = loadDaily();
    const key = localDateKey();
    const day = Object.assign(emptyDay(), store[key] || {});
    day.stars = (day.stars || 0) + n;
    store[key] = day;
    saveDaily(store);
  }

  function adjustDailySelfEval(q) {
    const store = loadDaily();
    const key = localDateKey();
    const day = store[key];
    if (!day || !day.wrong) return;
    day.wrong -= 1;
    day.correct += 1;
    function fix(map, k) {
      const b = map && map[k];
      if (!b || !b.wrong) return;
      b.wrong -= 1;
      b.correct += 1;
    }
    fix(day.types, qType(q));
    topicKeysOf(q).forEach((k) => fix(day.topics, k));
    fix(day.chapters, q.chId || "rev");
    store[key] = day;
    saveDaily(store);
  }

  function areaStats(day) {
    const rows = [];
    Object.keys(AREA_META).forEach((id) => {
      const b = (day.topics && day.topics[id]) || (day.types && day.types[id]);
      if (!b || !b.total) return;
      rows.push({
        id: id,
        name: AREA_META[id].name,
        total: b.total,
        correct: b.correct,
        wrong: b.wrong,
        acc: Math.round((b.correct / b.total) * 100)
      });
    });
    C.forEach((ch) => {
      const b = day.chapters && day.chapters[ch.id];
      if (!b || !b.total) return;
      rows.push({
        id: "ch:" + ch.id,
        name: ch.num + " " + ch.title,
        total: b.total,
        correct: b.correct,
        wrong: b.wrong,
        acc: Math.round((b.correct / b.total) * 100),
        chId: ch.id
      });
    });
    return rows;
  }

  function pickStrong(rows) {
    return rows
      .filter((r) => r.total >= 1 && (r.acc === 100 || (r.total >= 2 && r.acc >= 80)))
      .sort((a, b) => b.acc - a.acc || b.total - a.total)
      .slice(0, 3);
  }

  function pickWeak(rows) {
    return rows
      .filter((r) => r.wrong > 0 && (r.acc < 80 || r.wrong >= 2))
      .sort((a, b) => a.acc - b.acc || b.wrong - a.wrong)
      .slice(0, 3);
  }

  function adviceFor(row) {
    if (!row) return "今天先完成一轮闯关，做完就能看到更具体的复习建议。";
    if (row.chId) return "回到「" + row.name + "」先看知识卡，再专练这个单元里今天错过的题型，每题都对照解析说出理由。";
    return AREA_ADVICE[row.id] || "把今天的错题再做一遍，对照解析说出为什么这样选。";
  }

  function closeDailyModal() {
    const mask = document.getElementById("daily-mask");
    if (mask) mask.remove();
  }

  function practiceWeakArea(row) {
    closeDailyModal();
    if (!row) {
      const next = C.find((ch) => !(S.cleared[ch.id] > 0)) || C[0];
      if (next) startChapterRound(next.id, "all");
      return;
    }
    if (row.chId) {
      startChapterRound(row.chId, "all");
      return;
    }
    const meta = AREA_META[row.id];
    if (meta && meta.topicId) {
      startTopicRound(meta.topicId);
      return;
    }
    if (meta && meta.typeId) {
      startChapterRound("rev", meta.typeId);
      return;
    }
    startChapterRound("rev", "all");
  }

  function showDailyFeedback() {
    closeDailyModal();
    const day = todayRecord();
    const rows = areaStats(day);
    const strong = pickStrong(rows);
    const weak = pickWeak(rows);
    const acc = day.total ? Math.round((day.correct / day.total) * 100) : 0;
    const allRight = day.total > 0 && day.wrong === 0;
    const nextCh = C.find((ch) => !(S.cleared[ch.id] > 0));

    let overview;
    if (!day.total) {
      overview = "今天还没有答题记录。先挑一个单元闯关，或者做一组专项练习，做完就能看到专属于你的反馈。";
    } else {
      overview = "今天做了 " + day.total + " 题，答对 " + day.correct + " 题，正确率 " + acc + "%。" +
        (day.maxCombo ? "最高连对 " + day.maxCombo + " 题。" : "") +
        (day.stars ? "今日获得 " + day.stars + " 颗星。" : "");
    }

    let strongHtml;
    if (!day.total) {
      strongHtml = "先完成几道题，优势会自动出现在这里。你可以从字词或阅读开始热热身。";
    } else if (strong.length) {
      strongHtml = strong.map((r) => "「" + r.name + "」正确率 " + r.acc + "%（" + r.correct + "/" + r.total + "）").join("；") +
        "。这些地方掌握得很扎实，继续保持这种认真读题的劲头！";
    } else {
      strongHtml = "今天已经动手练习了，这本身就很棒。把会做的题再讲给自己听一遍，优势会越来越明显。";
    }

    let weakHtml;
    let adviceHtml;
    if (!day.total) {
      weakHtml = "今天还没有暴露弱项。先做一轮题，系统才能帮你找出需要加强的地方。";
      adviceHtml = "建议先完成一轮综合闯关，或去极速挑战热身。做完后回到这里，就能看到针对性建议。";
    } else if (allRight) {
      weakHtml = "今天零失误，全部答对！这是非常出色的表现。";
      adviceHtml = nextCh
        ? "可以挑战尚未通关的「" + nextCh.num + " " + nextCh.title + "」，或者去极速挑战检验速度和准确率。"
        : "各单元都已通关，可以去极速挑战刷新纪录，或把错题本再清一遍巩固记忆。";
    } else if (weak.length) {
      weakHtml = weak.map((r) => "「" + r.name + "」错了 " + r.wrong + " 题，正确率 " + r.acc + "%").join("；") + "。这些地方值得今晚再练一练。";
      adviceHtml = weak.map((r) => adviceFor(r)).join("");
    } else {
      weakHtml = "今天有少量失误，但还没有特别集中的弱项。把错题订正清楚，就能稳住正确率。";
      adviceHtml = "打开错题本，把今天错过的题再做一遍，对照解析说出正确理由。";
    }

    const weakTarget = weak[0] || null;
    const mask = document.createElement("div");
    mask.className = "daily-mask";
    mask.id = "daily-mask";
    mask.innerHTML =
      '<div class="daily-modal" role="dialog" aria-modal="true" aria-labelledby="daily-title">' +
        '<button type="button" class="daily-close" id="btn-daily-close" aria-label="关闭今日学习反馈">关闭</button>' +
        '<h2 id="daily-title">📊 今日学习反馈</h2>' +
        '<section class="daily-block"><h3>今日概况</h3><p>' + esc(overview) + "</p></section>" +
        '<section class="daily-block"><h3>🌟 优势在哪</h3><p>' + esc(strongHtml) + "</p></section>" +
        '<section class="daily-block"><h3>🔍 弱项在哪</h3><p>' + esc(weakHtml) + "</p></section>" +
        '<section class="daily-block"><h3>💪 应该怎么加强</h3><p>' + esc(adviceHtml) + "</p></section>" +
        '<div class="daily-actions">' +
          '<button type="button" class="btn primary" id="btn-daily-weak">' + (allRight ? (nextCh ? "去挑战未通关章节" : "去极速挑战") : "去练薄弱专项") + "</button>" +
          '<button type="button" class="btn warm" id="btn-daily-mistakes">去错题本巩固</button>' +
          '<button type="button" class="btn soft" id="btn-daily-close2">关闭，继续查看成绩</button>' +
        "</div>" +
      "</div>";
    document.body.appendChild(mask);

    mask.addEventListener("click", (ev) => {
      if (ev.target === mask) closeDailyModal();
    });
    document.getElementById("btn-daily-close").onclick = () => { SFX.click(); closeDailyModal(); };
    document.getElementById("btn-daily-close2").onclick = () => { SFX.click(); closeDailyModal(); };
    document.getElementById("btn-daily-mistakes").onclick = () => {
      SFX.click();
      closeDailyModal();
      renderMistakes("all");
    };
    document.getElementById("btn-daily-weak").onclick = () => {
      SFX.click();
      if (allRight && !nextCh) {
        closeDailyModal();
        startArcade();
        return;
      }
      if (allRight && nextCh) {
        closeDailyModal();
        startChapterRound(nextCh.id, "all");
        return;
      }
      practiceWeakArea(weakTarget);
    };
  }

  function renderMenu() {
    stopArcadeTimer();
    view = "menu";
    const lv = getLevel(S.xp);
    const mCount = Object.keys(S.mistakes).length;
    const totalStars = C.reduce((acc, ch) => acc + (S.bestStars[ch.id] || 0), 0);
    const maxStars = C.length * 3;
    const greeting =
      mCount > 0
        ? "自陈怡格发现错题本里有 " + mCount + " 只错题怪，先去消灭它们，或者挑一个单元闯关吧！"
        : S.totalCorrect === 0
        ? "你好呀！我是自陈怡格，陪你一起闯关《五年级上册语文》全书 9 大关卡！现在有选择、填空、阅读、简答、默写五种题型哦！"
        : "太棒了！你已经累计答对 " + S.totalCorrect + " 题，继续向“语文大探险家”进发吧！";

    const cardsHtml = C.map((ch) => {
      const bs = S.bestStars[ch.id] || 0;
      const ba = S.bestAcc[ch.id];
      const isRev = ch.id === "rev";
      const tc = typeCounts(ch);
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
          '<div class="type-mini">选' + tc.choice + " · 填" + tc.fill + " · 阅" + tc.reading + " · 简" + tc.short + " · 默" + tc.dictation + "</div>" +
          '<div class="type-filter-row">' +
            ["all", "choice", "fill", "reading", "short", "dictation"].map((t) => (
              '<button class="chip type-chip" data-play-type="' + ch.id + '" data-type="' + t + '">' +
                (QTYPES[t].ico + " " + (t === "all" ? "综合" : QTYPES[t].name.replace("题", ""))) +
              "</button>"
            )).join("") +
          "</div>" +
          '<div class="card-actions">' +
            '<button class="btn soft" data-lesson="' + ch.id + '">📖 学一学</button>' +
            '<button class="btn ' + (isRev ? "gold" : "primary") + '" data-play="' + ch.id + '">🚀 综合闯关</button>' +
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
            '<div class="hero-title">自陈怡格 · 五年级上册 <span class="lv-tag">' + lv.cur.name + "</span></div>" +
            '<div class="speech">' + esc(greeting) + "</div>" +
            '<div class="xp-row">' +
              '<span>经验 ' + S.xp + (lv.next ? " / " + lv.next.minXp : " (满级)") + "</span>" +
              '<span class="bar"><i style="width:' + lv.pct + '%"></i></span>' +
              '<span>通关星 ' + totalStars + "/" + maxStars + "</span>" +
            "</div>" +
          "</div>" +
        "</section>" +
        '<button type="button" class="daily-entry" id="btn-daily-open">' +
          '<span>📊 今日学习反馈</span>' +
          '<span class="daily-count">今日已做 ' + todayRecord().total + ' 题</span>' +
        "</button>" +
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
        '<section class="topic-practice">' +
          '<div class="sec-head"><h2>🎯 专项练习</h2><span>按专题刷题</span></div>' +
          '<div class="topic-row">' +
            Object.keys(TOPICS).map((id) => (
              '<button class="chip topic-chip" data-topic="' + id + '">' + TOPICS[id].ico + " " + TOPICS[id].name + "</button>"
            )).join("") +
          "</div>" +
        "</section>" +
        '<div class="sec-head"><h2>📚 课本闯关地图（共 9 章）</h2><span>全书题库 ' + ALL_QS.length + " 题 · 五种题型</span></div>" +
        '<section class="grid">' + cardsHtml + "</section>" +
      "</main>";

    bindCommon();
    root.querySelectorAll("[data-lesson]").forEach((b) => {
      b.onclick = () => { SFX.click(); renderLesson(b.getAttribute("data-lesson")); };
    });
    root.querySelectorAll("[data-play]").forEach((b) => {
      b.onclick = () => { SFX.click(); startChapterRound(b.getAttribute("data-play"), "all"); };
    });
    root.querySelectorAll("[data-play-type]").forEach((b) => {
      b.onclick = () => {
        SFX.click();
        startChapterRound(b.getAttribute("data-play-type"), b.getAttribute("data-type"));
      };
    });
    root.querySelectorAll("[data-topic]").forEach((b) => {
      b.onclick = () => {
        SFX.click();
        startTopicRound(b.getAttribute("data-topic"));
      };
    });
    const dailyBtn = document.getElementById("btn-daily-open");
    if (dailyBtn) dailyBtn.onclick = () => { SFX.click(); showDailyFeedback(); };
  }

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
    document.getElementById("btn-go-play").onclick = () => { SFX.click(); startChapterRound(chId, "all"); };
    document.getElementById("btn-go-play2").onclick = () => { SFX.click(); startChapterRound(chId, "all"); };
  }

  function blankRound(partial) {
    return Object.assign({
      idx: 0,
      correct: 0,
      combo: 0,
      maxCombo: 0,
      answered: false,
      chosen: -1,
      hintOpen: false,
      starsEarned: 0,
      xpEarned: 0,
      fillValues: [],
      textValue: "",
      grade: null,
      selfEval: null,
      passageOpen: true,
      readingAnswers: {},
      readingGrade: null,
      readingTriedSubmit: false,
      history: [],
      reviewIdx: null
    }, partial);
  }

  function startTopicRound(topicId) {
    stopArcadeTimer();
    const topic = TOPICS[topicId];
    const pool = questionsOfTopic(topicId);
    if (!topic || !pool.length) {
      showToast("这一专题暂时没有题目");
      return renderMenu();
    }
    const key = "topic-" + topicId;
    const prev = new Set(S.lastRoundIds[key] || []);
    const picked = pickAvoiding(pool, Math.min(8, pool.length), prev);
    S.lastRoundIds[key] = picked.map((q) => q.id);
    saveState();
    curChId = picked[0] ? picked[0].chId : "rev";
    pendingTypeFilter = "all";
    round = blankRound({
      chId: curChId,
      mode: "topic",
      topicId: topicId,
      typeFilter: "all",
      title: "专项练习 · " + topic.name,
      qs: picked.map((q) => prepareQuestion(q))
    });
    view = "practice";
    renderPractice("idle");
  }

  function startChapterRound(chId, typeFilter) {
    stopArcadeTimer();
    const ch = chById(chId);
    if (!ch) return renderMenu();
    const filter = typeFilter || "all";
    const qs = drawChapterRound(ch, filter);
    if (!qs.length) {
      showToast("这一题型暂时没有题目");
      return renderMenu();
    }
    curChId = chId;
    pendingTypeFilter = filter;
    round = blankRound({
      chId,
      mode: "chapter",
      typeFilter: filter,
      title: ch.num + " · " + ch.title + (filter === "all" ? " · 综合闯关" : " · " + QTYPES[filter].name),
      qs
    });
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
    round = blankRound({
      chId: filterCh,
      mode: "mistakes",
      typeFilter: "all",
      title: "⚔️ 消灭错题怪",
      qs: shuffle(list).slice(0, 10)
    });
    view = "mistake-review";
    renderPractice("idle");
  }

  function recordMistake(q) {
    const prev = S.mistakes[q.id];
    S.mistakes[q.id] = {
      id: q.id,
      chId: q.chId,
      wrongCount: (prev ? prev.wrongCount : 0) + 1,
      lastWrong: Date.now()
    };
  }

  function applyCorrect(r, q) {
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
    recordDailyAnswer(q, true, r.combo);
    if (r.mode === "mistakes" && S.mistakes[q.id]) {
      delete S.mistakes[q.id];
      S.slayedCount = (S.slayedCount || 0) + 1;
      burstConfetti(20);
      showToast("⚔️ 消灭 1 只错题怪！");
      if (S.slayedCount >= 3) grantBadge("slayer3");
    }
    saveState();
  }

  function applyWrong(r, q) {
    r.combo = 0;
    SFX.wrong();
    recordMistake(q);
    recordDailyAnswer(q, false, 0);
    saveState();
  }

  function collectFillValues() {
    return Array.from(root.querySelectorAll("[data-blank]")).map((el) => el.value);
  }

  function collectTextValue() {
    const el = document.getElementById("answer-text");
    return el ? el.value : "";
  }

  function renderFillInputs(q, values, answered, details) {
    const blanks = q.blanks || [];
    return (
      '<div class="fill-list">' +
        blanks.map((b, i) => {
          const val = (values && values[i]) || "";
          const det = details && details[i];
          let cls = "fill-input";
          if (answered && det) cls += det.ok ? " ok" : " bad";
          return (
            '<label class="fill-item">' +
              '<span class="fill-no">第' + (i + 1) + "空</span>" +
              '<input class="' + cls + '" data-blank="' + i + '" value="' + esc(val) + '" ' +
                (answered ? "readonly" : "") +
                ' placeholder="请填写答案" autocomplete="off" enterkeyhint="done">' +
              (answered && det && !det.ok ? '<span class="fill-expect">参考：' + esc(det.expect) + "</span>" : "") +
            "</label>"
          );
        }).join("") +
      "</div>"
    );
  }

  function renderChoiceOpts(q, chosen, answered, prefix) {
    const letters = ["A", "B", "C", "D", "E", "F"];
    return (
      '<div class="opts">' +
        (q.opts || []).map((opt, i) => {
          let cls = "opt";
          const selected = !answered && chosen != null && Number(chosen) === i;
          if (answered) {
            if (i === q.ans) cls += " correct";
            else if (i === chosen) cls += " wrong";
          } else if (selected) {
            cls += " selected";
          }
          return (
            '<button type="button" class="' + cls + '" data-' + prefix + '="' + i + '" aria-pressed="' + (selected ? "true" : "false") + '" ' + (answered ? "disabled" : "") + ">" +
              '<span class="opt-letter">' + letters[i] + "</span>" +
              "<span>" + fmt(opt) + "</span>" +
            "</button>"
          );
        }).join("") +
      "</div>"
    );
  }

  function readingItemComplete(it, ans) {
    const t = qType(it);
    const cur = ans || {};
    if (t === "choice") return cur.chosen != null && cur.chosen !== "";
    if (t === "fill") {
      const blanks = it.blanks || [];
      const vals = cur.fillValues || [];
      return blanks.length > 0 && blanks.every((_, i) => String(vals[i] || "").trim());
    }
    return String(cur.textValue || "").trim().length > 0;
  }

  function readingProgress(q, r) {
    const items = q.items || [];
    const missing = [];
    items.forEach((it, idx) => {
      if (!readingItemComplete(it, (r.readingAnswers || {})[idx])) missing.push(idx);
    });
    return { total: items.length, done: items.length - missing.length, missing: missing };
  }

  function readingProgressText(prog) {
    if (prog.total && prog.done >= prog.total) return prog.total + " / " + prog.total + " 小题已完成，可以提交";
    return "已完成 " + prog.done + " / " + prog.total + " 小题，请先完成全部小题";
  }

  function readingMissingText(prog) {
    if (!prog.missing.length) return "";
    return "还缺：第" + prog.missing.map((i) => i + 1).join("、") + "小题";
  }

  function renderReadingSubmitBar(q, r) {
    const prog = readingProgress(q, r);
    const ready = prog.missing.length === 0;
    return (
      '<div class="reading-submit-bar" id="reading-submit-bar">' +
        '<div class="reading-progress" id="reading-progress">' + readingProgressText(prog) + "</div>" +
        '<div class="reading-missing" id="reading-missing"' + (prog.missing.length ? "" : " hidden") + ">" + readingMissingText(prog) + "</div>" +
        '<button type="button" class="btn ' + (ready ? "primary ready" : "soft") + '" id="btn-submit">提交答案</button>' +
      "</div>"
    );
  }

  function updateReadingSubmitBar(q, r) {
    const prog = readingProgress(q, r);
    const ready = prog.missing.length === 0;
    const progress = document.getElementById("reading-progress");
    const missing = document.getElementById("reading-missing");
    const btn = document.getElementById("btn-submit");
    if (progress) progress.textContent = readingProgressText(prog);
    if (missing) {
      missing.hidden = !prog.missing.length;
      missing.textContent = readingMissingText(prog);
    }
    if (btn) {
      btn.classList.toggle("primary", ready);
      btn.classList.toggle("ready", ready);
      btn.classList.toggle("soft", !ready);
    }
    root.querySelectorAll(".subq").forEach((el, idx) => {
      el.classList.toggle("missing", !!r.readingTriedSubmit && prog.missing.indexOf(idx) !== -1);
    });
  }

  function focusFirstMissingReading(q, r) {
    const prog = readingProgress(q, r);
    if (!prog.missing.length) return;
    const box = root.querySelectorAll(".subq")[prog.missing[0]];
    if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function renderDictationDiff(grade) {
    if (!grade) return "";
    return (
      '<div class="dict-diff">' +
        grade.ops.map((op) => {
          if (op.t === "ok") return '<span class="d-ok">' + esc(op.ch) + "</span>";
          if (op.t === "bad") return '<span class="d-bad" title="应为 ' + esc(op.expect) + '">' + esc(op.ch) + "</span>";
          if (op.t === "miss") return '<span class="d-miss" title="漏字">' + esc(op.ch) + "</span>";
          return '<span class="d-extra" title="多字">' + esc(op.ch) + "</span>";
        }).join("") +
      "</div>" +
      '<div class="dict-legend"><span class="d-ok">正确</span><span class="d-bad">错字</span><span class="d-miss">漏字</span><span class="d-extra">多字</span></div>'
    );
  }

  function renderShortFeedback(q, grade, selfEval, readingIdx, locked) {
    if (!grade) return "";
    const okAttr = readingIdx == null ? 'id="btn-self-ok"' : 'data-rself-ok="' + readingIdx + '"';
    const retryAttr = readingIdx == null ? 'id="btn-self-retry"' : 'data-rself-retry="' + readingIdx + '"';
    const freeze = !!(selfEval || locked);
    return (
      '<div class="kw-box">' +
        '<div><strong>命中要点：</strong>' + (grade.hits.length ? grade.hits.map((h) => '<span class="kw hit">' + esc(h) + "</span>").join("") : "暂未命中") + "</div>" +
        '<div><strong>还可补充：</strong>' + (grade.misses.length ? grade.misses.map((h) => '<span class="kw miss">' + esc(h) + "</span>").join("") : "要点都写到啦") + "</div>" +
      "</div>" +
      '<div class="sample-box"><strong>' + (isUsagePractice(q) ? "✨ 优秀范例" : "参考范例") + "：</strong>" + esc(q.sample || "") + "</div>" +
      '<div class="points-box"><strong>' + (isUsagePractice(q) ? "✅ 评分要点自查清单" : "得分要点") + "：</strong><ul>" + (q.points || []).map((p) => "<li>" + esc(p) + "</li>").join("") + "</ul></div>" +
      (!grade.ok
        ? '<div class="self-eval">' +
            '<div>如果你换了一种好说法，可以对照范例自己评一评：</div>' +
            '<div class="q-actions">' +
              '<button class="btn primary sm" ' + okAttr + (freeze ? " disabled" : "") + ">我答对了</button>" +
              '<button class="btn soft sm" ' + retryAttr + (freeze ? " disabled" : "") + ">需要再练</button>" +
            "</div>" +
            (selfEval === "ok" ? '<div class="feedback ok">已按你的自评记为过关，继续加油表达！</div>' : "") +
            (selfEval === "retry" ? '<div class="feedback bad">没关系，对照范例再练一次就会更棒！</div>' : "") +
          "</div>"
        : "")
    );
  }

  function renderReadingBody(q, r) {
    const open = r.passageOpen !== false;
    const answered = r.answered;
    const itemsHtml = (q.items || []).map((it, idx) => {
      const ans = r.readingAnswers[idx] || {};
      const g = r.readingGrade && r.readingGrade[idx];
      let body = "";
      if (qType(it) === "choice") {
        body = renderChoiceOpts(it, ans.chosen, answered, "ritem" + idx);
      } else if (qType(it) === "fill") {
        body = renderFillInputs(it, ans.fillValues, answered, g && g.details);
      } else {
        body =
          '<textarea class="short-input" data-rshort="' + idx + '" rows="3" ' + (answered ? "readonly" : "") +
          ' placeholder="写下你的想法">' + esc(ans.textValue || "") + "</textarea>";
        if (answered && g) body += renderShortFeedback(it, g, ans.selfEval, idx, r.reviewing);
      }
      const incomplete = !answered && r.readingTriedSubmit && !readingItemComplete(it, ans);
      return (
        '<article class="subq' + (incomplete ? " missing" : "") + '" id="subq-' + idx + '">' +
          '<div class="subq-head"><span class="subq-no">第' + (idx + 1) + "小题</span>" + typeBadge(qType(it)) +
            '<span class="q-tag">' + esc(it.tag || "") + "</span></div>" +
          '<p class="q-stem sub">' + fmt(it.q) + "</p>" +
          body +
          (answered && g ? '<div class="sub-explain">' + (g.ok || ans.selfEval === "ok" ? "✅ " : "💡 ") + fmt(it.explain || "") + "</div>" : "") +
        "</article>"
      );
    }).join("");

    return (
      '<div class="read-card ' + (q.passage && (q.passage.kind === "material" || q.passage.layout === "materials" || (q.passage.materials && q.passage.materials.length)) ? "material" : "") + (q.passage && /课外类文/.test((q.passage.source || "") + (q.passage.title || "")) ? " analog" : "") + '">' +
        '<div class="read-head">' +
          "<div>" +
            (q.passage && /课外类文/.test((q.passage.source || "") + (q.passage.title || "")) ? '<span class="read-badge">课外类文阅读</span>' : "") +
            (q.passage && q.passage.genre ? '<span class="genre-badge">文体：' + esc(q.passage.genre) + "</span>" : "") +
            "<strong>" + esc((q.passage && q.passage.title) || "阅读短文") + "</strong>" +
            '<div class="read-source">' + esc((q.passage && q.passage.source) || "") + "</div></div>" +
          '<button class="btn soft sm" id="btn-toggle-passage">' + (open ? "收起短文" : "展开短文") + "</button>" +
        "</div>" +
        (open
          ? renderPassageBody(q.passage)
          : '<div class="read-fold">短文已收起，点“展开短文”可以继续阅读。</div>') +
      "</div>" +
      itemsHtml +
      (!answered && !r.reviewing ? renderReadingSubmitBar(q, r) : "")
    );
  }


  function cloneJson(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function snapshotRound(r) {
    return {
      idx: r.idx,
      chosen: r.chosen,
      fillValues: (r.fillValues || []).slice(),
      textValue: r.textValue || "",
      grade: cloneJson(r.grade),
      selfEval: r.selfEval,
      hintOpen: !!r.hintOpen,
      passageOpen: r.passageOpen !== false,
      readingAnswers: cloneJson(r.readingAnswers || {}),
      readingGrade: cloneJson(r.readingGrade),
      answered: !!r.answered,
      combo: r.combo,
      mode: r.mode
    };
  }

  function saveHistory(r) {
    if (!r || !r.answered) return;
    if (!Array.isArray(r.history)) r.history = [];
    r.history[r.idx] = snapshotRound(r);
  }

  function captureLiveDraft(r) {
    if (!r || r.reviewIdx != null || r.answered) return;
    const q = r.qs[r.idx];
    if (!q) return;
    const type = qType(q);
    if (type === "fill") r.fillValues = collectFillValues();
    if (type === "short" || type === "dictation") {
      const el = document.getElementById("answer-text");
      if (el) r.textValue = el.value;
    }
    if (type === "reading") captureReadingAnswers(q, r);
  }

  function viewingIdx(r) {
    return r.reviewIdx == null ? r.idx : r.reviewIdx;
  }

  function canReviewPrev(r) {
    const idx = viewingIdx(r);
    return idx > 0 && r.history && r.history[idx - 1];
  }

  function reviewView(r) {
    if (r.reviewIdx == null) return r;
    const snap = r.history[r.reviewIdx];
    if (!snap) return r;
    return {
      reviewing: true,
      answered: true,
      chosen: snap.chosen,
      fillValues: snap.fillValues || [],
      textValue: snap.textValue || "",
      grade: snap.grade,
      selfEval: snap.selfEval,
      hintOpen: !!snap.hintOpen,
      passageOpen: snap.passageOpen !== false,
      readingAnswers: snap.readingAnswers || {},
      readingGrade: snap.readingGrade,
      combo: snap.combo,
      mode: snap.mode || r.mode
    };
  }

  function goReviewPrev() {
    const r = round;
    if (!r) return;
    captureLiveDraft(r);
    if (r.answered) saveHistory(r);
    const from = viewingIdx(r);
    if (from <= 0 || !r.history || !r.history[from - 1]) return;
    r.reviewIdx = from - 1;
    SFX.click();
    renderPractice("think");
  }

  function goReviewNext() {
    const r = round;
    if (!r || r.reviewIdx == null) return;
    const next = r.reviewIdx + 1;
    SFX.click();
    if (next < r.idx && r.history && r.history[next]) r.reviewIdx = next;
    else r.reviewIdx = null;
    renderPractice(r.reviewIdx == null ? "idle" : "think");
  }

  function backToCurrentQuestion() {
    const r = round;
    if (!r) return;
    r.reviewIdx = null;
    SFX.click();
    renderPractice("idle");
  }

  function renderPractice(mood = "idle") {
    const r = round;
    if (!r || r.idx >= r.qs.length) return renderResult();
    const reviewing = r.reviewIdx != null && r.history && r.history[r.reviewIdx];
    const viewIdx = reviewing ? r.reviewIdx : r.idx;
    const q = r.qs[viewIdx];
    const view = reviewing ? reviewView(r) : r;
    const total = r.qs.length;
    const pct = Math.round(((r.idx + (r.answered ? 1 : 0)) / total) * 100);
    const type = qType(q);
    const answered = !!view.answered;
    const practiceKey = r.idx + ":" + (r.reviewIdx == null ? "cur" : r.reviewIdx) + ":" + q.id;
    const keepScroll = lastPracticeKey === practiceKey ? window.scrollY : 0;
    lastPracticeKey = practiceKey;

    let bodyHtml = "";
    if (type === "choice") {
      bodyHtml = renderChoiceOpts(q, view.chosen, answered, "opt");
    } else if (type === "fill") {
      bodyHtml = renderFillInputs(q, view.fillValues, answered, view.grade && view.grade.details);
    } else if (type === "short") {
      const usage = isUsagePractice(q);
      bodyHtml =
        renderUsageGuide(q) +
        '<div class="char-tip">已写 <span id="char-count">' + String(view.textValue || "").length + "</span> 字 · 建议至少 " + (q.minChars || 6) + " 字</div>" +
        '<textarea class="short-input' + (usage ? " usage-input" : "") + '" id="answer-text" rows="' + (usage ? "8" : "5") + '" ' + (answered ? "readonly" : "") +
          ' placeholder="' + (usage ? "请按单元练笔目标写下完整的句子或一段话" : "先看小锦囊，再写下你的想法") + '">' + esc(view.textValue || "") + "</textarea>";
      if (answered) bodyHtml += renderShortFeedback(q, view.grade, view.selfEval, null, reviewing);
    } else if (type === "dictation") {
      bodyHtml =
        renderDictationGuide(q) +
        '<textarea class="short-input dict-input" id="answer-text" rows="4" ' + (answered ? "readonly" : "") +
          ' placeholder="从引子后面接着默写，标点全半角都可以">' + esc(view.textValue || "") + "</textarea>";
      if (answered && view.grade) {
        bodyHtml += renderDictationDiff(view.grade);
        bodyHtml += '<div class="sample-box"><strong>需要默写的内容：</strong>' + esc(q.answer || "") + "</div>";
        bodyHtml += '<div class="sample-box"><strong>完整原文：</strong>' + esc(dictationFullText(q)) + "</div>";
        if (q.easyWrong && q.easyWrong.length) {
          bodyHtml += '<div class="points-box"><strong>易错提醒：</strong><ul>' + q.easyWrong.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul></div>";
        }
      }
    } else if (type === "reading") {
      bodyHtml = renderReadingBody(q, view);
    }

    let fbHtml = "";
    if (answered) {
      const ok = !!(view.grade && view.grade.ok) || view.selfEval === "ok";
      const combo = view.combo || 0;
      fbHtml =
        '<div class="feedback ' + (ok ? "ok" : "bad") + '">' +
          '<div class="feedback-title">' +
            (ok
              ? (view.mode === "mistakes" ? "💥 错题怪被消灭啦！已自动移出错题本" : "✅ 回答正确！" + (combo >= 3 ? " 妙笔生花 " + combo + " 连击！" : combo >= 2 ? " " + combo + " 连击！" : ""))
              : "💡 再仔细想想哦，这道题已自动收入错题本") +
          "</div>" +
          "<div><strong>解析：</strong>" + fmt(q.explain || "") + "</div>" +
        "</div>";
    }

    const needSubmit = type !== "choice" && type !== "reading";
    const shortNeedSelf = type === "short" && answered && view.grade && !view.grade.ok && !view.selfEval;
    const readingNeedSelf = type === "reading" && answered && (q.items || []).some((it, idx) => {
      const g = view.readingGrade && view.readingGrade[idx];
      const ans = view.readingAnswers[idx] || {};
      return qType(it) === "short" && g && !g.ok && !ans.selfEval;
    });

    const showPrev = canReviewPrev(r) || (!reviewing && r.idx > 0 && r.history && r.history[r.idx - 1]);
    let navHtml = "";
    if (reviewing) {
      navHtml =
        (canReviewPrev(r) ? '<button class="btn soft" id="btn-prev">← 上一题</button>' : "") +
        '<button class="btn outline" id="btn-review-next">下一题 →</button>' +
        '<button class="btn primary" id="btn-back-current">回到当前题</button>';
    } else {
      navHtml =
        (showPrev ? '<button class="btn soft" id="btn-prev">← 上一题</button>' : "") +
        (!answered && needSubmit ? '<button class="btn primary" id="btn-submit">提交答案</button>' : "") +
        (answered && !shortNeedSelf && !readingNeedSelf
          ? '<button class="btn primary" id="btn-next">' + (r.idx + 1 < total ? "下一题 →" : "查看闯关成绩 🏆") + "</button>"
          : "");
    }

    root.innerHTML =
      header() +
      '<main class="practice">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 首页</button>' +
          "<h2>" + esc(r.title) + "</h2>" +
          (r.mode === "chapter" || r.mode === "topic"
            ? '<button class="btn outline sm" id="btn-reroll">🔄 换一组题</button>'
            : '<button class="btn soft sm" data-go="mistakes">错题本</button>') +
        "</div>" +
        '<div class="track-box">' +
          '<div class="track-top">' +
            '<span>自陈怡格 · 第 ' + (r.idx + 1) + " / " + total + " 题 · 已答对 " + r.correct + " 题</span>" +
            (r.combo >= 2 ? '<span class="combo-badge">🔥 ' + r.combo + " 连击!</span>" : '<span>加油闯关</span>') +
          "</div>" +
          '<div class="track-rail">' +
            '<div class="track-bg"><div class="track-fill" style="width:' + pct + '%"></div></div>' +
            '<div class="track-runner" style="left:' + Math.max(7, Math.min(93, pct)) + '%">' + mascotSvg(mood, 38) + "</div>" +
          "</div>" +
        "</div>" +
        (reviewing
          ? '<div class="review-banner">正在回看第 ' + (viewIdx + 1) + " 题 · 只读查看，不会重复计分</div>"
          : "") +
        '<section class="qbox' + (reviewing ? " reviewing" : "") + '">' +
          '<div class="q-meta">' +
            '<div class="q-meta-left">' + typeBadge(type) + '<span class="q-tag">' + esc(q.tag) + "</span></div>" +
            (!answered ? '<button class="btn soft sm" id="btn-hint">💡 小锦囊</button>' : '<span style="font-size:12px;color:#6b7280">题号 ' + esc(q.id) + "</span>") +
          "</div>" +
          '<p class="q-stem">' + fmt(q.q) + "</p>" +
          (view.hintOpen && !answered ? '<div class="hint-box">💡 <strong>自陈怡格小锦囊：</strong>' + fmt(q.hint || "再读一遍题目，抓住关键词。") + "</div>" : "") +
          bodyHtml +
          fbHtml +
          '<div class="q-actions">' + navHtml + "</div>" +
        "</section>" +
      "</main>";

    window.scrollTo(0, keepScroll);
    bindCommon();
    const reroll = document.getElementById("btn-reroll");
    if (reroll) {
      reroll.onclick = () => {
        SFX.click();
        if (r.mode === "topic") startTopicRound(r.topicId);
        else startChapterRound(r.chId, r.typeFilter || "all");
        showToast("已为你换一组新题！");
      };
    }
    const prevBtn = document.getElementById("btn-prev");
    if (prevBtn) prevBtn.onclick = () => goReviewPrev();
    const reviewNextBtn = document.getElementById("btn-review-next");
    if (reviewNextBtn) reviewNextBtn.onclick = () => goReviewNext();
    const backBtn = document.getElementById("btn-back-current");
    if (backBtn) backBtn.onclick = () => backToCurrentQuestion();

    if (reviewing) {
      const toggle = document.getElementById("btn-toggle-passage");
      if (toggle) {
        toggle.onclick = () => {
          SFX.click();
          const snap = r.history[r.reviewIdx];
          if (snap) snap.passageOpen = snap.passageOpen === false;
          renderPractice(mood);
        };
      }
      return;
    }

    const hintBtn = document.getElementById("btn-hint");
    if (hintBtn) {
      hintBtn.onclick = () => {
        SFX.click();
        if (type === "fill") r.fillValues = collectFillValues();
        if (type === "short" || type === "dictation") r.textValue = collectTextValue();
        if (type === "reading") captureReadingAnswers(q, r);
        r.hintOpen = !r.hintOpen;
        renderPractice("think");
      };
    }
    const toggle = document.getElementById("btn-toggle-passage");
    if (toggle) {
      toggle.onclick = () => {
        SFX.click();
        captureReadingAnswers(q, r);
        r.passageOpen = !r.passageOpen;
        renderPractice(mood);
      };
    }
    const textEl = document.getElementById("answer-text");
    if (textEl) {
      textEl.oninput = () => {
        r.textValue = textEl.value;
        const cc = document.getElementById("char-count");
        if (cc) cc.textContent = String(textEl.value.length);
      };
    }

    if (type === "choice" && !r.answered) {
      root.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.onclick = () => submitCurrent(Number(btn.getAttribute("data-opt")));
      });
    }
    if (type === "reading" && !r.answered) {
      (q.items || []).forEach((it, idx) => {
        if (qType(it) !== "choice") return;
        root.querySelectorAll("[data-ritem" + idx + "]").forEach((btn) => {
          btn.onclick = () => {
            captureReadingAnswers(q, r);
            const chosen = Number(btn.getAttribute("data-ritem" + idx));
            r.readingAnswers[idx] = Object.assign({}, r.readingAnswers[idx], { chosen: chosen });
            const group = btn.parentNode;
            if (group) {
              group.querySelectorAll(".opt").forEach((optBtn) => {
                const on = Number(optBtn.getAttribute("data-ritem" + idx)) === chosen;
                optBtn.classList.toggle("selected", on);
                optBtn.setAttribute("aria-pressed", on ? "true" : "false");
              });
            }
            updateReadingSubmitBar(q, r);
          };
        });
      });
      root.querySelectorAll(".subq [data-blank], .subq [data-rshort]").forEach((el) => {
        el.addEventListener("input", () => {
          captureReadingAnswers(q, r);
          updateReadingSubmitBar(q, r);
        });
      });
    }

    const submitBtn = document.getElementById("btn-submit");
    if (submitBtn) submitBtn.onclick = () => submitCurrent();

    const selfOk = document.getElementById("btn-self-ok");
    const selfRetry = document.getElementById("btn-self-retry");
    if (selfOk) selfOk.onclick = () => applySelfEval("ok");
    if (selfRetry) selfRetry.onclick = () => applySelfEval("retry");
    root.querySelectorAll("[data-rself-ok]").forEach((btn) => {
      btn.onclick = () => applyReadingSelfEval(Number(btn.getAttribute("data-rself-ok")), "ok");
    });
    root.querySelectorAll("[data-rself-retry]").forEach((btn) => {
      btn.onclick = () => applyReadingSelfEval(Number(btn.getAttribute("data-rself-retry")), "retry");
    });

    const nextBtn = document.getElementById("btn-next");
    if (nextBtn) {
      nextBtn.onclick = () => {
        SFX.click();
        saveHistory(r);
        r.reviewIdx = null;
        r.idx++;
        resetAnswerState(r);
        if (r.idx >= r.qs.length) finishRound();
        else renderPractice("idle");
      };
    }
  }

  function resetAnswerState(r) {
    r.answered = false;
    r.chosen = -1;
    r.hintOpen = false;
    r.fillValues = [];
    r.textValue = "";
    r.grade = null;
    r.selfEval = null;
    r.passageOpen = true;
    r.readingAnswers = {};
    r.readingGrade = null;
    r.readingTriedSubmit = false;
    r.reviewIdx = null;
  }

  function captureReadingAnswers(q, r) {
    (q.items || []).forEach((it, idx) => {
      const cur = r.readingAnswers[idx] || {};
      if (qType(it) === "fill") {
        const vals = Array.from(root.querySelectorAll('.subq [data-blank]')).length
          ? null
          : null;
        const box = root.querySelectorAll(".subq")[idx];
        if (box) cur.fillValues = Array.from(box.querySelectorAll("[data-blank]")).map((el) => el.value);
      }
      if (qType(it) === "short") {
        const ta = root.querySelector('[data-rshort="' + idx + '"]');
        if (ta) cur.textValue = ta.value;
      }
      r.readingAnswers[idx] = cur;
    });
  }

  function submitCurrent(choiceIdx) {
    const r = round;
    const q = r.qs[r.idx];
    const type = qType(q);
    if (r.answered || r.reviewIdx != null) return;

    if (type === "choice") {
      r.chosen = choiceIdx;
      r.grade = gradeChoice(q, choiceIdx);
    } else if (type === "fill") {
      r.fillValues = collectFillValues();
      if (r.fillValues.some((v) => !String(v || "").trim())) {
        showToast("还有空没有填哦");
        return;
      }
      r.grade = gradeFill(q, r.fillValues);
    } else if (type === "short") {
      r.textValue = collectTextValue();
      if (!String(r.textValue || "").trim()) {
        showToast("先写下你的想法再提交吧");
        return;
      }
      r.grade = gradeShort(q, r.textValue);
    } else if (type === "dictation") {
      r.textValue = collectTextValue();
      if (!String(r.textValue || "").trim()) {
        showToast("先默写再提交吧");
        return;
      }
      r.grade = gradeDictationAnswer(r.textValue, q);
    } else if (type === "reading") {
      captureReadingAnswers(q, r);
      const prog = readingProgress(q, r);
      if (prog.missing.length) {
        r.readingTriedSubmit = true;
        updateReadingSubmitBar(q, r);
        showToast(readingMissingText(prog) + "，请先完成全部小题");
        focusFirstMissingReading(q, r);
        return;
      }
      const grades = [];
      let allOk = true;
      (q.items || []).forEach((it, idx) => {
        const ans = r.readingAnswers[idx] || {};
        let g;
        if (qType(it) === "choice") g = gradeChoice(it, ans.chosen);
        else if (qType(it) === "fill") g = gradeFill(it, ans.fillValues || []);
        else g = gradeShort(it, ans.textValue || "");
        grades.push(g);
        if (!g.ok) allOk = false;
      });
      r.readingGrade = grades;
      r.grade = { ok: allOk };
    }

    r.answered = true;
    if (r.grade.ok) applyCorrect(r, q);
    else applyWrong(r, q);
    saveHistory(r);
    renderPractice(r.grade.ok ? "happy" : "oops");
  }

  function applySelfEval(kind) {
    const r = round;
    const q = r.qs[r.idx];
    if (!r.answered || r.selfEval || r.reviewIdx != null) return;
    r.selfEval = kind;
    if (kind === "ok" && r.grade && !r.grade.ok) {
      r.correct++;
      S.totalCorrect++;
      S.xp += 6;
      r.xpEarned += 6;
      if (r.mode === "mistakes" && S.mistakes[q.id]) {
        delete S.mistakes[q.id];
        S.slayedCount = (S.slayedCount || 0) + 1;
      } else if (S.mistakes[q.id] && S.mistakes[q.id].wrongCount <= 1) {
        delete S.mistakes[q.id];
      }
      SFX.correct(1);
      saveState();
      adjustDailySelfEval(q);
    } else {
      SFX.click();
    }
    saveHistory(r);
    renderPractice(kind === "ok" ? "happy" : "think");
  }

  function applyReadingSelfEval(idx, kind) {
    const r = round;
    const q = r.qs[r.idx];
    const ans = r.readingAnswers[idx] || {};
    if (ans.selfEval || r.reviewIdx != null) return;
    ans.selfEval = kind;
    r.readingAnswers[idx] = ans;
    if (kind === "ok") {
      const allOk = (q.items || []).every((it, i) => {
        const g = r.readingGrade[i];
        const a = r.readingAnswers[i] || {};
        return (g && g.ok) || a.selfEval === "ok";
      });
      if (allOk && r.grade && !r.grade.ok) {
        r.grade.ok = true;
        r.correct++;
        S.totalCorrect++;
        if (S.mistakes[q.id]) delete S.mistakes[q.id];
        saveState();
        adjustDailySelfEval(q);
      }
    }
    saveHistory(r);
    renderPractice(kind === "ok" ? "happy" : "think");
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
    recordDailyStars(earnedStars);
    saveState();
    view = "result";
    renderResult();
    showDailyFeedback();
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
            (r.mode === "chapter" || r.mode === "topic"
              ? '<button class="btn primary" id="btn-again">🔄 换一组题再练</button>'
              : '<button class="btn warm" id="btn-again">⚔️ 继续消灭错题</button>') +
            '<button class="btn soft" data-go="menu">🏠 返回首页</button>' +
          "</div>" +
        "</section>" +
      "</main>";

    bindCommon();
    document.getElementById("btn-again").onclick = () => {
      SFX.click();
      if (r.mode === "topic") startTopicRound(r.topicId);
      else if (r.mode === "chapter") startChapterRound(r.chId, r.typeFilter || "all");
      else startMistakeReview("all");
    };
  }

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
                "<span>" + typeBadge(qType(q)) + " " + esc(q.chNum) + " · " + esc(q.tag) + " · 错 " + m.wrongCount + " 次</span>" +
                '<button class="btn soft sm" data-del-m="' + q.id + '">移出</button>' +
              "</div>" +
              '<div class="m-q">' + fmt(q.q) + "</div>" +
              '<div class="m-ans">参考答案：' + fmt(correctAnswerText(q)) + "</div>" +
              '<div class="m-exp">解析：' + fmt(q.explain || "") + "</div>" +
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

  function startArcade() {
    stopArcadeTimer();
    view = "arcade";
    const pool = arcadePool();
    arcade = {
      timeLeft: 60,
      hearts: 3,
      score: 0,
      combo: 0,
      pool: shuffle(pool.length ? pool : ALL_QS.filter((q) => qType(q) === "choice")),
      poolIdx: 0,
      q: null,
      answered: false,
      chosen: -1,
      fillValues: [],
      textValue: "",
      grade: null,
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
      if (arcade.timeLeft <= 0) finishArcade("时间到！");
    }, 1000);
  }

  function nextArcadeQ() {
    if (!arcade) return;
    if (arcade.poolIdx >= arcade.pool.length) {
      arcade.pool = shuffle(arcade.pool);
      arcade.poolIdx = 0;
    }
    arcade.q = prepareQuestion(arcade.pool[arcade.poolIdx++]);
    arcade.answered = false;
    arcade.chosen = -1;
    arcade.fillValues = [];
    arcade.textValue = "";
    arcade.grade = null;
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
    recordDailyStars(Math.floor(arcade.score / 3));
    saveState();
    SFX.fanfare();
    if (arcade.score >= 5) burstConfetti(26);
    renderArcade();
    showDailyFeedback();
  }

  function settleArcade(ok) {
    const a = arcade;
    const q = a.q;
    a.answered = true;
    if (ok) {
      a.score++;
      a.combo++;
      S.totalCorrect++;
      S.xp += 6;
      SFX.correct(a.combo);
      grantBadge("first_ok");
      if (a.combo >= 3) grantBadge("combo3");
      if (a.combo >= 5) grantBadge("combo5");
      recordDailyAnswer(q, true, a.combo);
      saveState();
      renderArcade();
      setTimeout(() => { if (arcade && !arcade.over) nextArcadeQ(); }, 520);
    } else {
      a.combo = 0;
      a.hearts--;
      SFX.wrong();
      recordMistake(q);
      recordDailyAnswer(q, false, 0);
      saveState();
      renderArcade();
      setTimeout(() => {
        if (!arcade || arcade.over) return;
        if (arcade.hearts <= 0) finishArcade("爱心耗尽！");
        else nextArcadeQ();
      }, 900);
    }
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
    const type = qType(q);
    const heartsStr = "❤️".repeat(a.hearts) + "🤍".repeat(Math.max(0, 3 - a.hearts));
    let body = "";
    if (type === "choice") body = renderChoiceOpts(q, a.chosen, a.answered, "aopt");
    else if (type === "fill") body = renderFillInputs(q, a.fillValues, a.answered, a.grade && a.grade.details);
    else {
      body =
        renderDictationGuide(q) +
        '<input class="fill-input" id="arcade-text" value="' + esc(a.textValue || "") + '" ' + (a.answered ? "readonly" : "") +
        ' placeholder="从引子后面接着写" autocomplete="off">';
      if (a.answered && a.grade && a.grade.ops) body += renderDictationDiff(a.grade);
    }

    root.innerHTML =
      header() +
      '<main class="arcade">' +
        '<div class="subbar">' +
          '<button class="btn soft sm" data-go="menu">← 退出</button>' +
          "<h2>⚡ 极速大挑战</h2>" +
          '<span style="font-size:12px;color:#6b7280">快题模式</span>' +
        "</div>" +
        '<div class="arcade-hud">' +
          '<span class="hud-timer" id="arc-timer">⏱ ' + a.timeLeft + "s</span>" +
          '<span class="hud-hearts">' + heartsStr + "</span>" +
          '<span class="hud-score">答对 ' + a.score + "</span>" +
        "</div>" +
        '<section class="qbox">' +
          '<div class="q-meta"><div class="q-meta-left">' + typeBadge(type) + '<span class="q-tag">' + esc(q.tag) + '</span></div><span style="font-size:12px;color:#6b7280">' + (a.combo >= 2 ? "🔥 " + a.combo + "连击" : "选择 / 快填 / 短默") + "</span></div>" +
          '<p class="q-stem">' + fmt(q.q) + "</p>" +
          body +
          (type !== "choice" && !a.answered ? '<div class="q-actions"><button class="btn primary" id="btn-arc-submit">提交</button></div>' : "") +
        "</section>" +
      "</main>";

    bindCommon();
    if (type === "choice") {
      root.querySelectorAll("[data-aopt]").forEach((btn) => {
        btn.onclick = () => {
          if (a.answered || a.over) return;
          a.chosen = Number(btn.getAttribute("data-aopt"));
          settleArcade(a.chosen === q.ans);
        };
      });
    }
    const sub = document.getElementById("btn-arc-submit");
    if (sub) {
      sub.onclick = () => {
        if (a.answered || a.over) return;
        if (type === "fill") {
          a.fillValues = collectFillValues();
          a.grade = gradeFill(q, a.fillValues);
          settleArcade(a.grade.ok);
        } else {
          const el = document.getElementById("arcade-text");
          a.textValue = el ? el.value : "";
          a.grade = gradeDictationAnswer(a.textValue, q);
          settleArcade(a.grade.ok);
        }
      };
    }
  }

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
          "<h2>🎀 自陈怡格装扮 & 勋章馆</h2>" +
          '<span class="pill stars">⭐ ' + S.stars + "</span>" +
        "</div>" +
        '<section class="hero" style="margin-bottom:14px">' +
          '<div class="mascot-wrap">' + mascotSvg("happy", 84) + "</div>" +
          '<div class="hero-info"><div class="hero-title">自陈怡格试衣间</div><div class="speech">闯关攒星星，给我换上书生帽、智慧眼镜和状元金冠吧！</div></div>' +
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

  function handleBack() {
    if (view === "menu") return "menu";
    stopArcadeTimer();
    renderMenu();
    return "went";
  }
  window.__chineseBack = handleBack;
  window.__mathBack = handleBack;

  renderMenu();
})();
