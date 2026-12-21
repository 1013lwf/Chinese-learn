#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const context = { window: {}, console };
context.window.CHAPTERS = [];
vm.createContext(context);

function run(file) {
  const code = fs.readFileSync(path.join(root, file), "utf8");
  vm.runInContext(code, context, { filename: file });
}

run("chapters.js");
run("questions-extra.js");
run("questions-exam.js");
run("readings-analog.js");
run("questions-deepen.js");
run("questions-skills.js");
run("questions-clarity.js");

const chapters = context.window.CHAPTERS || [];
const errors = [];
const TYPES = ["choice", "fill", "reading", "short", "dictation"];
const ids = new Set();
const DOT_MENTION = /加点|带点|着重号/;
const DOT_MARK = /\[\[[^\[\]]+\]\]/;

function need(cond, msg) {
  if (!cond) errors.push(msg);
}

function hasDotMark(value) {
  return DOT_MARK.test(JSON.stringify(value == null ? "" : value));
}

function checkDotMarks(q, label) {
  if (DOT_MENTION.test(String(q.q || "")) && !hasDotMark(q)) {
    errors.push(label + " 题干提到加点/带点，但缺少 [[加点字]] 标记");
  }
  (q.items || []).forEach((it, idx) => {
    if (!DOT_MENTION.test(String(it.q || ""))) return;
    if (!hasDotMark(it) && !hasDotMark(q.passage)) {
      errors.push(label + " 小题" + (idx + 1) + " 提到加点/带点，但缺少 [[加点字]] 标记");
    }
  });
}

function hanCount(text) {
  return (String(text || "").match(/[\u4e00-\u9fff]/g) || []).length;
}

function passagePlain(passage) {
  if (!passage) return "";
  if (passage.materials && passage.materials.length) {
    return passage.materials.map((mat) => {
      if (!mat) return "";
      if (mat.type === "table") {
        return [mat.title || "", (mat.headers || []).join(""), (mat.rows || []).map((r) => (r || []).join("")).join(""), mat.note || ""].join("");
      }
      return String(mat.title || "") + ((mat.paras || []).join("") || String(mat.text || ""));
    }).join("");
  }
  if (passage.paras && passage.paras.length) return passage.paras.join("");
  return String(passage.text || "");
}

function isNonContinuous(passage) {
  if (!passage) return false;
  if (passage.materials && passage.materials.length) return true;
  return /非连续/.test(String(passage.genre || ""));
}

function checkReadingQuality(q) {
  const passage = q.passage || {};
  need(passage.title, q.id + " 阅读理解缺少标题");
  need(passage.genre, q.id + " 阅读理解缺少文体标签");
  const text = passagePlain(passage);
  const n = hanCount(text);
  if (isNonContinuous(passage)) {
    need(Array.isArray(passage.materials) && passage.materials.length >= 2, q.id + " 非连续性文本须有 2 个及以上材料/表格块");
    need(n >= 320, q.id + " 非连续性文本篇幅不足，实际 " + n + " 字");
    (passage.materials || []).forEach((mat, i) => {
      need(mat && (mat.label || mat.title), q.id + " 材料" + (i + 1) + " 缺少标签或标题");
      if (mat && mat.type === "table") {
        need(Array.isArray(mat.headers) && mat.headers.length, q.id + " 材料" + (i + 1) + " 表格缺少表头");
        need(Array.isArray(mat.rows) && mat.rows.length, q.id + " 材料" + (i + 1) + " 表格缺少数据行");
      } else {
        need((mat.paras && mat.paras.length) || mat.text, q.id + " 材料" + (i + 1) + " 缺少文字内容");
      }
    });
  } else {
    need(Array.isArray(passage.paras) && passage.paras.length >= 4, q.id + " 普通阅读须有完整自然段，不得是残缺片段");
    need(n >= 400 && n <= 600, q.id + " 五年级阅读篇幅应在 400-600 字，实际 " + n);
  }
  need(Array.isArray(q.items) && q.items.length === 4, q.id + " 阅读小题应为 4 道");
  (q.items || []).forEach((it, idx) => {
    const stem = String(it.q || "");
    need(/第[①②③④⑤⑥⑦⑧⑨⑩0-9一二三四五六七八九十]+自然段|材料[一二三四五六]|第[①②③④⑤⑥⑦⑧⑨⑩]/.test(stem), q.id + " 小题" + (idx + 1) + " 须标明考查的句段或材料");
  });
}

function checkTextFields(q, label) {
  ["q", "explain", "hint", "sample", "goal", "tips"].forEach((key) => {
    if (q[key] != null && !String(q[key]).trim()) errors.push(label + " 字段 " + key + " 为空");
  });
  (q.opts || []).forEach((opt, i) => need(String(opt || "").trim(), label + " 选项" + (i + 1) + " 为空"));
  (q.points || []).forEach((p, i) => need(String(p || "").trim(), label + " 得分要点" + (i + 1) + " 为空"));
}

need(chapters.length === 9, "章节数应为 9，实际 " + chapters.length);

const stats = [];
let total = 0;
chapters.forEach((ch) => {
  const counts = { choice: 0, fill: 0, reading: 0, short: 0, dictation: 0 };
  need(Array.isArray(ch.cards) && ch.cards.length === 4, ch.id + " 知识点卡片应为 4 张");
  (ch.questions || []).forEach((q) => {
    const type = q.type || "choice";
    counts[type] = (counts[type] || 0) + 1;
    need(q.id, ch.id + " 存在无 id 题目");
    need(!ids.has(q.id), "重复题号 " + q.id);
    ids.add(q.id);
    need(q.q, q.id + " 缺少题干");
    need(q.explain, q.id + " 缺少解析");
    checkDotMarks(q, q.id);
    checkTextFields(q, q.id);
    if (q.tag === "词句段运用") {
      need(type !== "choice", q.id + " 词句段运用严禁使用选择题");
      need(type === "short", q.id + " 词句段运用应为开放式小练笔");
    }
    if (type === "choice") {
      need(Array.isArray(q.opts) && q.opts.length >= 2, q.id + " 选择题选项不足");
      need(typeof q.ans === "number" && q.ans >= 0 && q.ans < q.opts.length, q.id + " 选择题答案越界");
    } else if (type === "fill") {
      need(Array.isArray(q.blanks) && q.blanks.length >= 1, q.id + " 填空题缺少空");
      (q.blanks || []).forEach((b, i) => need(Array.isArray(b.answers) && b.answers.length, q.id + " 第" + (i + 1) + "空无答案"));
    } else if (type === "short") {
      need(Array.isArray(q.keywords) && q.keywords.length >= 1, q.id + " 简答题缺少关键词");
      need(q.sample, q.id + " 简答题缺少参考范例");
      need(Array.isArray(q.points) && q.points.length >= 1, q.id + " 简答题缺少得分要点");
    } else if (type === "dictation") {
      need(q.answer, q.id + " 默写题缺少标准原文");
      need(q.lead, q.id + " 默写题缺少提示引子");
      need(q.full, q.id + " 默写题缺少完整原文");
      const han = (s) => (String(s || "").match(/[\u4e00-\u9fff]/g) || []).join("");
      need(han(q.lead).length < han(q.answer).length, q.id + " 默写题应提示小半句、默写大部分");
      need(String(q.lead || "") + String(q.answer || "") === String(q.full || ""), q.id + " 引子与默写主体拼接后应等于完整原文");
      need(han(q.q).indexOf(han(q.full)) === -1, q.id + " 题干泄露了完整原文");
      need(han(q.prompt).indexOf(han(q.full)) === -1, q.id + " 提示泄露了完整原文");
      need(han(q.hint).indexOf(han(q.full)) === -1, q.id + " 小锦囊泄露了完整原文");
    } else if (type === "reading") {
      need(q.passage && (q.passage.text || (q.passage.paras && q.passage.paras.length) || (q.passage.materials && q.passage.materials.length)), q.id + " 阅读理解缺少短文");
      const analogMark = String((q.passage && (q.passage.title || "")) + " " + (q.passage && (q.passage.source || "")));
      need(/课外类文/.test(analogMark), q.id + " 阅读材料须标注课外类文");
      checkReadingQuality(q);
      need(Array.isArray(q.items) && q.items.length >= 2 && q.items.length <= 4, q.id + " 阅读小题数量应在 2-4 道");
      (q.items || []).forEach((it, idx) => {
        const st = it.type || "choice";
        need(it.q, q.id + " 小题" + (idx + 1) + " 缺少题干");
        need(it.explain, q.id + " 小题" + (idx + 1) + " 缺少解析");
        if (st === "choice") {
          need(Array.isArray(it.opts) && typeof it.ans === "number", q.id + " 小题" + (idx + 1) + " 选择结构不完整");
        } else if (st === "fill") {
          need(Array.isArray(it.blanks) && it.blanks.length, q.id + " 小题" + (idx + 1) + " 填空结构不完整");
        } else if (st === "short") {
          need(Array.isArray(it.keywords) && it.sample, q.id + " 小题" + (idx + 1) + " 简答结构不完整");
        } else {
          errors.push(q.id + " 小题类型不支持: " + st);
        }
      });
    } else {
      errors.push(q.id + " 未知题型 " + type);
    }
  });

  TYPES.forEach((t) => need(counts[t] > 0, ch.id + " 缺少题型 " + t));
  need(counts.fill >= 4, ch.id + " 填空题不足 4 道");
  need(counts.reading >= 2, ch.id + " 阅读理解不足 2 篇");
  need(counts.short >= 2, ch.id + " 简答题不足 2 道");
  need(counts.dictation >= 2, ch.id + " 默写题不足 2 道");
  if (ch.id === "rev") {
    need(ch.questions.length >= 80, "期末综合大闯关题量不足 80，实际 " + ch.questions.length);
  } else {
    need(ch.questions.length >= 53 && ch.questions.length <= 70, ch.id + " 单元题量应在 53-70，实际 " + ch.questions.length);
  }
  total += ch.questions.length;
  stats.push({ id: ch.id, title: ch.title, total: ch.questions.length, counts });
});

need(total >= 500 && total <= 650, "全书总题量应在 500-650，实际 " + total);

const nonCont = [];
chapters.forEach((ch) => {
  (ch.questions || []).forEach((q) => {
    if ((q.type || "choice") === "reading" && isNonContinuous(q.passage)) nonCont.push(q.id);
  });
});
need(nonCont.length >= 4 && nonCont.length <= 6, "五年级非连续性文本应为 4-6 篇，实际 " + nonCont.length);

if (errors.length) {
  console.error("校验失败：");
  errors.forEach((e) => console.error(" - " + e));
  process.exit(1);
}

console.log("校验通过：9 章均含五种题型，结构完整。全书 " + total + " 题。");
stats.forEach((s) => {
  console.log(
    s.id + " " + s.title + " 共" + s.total +
    " 题 | 选择" + s.counts.choice +
    " 填空" + s.counts.fill +
    " 阅读" + s.counts.reading +
    " 简答" + s.counts.short +
    " 默写" + s.counts.dictation
  );
});
