"""Capture StudyLoop with disposable browser-local courses; no private data is read or written."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


MODEL = "deepseek-ai/DeepSeek-V4-Flash"


def structures_course():
    """Small, invented lecture and two exam papers for exercising the graph."""
    documents = [
        {"id": key, "name": name, "kind": kind, "status": "ready", "mode": mode}
        for key, name, kind, mode in [
            ("lecture", "树与线性结构.pdf", "material", "local"),
            ("notes", "遍历手记.md", "material", "curated"),
            ("paper-a", "练习卷 A.pdf", "exam", "model"),
            ("paper-b", "练习卷 B.pdf", "exam", None),
        ]
    ]
    documents[2]["agent"] = {
        "provider": "硅基流动", "model": MODEL, "stage": "done", "batch": 1, "batches": 1,
        "calls": 2, "repairs": 0, "lookups": 1, "tokens": None, "concepts": 0, "relations": 0,
        "questions": 2, "unmatched": 0,
    }
    questions = [
        {"id": str(i), "documentId": paper, "text": text, "conceptIds": ["level"]}
        for i, (paper, text) in enumerate([
            ("paper-a", "1. 写出图中二叉树的层序遍历结果。"),
            ("paper-a", "2. 层序遍历的辅助空间与树的宽度有什么关系？"),
            ("paper-b", "1. 如何用队列实现层序遍历？"),
        ])
    ]

    def node(key, name, parent=None, *excerpts):
        tested = key in {"tree", "binary", "level"}
        return {
            "id": key, "name": name, "parentId": parent, "rating": None,
            "summary": excerpts[0] if excerpts else "",
            "examCount": 2 if tested else 0, "questionCount": len(questions) if tested else 0,
            "sources": [{"documentId": doc["id"], "filename": doc["name"], "text": text}
                        for doc, text in zip(documents, excerpts)],
        }

    return {
        "id": "structures", "title": "数据结构", "documents": documents, "questions": questions,
        "concepts": [
            node("tree", "树"), node("linear", "线性表"), node("graph", "图"), node("sort", "排序"),
            node("binary", "二叉树", "tree", "每个结点至多有两个子结点。"),
            node("forest", "森林", "tree"), node("queue", "队列", "linear", "队列遵循先进先出原则。"),
            node("level", "层序遍历", "binary", "从根结点开始，自上而下、逐层访问各结点。",
                 "先把根结点入队。每取出一个结点，就把它的左右孩子依次放入队尾。"),
            node("inorder", "中序遍历", "binary", "先遍历左子树，再访问根，最后遍历右子树。"),
        ],
        "relations": [{"id": "fifo", "source": "level", "target": "queue",
                       "explanation": "层序遍历借助队列的先进先出顺序，先读完当前层，再读下一层。"}],
    }


def install_course_routes(page, errors):
    courses = {}
    config = {"provider": "本地规则", "model": None, "configured": True,
              "remote": False, "embeddings": False, "maxCallsPerBatch": 3}

    def summary(course):
        return {"id": course["id"], "title": course["title"],
                "documentCount": len(course["documents"]), "conceptCount": len(course["concepts"])}

    def respond(route):
        request = route.request
        path = urlsplit(request.url).path
        if request.method == "GET" and path == "/api/agent":
            return route.fulfill(json=config)
        if request.method == "GET" and path == "/api/courses":
            return route.fulfill(json=[summary(c) for c in courses.values()])
        if request.method == "POST" and path == "/api/courses":
            course = {"id": "networks", "title": request.post_data_json["title"],
                      "documents": [], "concepts": [], "questions": [], "relations": []}
            courses[course["id"]] = course
            return route.fulfill(status=201, json=summary(course))
        course = courses.get(path.removeprefix("/api/courses/"))
        if request.method == "GET" and course:
            return route.fulfill(json=course)
        if request.method == "PATCH" and path == "/api/courses/structures/concepts/level":
            node = next(n for n in courses["structures"]["concepts"] if n["id"] == "level")
            node["rating"] = request.post_data_json["rating"]
            return route.fulfill(json={"ok": True})
        if request.method == "POST" and path == "/api/courses/structures/documents/lecture/reanalyze":
            doc = courses["structures"]["documents"][0]
            if doc.get("agent"):
                errors.append("Duplicate reanalysis")
            doc.update(status="processing", agent={
                "provider": config["provider"], "model": config["model"], "stage": "verify",
                "batch": 1, "batches": 2, "calls": 1, "repairs": 0, "lookups": 0,
                "tokens": 435, "concepts": 0, "relations": 0, "questions": 0, "unmatched": 0,
            })
            return route.fulfill(status=202, json=doc)
        errors.append(f"Unexpected API request: {request.method} {path}")
        return route.fulfill(status=404, json={"detail": "Unexpected API request"})

    # Block unhandled requests too, so a snapshot can never modify a live course.
    page.route("**/api/**", respond)
    return courses, config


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
        library, config = install_course_routes(page, errors)
        with page.expect_response(lambda r: urlsplit(r.url).path == "/api/courses"):
            page.goto(url, wait_until="domcontentloaded")
        cards = page.locator("button.course-card")
        expect(cards).to_have_count(0)
        settings = page.locator("header").get_by_role("button", name="模型配置")
        model_dialog = page.get_by_role("dialog", name="模型配置")
        settings.click()
        expect(model_dialog).to_contain_text("不调用模型")
        expect(model_dialog.get_by_text("STUDYLOOP_PROVIDER=siliconflow", exact=False)).to_be_visible()
        page.keyboard.press("Escape")
        expect(model_dialog).to_be_hidden()
        config.update(provider="硅基流动", model=MODEL, remote=True, embeddings=True)
        settings.click()
        expect(model_dialog).to_contain_text(MODEL)
        page.screenshot(path=output / "agent.png", animations="disabled")
        page.keyboard.press("Escape")
        page.locator("header").get_by_role("button", name="新建课程").click()
        form = page.get_by_role("dialog")
        form.get_by_role("textbox", name="课程名称").fill("计算机网络")
        form.get_by_role("button", name="创建课程", exact=True).click()
        expect(page.get_by_role("heading", name="计算机网络", exact=True)).to_be_visible()
        expect(page.locator(".canvas-empty")).to_be_visible()
        # The second course is ready before returning to the library.
        course = structures_course()
        library[course["id"]] = course
        home = page.get_by_role("button", name="StudyLoop 课程首页")
        home.click()
        expect(cards).to_have_count(2)
        structures = cards.filter(has_text="数据结构")
        page.evaluate("document.fonts.ready.then(() => true)")
        page.screenshot(path=output / "courses.png", animations="disabled")
        structures.click()

        def bubble(name):
            return page.locator("button.bubble").filter(has=page.get_by_text(name, exact=True))

        # A quick second click during the split must not zoom or skip a level.
        bubble("树").dblclick()
        expect(bubble("树")).to_have_count(0)
        expect(bubble("二叉树")).to_be_visible()
        check_graph_fits(page)
        bubble("二叉树").click()
        expect(bubble("队列")).to_be_visible()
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
        expect(page.get_by_role("dialog")).to_contain_text("先进先出")
        page.keyboard.press("Escape")
        bubble("层序遍历").click()
        drawer = page.get_by_role("dialog")
        expect(drawer).to_contain_text("树与线性结构.pdf")
        expect(drawer).to_contain_text("遍历手记.md")
        expect(drawer).to_contain_text("依次放入队尾")
        score = page.get_by_role("button", name="熟悉度 2 分")
        with page.expect_response(lambda r: r.request.method == "PATCH" and "/concepts/" in r.url):
            score.click()
        expect(score).to_have_attribute("aria-pressed", "true")
        # A failed write must restore the last saved choice, even with optimistic feedback.
        score_url = "**/api/courses/structures/concepts/level"
        page.route(score_url, lambda route: route.fulfill(status=503, json={"detail": "验收模拟：本次评分未保存"}), times=1)
        page.get_by_role("button", name="熟悉度 4 分").click()
        expect(drawer).to_contain_text("本次评分未保存")
        expect(score).to_have_attribute("aria-pressed", "true")
        page.get_by_role("button", name="关闭详情").click()
        page.reload()
        page.get_by_role("button", name="知识清单", exact=True).click()
        page.get_by_role("textbox", name="查找知识点").fill("层序遍历")
        expect(page.get_by_role("button", name="2 分", exact=True)).to_be_visible()
        expect(page.get_by_text("2 份卷 · 3 题", exact=True)).to_be_visible()
        page.get_by_role("button", name="资料库", exact=True).click()
        expect(page.get_by_role("heading", name="课程资料", exact=True)).to_be_visible()
        page.keyboard.press("ArrowLeft")
        expect(page.get_by_role("textbox", name="查找知识点")).to_have_value("层序遍历")
        page.go_back()
        expect(page.get_by_role("heading", name="课程资料", exact=True)).to_be_visible()
        expect(page.locator(".upload-note")).to_contain_text("知识点名称和摘要")
        lecture = page.locator(".doc-item").filter(has_text="树与线性结构.pdf")
        expect(lecture).to_contain_text("本地规则")
        reanalyze = lecture.get_by_role("button", name="重新整理")
        confirm = page.get_by_role("dialog", name="重新整理")
        reanalyze.click()
        expect(confirm).to_contain_text("同名知识点的评分会保留")
        expect(confirm).to_contain_text("发送给硅基流动")
        confirm.get_by_role("button", name="取消").click()
        doc = course["documents"][0]
        assert doc["status"] == "ready", "reanalysis ran without confirmation"
        reanalyze.click()
        confirm.get_by_role("button", name="确认重新整理").click()
        expect(lecture).to_contain_text("核对原文 · 第 1/2 批")
        lecture.get_by_text("整理记录", exact=True).click()
        expect(lecture.get_by_text(MODEL, exact=False)).to_be_visible()
        page.screenshot(path=output / "materials.png", animations="disabled", full_page=True)
        doc.update(status="ready", mode="model")
        doc["agent"].update(stage="done", batch=2, calls=3, repairs=1, concepts=9, relations=1, tokens=1274)
        expect(lecture).to_contain_text("9 个知识点 · 1 条关系")
        expect(lecture).to_contain_text("修正 1 次")
        page.set_viewport_size({"width": 390, "height": 844})
        page.screenshot(path=output / "mobile-materials.png", animations="disabled", full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile materials overflow"
        page.locator(".upload-note").get_by_role("button", name="模型配置").click()
        expect(model_dialog).to_contain_text(MODEL)
        page.screenshot(path=output / "mobile-agent.png", animations="disabled")
        assert model_dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), "model dialog overflows"
        page.keyboard.press("Escape")
        expect(model_dialog).to_be_hidden()
        page.go_forward()
        expect(page.get_by_role("textbox", name="查找知识点")).to_have_value("层序遍历")
        expect(page.get_by_role("button", name="2 分", exact=True)).to_be_visible()
        page.screenshot(path=output / "mobile.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile page overflows"
        page.emulate_media(reduced_motion="reduce")
        page.get_by_role("button", name="知识图谱", exact=True).click()
        bubble("树").click()
        bubble("二叉树").click()
        expect(bubble("层序遍历")).to_be_visible()
        check_graph_fits(page)
        page.screenshot(path=output / "mobile-map.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile graph overflows"
        home.click()
        expect(cards).to_have_count(2)
        page.screenshot(path=output / "mobile-home.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mobile home overflows"
        structures.press("Enter")
        bubble("树").press("Enter")
        expect(bubble("二叉树")).to_be_focused()
        bubble("二叉树").press("Enter")
        expect(bubble("层序遍历")).to_be_focused()
        page.get_by_role("button", name="上一层", exact=True).press("Enter")
        expect(bubble("二叉树")).to_be_focused()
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
