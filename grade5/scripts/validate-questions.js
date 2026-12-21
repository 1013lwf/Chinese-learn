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
      need(q.passage && (q.passage.text || (q.passage.paras && q.passage.paras.length)), q.id + " 阅读理解缺少短文");
      const analogMark = String((q.passage && (q.passage.title || "")) + " " + (q.passage && (q.passage.source || "")));
      need(/课外类文/.test(analogMark), q.id + " 阅读材料须标注课外类文");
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
