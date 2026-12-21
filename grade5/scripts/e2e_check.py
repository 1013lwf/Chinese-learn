#!/usr/bin/env python3
"""End-to-end checks for Grade 3 and Grade 5 under /Chinese-learn/."""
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


def strip_marks(text):
    import re
    return re.sub(r"\[\[([^\[\]]+)\]\]", r"\1", text or "")


def lookup(page, stem):
    q = page.evaluate(
        """(stem) => {
          const strip = (s) => String(s || "").replace(/\\[\\[([^\\[\\]]+)\\]\\]/g, "$1");
          for (const ch of (window.CHAPTERS || [])) {
            for (const q of (ch.questions || [])) {
              if (strip(q.q) === stem) return q;
            }
          }
          return null;
        }""",
        stem,
    )
    if not q:
        return None
    if q.get("opts"):
        q["opts"] = [strip_marks(opt) for opt in q["opts"]]
    for item in q.get("items") or []:
        if item.get("opts"):
            item["opts"] = [strip_marks(opt) for opt in item["opts"]]
    return q


def answer_current(page):
    stem = page.locator(".q-stem").first.inner_text()
    q = lookup(page, stem)
    if not q:
        fail("找不到题目：" + stem)
        return
    qtype = q.get("type") or "choice"
    if qtype == "choice":
        right = q["opts"][q["ans"]]
        page.locator(".opt", has_text=right).first.click()
    elif qtype == "fill":
        blanks = page.locator("[data-blank]")
        for i, blank in enumerate(q["blanks"]):
            blanks.nth(i).fill(blank["answers"][0])
        page.locator("#btn-submit").click()
    elif qtype == "short":
        page.locator("#answer-text").fill(q.get("sample") or "我结合课文认真作答，写出了要点。")
        page.locator("#btn-submit").click()
        if page.locator("#btn-self-ok").count():
            page.locator("#btn-self-ok").click()
    elif qtype == "dictation":
        page.locator("#answer-text").fill(q["answer"])
        page.locator("#btn-submit").click()
    elif qtype == "reading":
        for idx, item in enumerate(q["items"]):
            st = item.get("type") or "choice"
            box = page.locator(".subq").nth(idx)
            if st == "choice":
                right = item["opts"][item["ans"]]
                box.locator(".opt", has_text=right).first.click()
            elif st == "fill":
                inputs = box.locator("[data-blank]")
                for j, blank in enumerate(item["blanks"]):
                    inputs.nth(j).fill(blank["answers"][0])
            else:
                box.locator("textarea").fill(item.get("sample") or "我抓住短文内容作答，写出了要点。")
        page.locator("#btn-submit").click()
        if page.locator("[data-rself-ok]").count():
            for btn in page.locator("[data-rself-ok]").all():
                if btn.is_enabled():
                    btn.click()
    else:
        fail("未知题型 " + qtype)
        return
    page.wait_for_selector("#btn-next, #btn-self-ok, [data-rself-ok]", timeout=5000)
    if page.locator("#btn-self-ok").count() and page.locator("#btn-self-ok").is_enabled():
        page.locator("#btn-self-ok").click()
    page.wait_for_selector("#btn-next", timeout=5000)
    feedback = page.locator(".feedback").first.inner_text()
    if "回答正确" not in feedback and "错题怪被消灭" not in feedback and "已按你的自评" not in feedback:
        # short/reading may show self-eval success text inside feedback after click
        if "回答正确" not in page.locator(".qbox").inner_text() and "自评" not in page.locator(".qbox").inner_text():
            fail(qtype + " 作答后未显示正确反馈：" + feedback[:80])
    page.locator("#btn-next").click()


def practice_type(page, ch_id, qtype):
    page.goto(BASE + "/grade5/", wait_until="networkidle")
    page.locator(f'[data-play-type="{ch_id}"][data-type="{qtype}"]').click()
    page.wait_for_selector(".q-stem")
    answer_current(page)
    ok(f"五年级 {ch_id} {qtype} 作答完成")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        attach(page)

        # Grade 3 load + old save
        page.goto(BASE + "/", wait_until="networkidle")
        page.evaluate(
            """() => localStorage.setItem('chinese-learn-state-v1', JSON.stringify({
              xp: 88, stars: 7, muted: true, bestStars: {}, bestAcc: {}, cleared: {},
              lastRoundIds: {}, mistakes: {}, slayedCount: 0, totalCorrect: 3, maxCombo: 1,
              arcadeBest: 0, ownedAcc: [], equippedAcc: [], badges: [], lastTypeFilter: 'all'
            }))"""
        )
        page.reload(wait_until="networkidle")
        if "三年级上册" not in page.locator(".hero-title").inner_text():
            fail("三年级首页标题不正确")
        else:
            ok("三年级首页加载")
        stars = page.locator(".pill.stars").inner_text()
        if "7" not in stars:
            fail("三年级旧存档星星未保留：" + stars)
        else:
            ok("三年级旧存档保留")

        page.locator('a.gs-link[title="五年级上册"]').click()
        page.wait_for_url("**/grade5/**")
        page.wait_for_selector(".hero-title")
        if "五年级上册" not in page.locator(".hero-title").inner_text():
            fail("未能切到五年级")
        else:
            ok("三年级一键切到五年级")
        g5_stars = page.locator(".pill.stars").inner_text()
        if "7" in g5_stars:
            fail("五年级读到了三年级星星：" + g5_stars)
        else:
            ok("五年级进度独立")

        # enter chapter and answer five types
        page.locator('[data-lesson="u1"]').click()
        page.wait_for_selector(".kcard, .lesson, h2")
        ok("进入五年级第一单元学一学")
        page.locator('button[data-go="menu"]').first.click()

        for qtype in ["choice", "fill", "reading", "short", "dictation"]:
            practice_type(page, "u1", qtype)

        # create a mistake then open notebook
        page.goto(BASE + "/grade5/", wait_until="networkidle")
        page.locator('[data-play-type="u1"][data-type="choice"]').click()
        page.wait_for_selector(".opt")
        stem = page.locator(".q-stem").first.inner_text()
        q = lookup(page, stem)
        wrong = next(opt for i, opt in enumerate(q["opts"]) if i != q["ans"])
        page.locator(".opt", has_text=wrong).first.click()
        page.wait_for_selector("#btn-next")
        page.locator('button[data-go="menu"]').click()
        page.locator('[data-go="mistakes"]').click()
        page.wait_for_selector("text=错题本")
        if page.locator("#btn-slay").count() == 0:
            fail("错题本没有出现错题怪")
        else:
            ok("错题本记录错题")
            page.locator("#btn-slay").click()
            page.wait_for_selector(".q-stem")
            answer_current(page)
            ok("消灭错题怪流程可完成")

        # arcade
        page.goto(BASE + "/grade5/", wait_until="networkidle")
        page.locator('[data-go="arcade"]').click()
        page.wait_for_selector(".arcade-hud")
        # answer one arcade item if choice
        if page.locator("[data-aopt]").count():
            stem = page.locator(".q-stem").first.inner_text()
            q = lookup(page, stem)
            if q and (q.get("type") or "choice") == "choice":
                right = q["opts"][q["ans"]]
                page.locator(".opt", has_text=right).first.click()
        ok("极速大挑战可进入")

        # switch back
        page.goto(BASE + "/grade5/", wait_until="networkidle")
        page.locator('a.gs-link[title="三年级上册"]').click()
        page.wait_for_url(BASE + "/")
        page.wait_for_selector(".hero-title")
        if "三年级上册" not in page.locator(".hero-title").inner_text():
            fail("未能切回三年级")
        else:
            ok("五年级切回三年级")
        if "7" not in page.locator(".pill.stars").inner_text():
            fail("切回后三年级存档丢失")
        else:
            ok("切回后三年级存档仍在")

        # mobile overflow
        mobile = context.new_page()
        attach(mobile)
        mobile.set_viewport_size({"width": 390, "height": 844})
        mobile.goto(BASE + "/grade5/", wait_until="networkidle")
        overflow = mobile.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        if overflow > 1:
            fail(f"五年级移动端横向溢出 {overflow}px")
        else:
            ok("五年级移动端无横向溢出")
        mobile.goto(BASE + "/", wait_until="networkidle")
        overflow3 = mobile.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        if overflow3 > 1:
            fail(f"三年级移动端横向溢出 {overflow3}px")
        else:
            ok("三年级移动端无横向溢出")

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
    print("E2E 全部通过")


if __name__ == "__main__":
    main()
