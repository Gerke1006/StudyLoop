"""Exercise the sample course in an isolated browser and capture the real UI."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_graph_fits(page):
    """Only use on a fresh, automatically framed level, before the user pans."""
    fits = page.locator(".canvas:visible").evaluate("""async canvas => {
      const deadline = performance.now() + 6000;
      let previous = "", still = 0;
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
        const frame = canvas.getBoundingClientRect();
        const boxes = [...canvas.querySelectorAll("button.bubble")].map(b => b.getBoundingClientRect());
        const inside = boxes.length && boxes.every(b => b.width > 0 &&
          b.left >= frame.left - 1 && b.right <= frame.right + 1 &&
          b.top >= frame.top - 1 && b.bottom <= frame.bottom + 1);
        const signature = boxes.map(b => [b.x,b.y,b.width].map(Math.round).join(",")).join(";");
        still = inside && signature === previous ? still + 1 : 0;
        if (still >= 4) return true;
        previous = signature;
      }
      return false;
    }""")
    assert fits, "a knowledge bubble settled outside the visible graph"


def run(url, output, channel):
    output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=channel, headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url, wait_until="domcontentloaded")
        topics = page.locator("button.topic-jump")
        topics.first.wait_for()
        page.evaluate("document.fonts.ready.then(() => true)")
        page.screenshot(path=output / "courses.png", animations="disabled")
        page.get_by_role("button", name="探索知识图").click()

        def bubble(name):
            return page.locator("button.bubble").filter(has=page.get_by_text(name, exact=True))

        # A quick second click during the split must not zoom or skip a level.
        bubble("锁").dblclick()
        expect(bubble("锁")).to_have_count(0)
        expect(bubble("死锁")).to_be_visible()
        check_graph_fits(page)
        bubble("死锁").click()
        expect(bubble("一次性申请全部资源")).to_be_visible()
        page.locator("button.edge-dot").first.wait_for()
        check_graph_fits(page)
        page.evaluate("document.fonts.ready.then(() => true)")
        page.screenshot(path=output / "map.png", animations="disabled")
        # A tightly framed, real screenshot for the project gallery.
        buttons = page.locator(".canvas:visible button.bubble")
        crop = buttons.evaluate_all("""nodes => {
          const rects = nodes.map(n => n.getBoundingClientRect());
          const frame = nodes[0].closest(".canvas").getBoundingClientRect();
          const x = Math.max(frame.left, Math.min(...rects.map(b => b.left)) - 24);
          const y = Math.max(frame.top, Math.min(...rects.map(b => b.top)) - 24);
          return {x: x + scrollX, y: y + scrollY,
            width: Math.min(frame.right, Math.max(...rects.map(b => b.right)) + 24) - x,
            height: Math.min(frame.bottom, Math.max(...rects.map(b => b.bottom)) + 24) - y};
        }""")
        page.screenshot(path=output / "map-detail.png", clip=crop, animations="disabled")
        page.locator("button.edge-dot").first.click()
        expect(page.get_by_role("dialog")).to_contain_text("死锁")
        page.keyboard.press("Escape")
        bubble("死锁预防").click()
        drawer = page.get_by_role("dialog")
        expect(drawer).to_contain_text("课堂讲义")
        expect(drawer).to_contain_text("复习笔记")
        score = page.get_by_role("button", name="熟悉度 2 分")
        with page.expect_response(lambda r: r.request.method == "PATCH" and "/concepts/" in r.url):
            score.click()
        expect(score).to_have_attribute("aria-pressed", "true")
        # A failed write must restore the last saved choice, even with optimistic feedback.
        score_url = "**/api/courses/demo/concepts/*"
        page.route(score_url, lambda route: route.fulfill(status=503, json={"detail": "验收模拟：本次评分未保存"}))
        page.get_by_role("button", name="熟悉度 4 分").click()
        expect(drawer).to_contain_text("本次评分未保存")
        expect(score).to_have_attribute("aria-pressed", "true")
        page.unroute(score_url)
        page.get_by_role("button", name="关闭详情").click()
        page.reload()
        page.get_by_role("button", name="知识清单", exact=True).click()
        page.get_by_role("textbox", name="查找知识点").fill("死锁预防")
        expect(page.get_by_role("button", name="2 分", exact=True)).to_be_visible()
        expect(page.get_by_text("3 份卷 · 3 题", exact=True)).to_be_visible()
        page.get_by_role("button", name="资料库", exact=True).click()
        expect(page.get_by_role("heading", name="课程资料", exact=True)).to_be_visible()
        page.keyboard.press("ArrowLeft")
        expect(page.get_by_role("textbox", name="查找知识点")).to_have_value("死锁预防")
        page.go_back()
        expect(page.get_by_role("heading", name="课程资料", exact=True)).to_be_visible()
        page.go_forward()
        expect(page.get_by_role("textbox", name="查找知识点")).to_have_value("死锁预防")
        page.set_viewport_size({"width": 390, "height": 844})
        page.screenshot(path=output / "mobile.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile page overflows"
        page.emulate_media(reduced_motion="reduce")
        page.get_by_role("button", name="知识图谱", exact=True).click()
        bubble("锁").click()
        bubble("死锁").click()
        expect(bubble("死锁预防")).to_be_visible()
        check_graph_fits(page)
        page.screenshot(path=output / "mobile-map.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile graph overflows"
        page.get_by_role("button", name="StudyLoop 课程首页").click()
        topics.first.wait_for()
        page.screenshot(path=output / "mobile-home.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile home overflows"
        topics.filter(has_text="锁").first.press("Enter")
        expect(bubble("死锁")).to_be_focused()
        bubble("死锁").press("Enter")
        expect(bubble("死锁的必要条件")).to_be_focused()
        page.get_by_role("button", name="上一层", exact=True).press("Enter")
        expect(bubble("死锁")).to_be_focused()
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--out", type=Path, default=Path("output/snapshots"))
    parser.add_argument("--channel", help="Optional installed browser, e.g. msedge or chrome")
    options = parser.parse_args()
    run(options.url, options.out, options.channel)
    print(f"Checked navigation, original text, rating rollback, filters, keyboard, exam counts and mobile layout. Snapshots: {options.out}")
