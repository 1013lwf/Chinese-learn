#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const TEXTBOOK = {
  g3: [
    "大青树下的小学", "花的学校", "不懂就要问", "铺满金色巴掌的水泥道", "秋天的雨",
    "听听，秋的声音", "总也倒不了的老屋", "犟龟", "小狗学叫", "宝葫芦的秘密",
    "在牛肚子里旅行", "一块奶酪", "搭船的鸟", "金色的草地", "富饶的西沙群岛",
    "海滨小城", "美丽的小兴安岭", "香港，璀璨的明珠", "大自然的声音", "读不完的大书",
    "司马光", "一定要争气", "手术台就是阵地", "一个粗瓷大碗"
  ],
  g5: [
    "桂花雨", "落花生", "珍珠鸟", "冀中的地道战", "将相和", "什么比猎豹的速度更快",
    "诺曼底号", "猎人海力布", "牛郎织女", "少年中国说", "圆明园的毁灭", "梅兰芳蓄须",
    "太阳", "金字塔", "慈母情深", "父爱之舟", "第一场雪", "白鹭", "古人谈读书",
    "忆读书", "走遍天下书为侣", "蝉", "长相思"
  ]
};

const DISTINCT = {
  g3: [
    "从山坡上，从坪坝里", "花孩子们", "学问学问，不懂就要问", "金色的小巴掌",
    "秋天的雨，是一把钥匙", "总也倒不了的老屋", "我的决定是不可改变的",
    "红头和青头", "蚂蚁队长", "搭船的鸟", "金色的草地", "海防前哨",
    "风是大自然的音乐家", "群儿戏于庭", "手术台就是阵地"
  ],
  g5: [
    "摇花乐", "桂花纷纷落下来", "虽然不好看，可是很有用", "信赖，往往创造出美好的境界",
    "完璧归赵", "猎人海力布", "死去元知万事空", "一百三十万个地球",
    "我的母亲。我的母亲", "白鹭实在是一首诗", "读书有三到"
  ]
};

function load(root, files) {
  const context = { window: { CHAPTERS: [] }, console };
  vm.createContext(context);
  files.forEach((file) => {
    const code = fs.readFileSync(path.join(root, file), "utf8");
    vm.runInContext(code, context, { filename: file });
  });
  return context.window.CHAPTERS || [];
}

function hanCount(text) {
  return (String(text || "").match(/[\u4e00-\u9fff]/g) || []).length;
}

function passageText(passage) {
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

function checkGrade(label, root, files, titles, phrases, minLen, maxLen) {
  const chapters = load(root, files);
  const errors = [];
  const ids = new Set();
  let readingCount = 0;

  chapters.forEach((ch) => {
    (ch.questions || []).forEach((q) => {
      if (!q.id) errors.push(label + " 存在无 id 题目");
      if (ids.has(q.id)) errors.push(label + " 重复题号 " + q.id);
      ids.add(q.id);
      if ((q.type || "choice") !== "reading") return;
      readingCount += 1;
      const passage = q.passage || {};
      const title = String(passage.title || "");
      const source = String(passage.source || "");
      const text = passageText(passage);
      const mark = title + " " + source;
      if (!/课外类文/.test(mark)) errors.push(q.id + " 未标注课外类文");
      if (!title) errors.push(q.id + " 缺少文章标题");
      if (!text.trim()) errors.push(q.id + " 短文为空");
      const n = hanCount(text);
      if (n < minLen || n > maxLen) errors.push(q.id + " 字数 " + n + " 不在 " + minLen + "-" + maxLen);
      titles.forEach((name) => {
        if (title.indexOf(name) !== -1) errors.push(q.id + " 标题与课内篇目雷同：" + name);
      });
      phrases.forEach((phrase) => {
        if (text.indexOf(phrase) !== -1) errors.push(q.id + " 正文与课内原文雷同：" + phrase);
      });
      if (!q.q || !q.explain) errors.push(q.id + " 阅读题干或解析为空");
      (q.items || []).forEach((it, idx) => {
        if (!it.q || !it.explain) errors.push(q.id + " 小题" + (idx + 1) + " 空字段");
        if ((it.type || "choice") === "choice" && (!Array.isArray(it.opts) || typeof it.ans !== "number")) {
          errors.push(q.id + " 小题" + (idx + 1) + " 选择结构不完整");
        }
        if (it.type === "fill") {
          if (!Array.isArray(it.blanks) || !it.blanks.length) errors.push(q.id + " 小题" + (idx + 1) + " 填空为空");
          (it.blanks || []).forEach((b, bi) => {
            if (!Array.isArray(b.answers) || !b.answers.length) errors.push(q.id + " 小题" + (idx + 1) + " 第" + (bi + 1) + "空无答案");
          });
        }
        if (it.type === "short" && (!Array.isArray(it.keywords) || !it.sample)) {
          errors.push(q.id + " 小题" + (idx + 1) + " 简答结构不完整");
        }
      });
    });
  });

  return { readingCount, errors, totalIds: ids.size };
}

const repo = path.join(__dirname, "..");
const g3 = checkGrade(
  "三年级",
  repo,
  ["chapters.js", "questions-extra.js", "questions-exam.js", "readings-analog.js", "questions-deepen.js", "questions-skills.js", "questions-clarity.js"],
  TEXTBOOK.g3,
  DISTINCT.g3,
  220,
  420
);
const g5 = checkGrade(
  "五年级",
  path.join(repo, "grade5"),
  ["chapters.js", "questions-extra.js", "questions-exam.js", "readings-analog.js", "questions-deepen.js", "questions-skills.js", "questions-clarity.js"],
  TEXTBOOK.g5,
  DISTINCT.g5,
  320,
  600
);

const errors = g3.errors.concat(g5.errors);
if (g3.readingCount !== 27) errors.push("三年级阅读篇数应为 27，实际 " + g3.readingCount);
if (g5.readingCount !== 29) errors.push("五年级阅读篇数应为 29，实际 " + g5.readingCount);

if (errors.length) {
  console.error("课外类文检查失败：");
  errors.forEach((e) => console.error(" - " + e));
  process.exit(1);
}

console.log("课外类文检查通过：三年级 " + g3.readingCount + " 篇，五年级 " + g5.readingCount + " 篇；无课内原文雷同、无空字段、无重复题号。");
