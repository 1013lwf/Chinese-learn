#!/usr/bin/env python3
"""Verify Grade 3 / Grade 5 upgrade: usage writing, readings, mascot, dots, daily feedback."""
from __future__ import annotations

import json
import sys
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8765/Chinese-learn"
errors = []
console_errors = []
page_errors = []
not_found = []


def attach(page):
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))
    page.on("response", lambda resp: not_found.append(resp.url) if resp.status == 404 else None)


def fail(msg):
    errors.append(msg)
    print("FAIL:", msg)


def ok(msg):
    print("OK:", msg)


def overflow(page):
    return page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")


def open_topic(page, url, topic_name):
    page.goto(url, wait_until="networkidle")
    page.locator(".topic-chip, .mode-card, button, a").filter(has_text=topic_name).first.click()
    page.wait_for_selector(".q-stem")


def check_usage(page, url, label):
    page.goto(url, wait_until="networkidle")
    chip = page.locator('[data-topic="usage"]')
    if chip.count() == 0:
        fail(label + " 首页找不到词句段运用入口")
        return
    chip.first.click()
    page.wait_for_selector(".q-stem")
    if page.locator(".opt").count():
        fail(label + " 词句段运用仍出现选择题")
    if page.locator("#answer-text").count() == 0:
        fail(label + " 词句段运用没有小练笔输入框")
        return
    if page.locator(".usage-goal").count() == 0 or page.locator(".usage-tips").count() == 0:
        fail(label + " 词句段运用缺少目标或小贴士")
    sample = page.evaluate(
        """() => {
          const stem = document.querySelector('.q-stem').innerText;
          for (const ch of (window.CHAPTERS || [])) {
            for (const q of (ch.questions || [])) {
              const strip = (s) => String(s || '').replace(/\\[\\[([^\\[\\]]+)\\]\\]/g, '$1');
              if (strip(q.q) === stem) return q.sample || '';
            }
          }
          return '';
        }"""
    )
    page.locator("#answer-text").fill(sample or "我按单元目标写出了完整的一段话，句子通顺。")
    page.locator("#btn-submit").click()
    page.wait_for_selector(".sample-box, .points-box")
    box = page.locator(".qbox").inner_text()
    if "优秀范例" not in box or "评分要点自查清单" not in box:
        fail(label + " 提交后未显示范例或自查清单")
    else:
        ok(label + " 词句段运用小练笔可提交并看到范例与要点")
    if overflow(page) > 1:
        fail(label + " 词句段运用页面横向溢出")


def find_reading(page, pred):
    return page.evaluate(
        """(pred) => {
          const fn = eval(pred);
          for (const ch of (window.CHAPTERS || [])) {
            for (const q of (ch.questions || [])) {
              if ((q.type || '') === 'reading' && fn(q)) return q.id;
            }
          }
          return null;
        }""",
        pred,
    )


def current_reading_id(page):
    return page.evaluate(
        """() => {
          const title = document.querySelector('.read-card strong') ? document.querySelector('.read-card strong').innerText : '';
          for (const ch of (window.CHAPTERS || [])) {
            for (const q of (ch.questions || [])) {
              if ((q.type || '') === 'reading' && q.passage && q.passage.title === title) return q.id;
            }
          }
          return '';
        }"""
    )


def open_reading_by_id(page, url, qid):
    page.goto(url, wait_until="networkidle")
    ch_id = page.evaluate(
        """(qid) => {
          for (const ch of (window.CHAPTERS || [])) {
            if ((ch.questions || []).some((q) => q.id === qid)) return ch.id;
          }
          return 'u1';
        }""",
        qid,
    )
    page.locator(f'[data-play-type="{ch_id}"][data-type="reading"]').click()
    page.wait_for_selector(".read-card")
    for _ in range(16):
        if current_reading_id(page) == qid:
            return True
        if page.locator("#btn-reroll").count():
            page.locator("#btn-reroll").click()
            page.wait_for_selector(".read-card")
        else:
            break
    return current_reading_id(page) == qid


def check_readings(page, url, label):
    page.goto(url, wait_until="networkidle")
    ids = page.evaluate(
        """() => {
          const out = { narrative: null, science: null, material: null };
          for (const ch of (window.CHAPTERS || [])) {
            for (const q of (ch.questions || [])) {
              if ((q.type || '') !== 'reading') continue;
              const g = (q.passage && q.passage.genre) || '';
              const mats = q.passage && q.passage.materials;
              if (!out.material && mats && mats.length) out.material = q.id;
              if (!out.science && /说明/.test(g)) out.science = q.id;
              if (!out.narrative && /记叙|故事|写景|童话|散文|人物/.test(g)) out.narrative = q.id;
            }
          }
          return out;
        }"""
    )
    for kind, qid in ids.items():
        if not qid:
            fail(label + " 找不到" + kind + "阅读")
            continue
        found = open_reading_by_id(page, url, qid)
        card = page.locator(".read-card")
        if not found or card.count() == 0:
            fail(label + " 未能打开指定阅读 " + qid)
            continue
        text = card.inner_text()
        if "文体：" not in text:
            fail(label + " 阅读未显示文体标签 " + qid)
        if kind == "material":
            if page.locator(".mat-card").count() < 2:
                fail(label + " 非连续性文本材料卡片不足")
            if page.locator(".mat-table").count() == 0:
                fail(label + " 非连续性文本未渲染表格")
        else:
            if page.locator(".para-no").count() < 4:
                fail(label + " 普通阅读自然段序号不足 " + qid)
        if overflow(page) > 1:
            fail(label + " 阅读页横向溢出 " + qid)
        else:
            ok(label + " " + kind + " 阅读渲染正常 " + qid)


def check_grade5_features(page):
    page.goto(BASE + "/grade5/", wait_until="networkidle")
    body = page.locator("body").inner_text()
    if "自陈怡格" not in body:
        fail("五年级未显示自陈怡格")
    else:
        ok("五年级显示自陈怡格")
    if page.locator(".mascot-svg").count() == 0:
        fail("五年级未见笑脸吉祥物")
    found_dot = False
    for qtype in ["choice", "fill"]:
        page.goto(BASE + "/grade5/", wait_until="networkidle")
        page.locator(f'[data-play-type="u1"][data-type="{qtype}"]').click()
        page.wait_for_selector(".q-stem")
        for _ in range(12):
            if page.locator(".dot-char").count() > 0:
                found_dot = True
                break
            if page.locator("#btn-reroll").count():
                page.locator("#btn-reroll").click()
                page.wait_for_selector(".q-stem")
            else:
                break
        if found_dot:
            break
    if not found_dot:
        fail("五年级加点字圆点未出现")
    else:
        ok("五年级加点字圆点正常")
    page.goto(BASE + "/grade5/", wait_until="networkidle")
    if page.locator("#btn-daily-open").count() == 0:
        fail("五年级首页没有今日学习反馈入口")
    else:
        page.locator("#btn-daily-open").click()
        page.wait_for_selector("#daily-title, .daily-mask")
        if "今日学习反馈" not in page.locator("body").inner_text():
            fail("五年级今日学习反馈弹窗未打开")
        else:
            ok("五年级今日学习反馈弹窗正常")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        for width, height, tag in [(1280, 800, "桌面"), (390, 844, "竖屏")]:
            context = browser.new_context(viewport={"width": width, "height": height})
            page = context.new_page()
            attach(page)
            check_usage(page, BASE + "/", "三年级" + tag)
            check_usage(page, BASE + "/grade5/", "五年级" + tag)
            check_readings(page, BASE + "/", "三年级" + tag)
            check_readings(page, BASE + "/grade5/", "五年级" + tag)
            if overflow(page) > 1:
                fail(tag + " 结束页横向溢出")
            context.close()

        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        attach(page)
        check_grade5_features(page)
        # old save compatibility
        page.goto(BASE + "/", wait_until="networkidle")
        page.evaluate(
            """() => localStorage.setItem('chinese-learn-state-v1', JSON.stringify({
              xp: 88, stars: 7, muted: true, bestStars: {}, bestAcc: {}, cleared: {},
              lastRoundIds: {}, mistakes: {}, slayedCount: 0, totalCorrect: 3, maxCombo: 1,
              arcadeBest: 0, ownedAcc: [], equippedAcc: [], badges: [], lastTypeFilter: 'all'
            }))"""
        )
        page.reload(wait_until="networkidle")
        if "7" not in page.locator(".pill.stars").inner_text():
            fail("三年级旧存档星星未保留")
        else:
            ok("三年级旧存档保留")
        browser.close()

    if console_errors:
        fail("console error: " + " | ".join(console_errors[:8]))
    else:
        ok("0 console error")
    if page_errors:
        fail("page error: " + " | ".join(page_errors[:8]))
    else:
        ok("0 page error")
    if not_found:
        fail("404: " + " | ".join(not_found[:8]))
    else:
        ok("0 个 404 请求")

    if errors:
        print(json.dumps({"errors": errors}, ensure_ascii=False, indent=2))
        sys.exit(1)
    print("升级验证全部通过")


if __name__ == "__main__":
    main()
