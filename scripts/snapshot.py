"""Exercise the sample course in an isolated browser and capture the real UI."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def run(url, output, channel):
    output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=channel, headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("button", name="探索知识图").wait_for()
        page.screenshot(path=output / "courses.png", animations="disabled")
        page.get_by_role("button", name="探索知识图").click()

        def bubble(name):
            return page.locator("button.bubble").filter(has=page.get_by_text(name, exact=True))

        bubble("锁").click()
        expect(bubble("锁")).to_have_count(0)
        bubble("死锁").click()
        expect(bubble("一次性申请全部资源")).to_be_visible()
        page.locator("button.edge-dot").first.wait_for()
        page.screenshot(path=output / "map.png", animations="disabled")
        page.locator("button.edge-dot").first.click()
        expect(page.get_by_role("dialog")).to_contain_text("死锁")
        page.keyboard.press("Escape")
        bubble("死锁预防").click()
        drawer = page.get_by_role("dialog")
        expect(drawer).to_contain_text("课堂讲义")
        expect(drawer).to_contain_text("复习笔记")
        score = page.get_by_role("button", name="熟悉度 2 分")
        score.click()
        expect(score).to_have_attribute("aria-pressed", "true")
        page.get_by_role("button", name="关闭详情").click()
        page.reload()
        page.get_by_role("button", name="知识清单", exact=True).click()
        page.get_by_role("textbox", name="查找知识点").fill("死锁预防")
        expect(page.get_by_role("button", name="2 分", exact=True)).to_be_visible()
        expect(page.get_by_text("3 份卷 · 3 题", exact=True)).to_be_visible()
        page.set_viewport_size({"width": 390, "height": 844})
        page.screenshot(path=output / "mobile.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile page overflows"
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--out", type=Path, default=Path("output/snapshots"))
    parser.add_argument("--channel", help="Optional installed browser, e.g. msedge or chrome")
    options = parser.parse_args()
    run(options.url, options.out, options.channel)
    print(f"Checked graph navigation, source text, rating, exam counts and mobile layout. Snapshots: {options.out}")
