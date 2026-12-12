import io
import json
import zipfile

import httpx
import pytest
from pptx import Presentation
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app import extractor
from app.document_text import read_text


@pytest.fixture(autouse=True)
def disable_external_calls(monkeypatch):
    monkeypatch.delenv("STUDYLOOP_PROVIDER", raising=False)
    monkeypatch.delenv("STUDYLOOP_MODEL", raising=False)
    monkeypatch.delenv("STUDYLOOP_OCR", raising=False)


def test_text_graph_retains_verbatim_excerpts_and_nested_concepts():
    original = "# 同步\n## 死锁\n### 死锁预防\n一次性申请全部资源可以破坏请求与保持条件，从而预防死锁。"
    graph = extractor.extract_document(original.encode(), "操作系统.md", "material", ["一次性申请全部资源"])
    nodes = {x["name"]: x for x in graph["concepts"]}
    assert nodes["死锁预防"]["parent"] == "死锁"
    assert nodes["死锁"]["parent"] == "同步"
    assert all(q in original for node in nodes.values() for q in node["quotes"])
    assert any(r["evidence"] in original and r["source"] == "一次性申请全部资源" for r in graph["relations"])
    assert graph["mode"] == "local"


def test_model_missing_an_explicit_edge_and_reverse_duplicates(monkeypatch):
    statement = "一次性申请全部资源破坏了请求与保持条件，从而实现死锁预防。"
    document = f"# 并发控制\n## 死锁预防\n死锁预防是通过破坏死锁的必要条件来避免死锁的策略。\n## 一次性申请全部资源\n{statement}"
    names = ["并发控制", "死锁预防", "一次性申请全部资源"]
    model_result = {
        "concepts": [{"name": n, "parent": None, "summary": n, "quotes": [n]} for n in names],
        "relations": [], "questions": [],
    }
    monkeypatch.setenv("STUDYLOOP_MODEL", "test-model")
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    monkeypatch.setattr(extractor, "_complete", lambda *args: model_result)
    graph = extractor.extract_document(document.encode(), "并发控制.md", "material", [])
    explicit = {"source": names[2], "target": names[1], "evidence": statement, "explanation": statement}
    assert graph["mode"] == "model" and graph["relations"] == [explicit]

    preferred = dict(explicit, source=names[1], target=names[2], explanation="死锁预防可以通过一次性申请全部资源实现。")
    model_result["relations"] = [preferred, explicit]
    assert extractor.extract_document(document.encode(), "并发控制.md", "material", [])["relations"] == [preferred]


def test_listing_two_concepts_even_with_relation_words_does_not_create_an_edge():
    names = ["死锁预防", "一次性申请全部资源"]
    listing = "# 并发控制\n## 死锁预防\n## 一次性申请全部资源\n本讲义包含死锁预防、一次性申请全部资源两节。"
    assert extractor.extract_document(listing.encode(), "讲义.md", "material", names)["relations"] == []


def test_exam_preserves_numbered_questions_and_matches_multiple_topics():
    original = "模拟试卷\n1. 比较死锁和饥饿。\n请给出一个例子。\n2. 什么是死锁？\n3. 自选题。"
    graph = extractor.extract_document(original.encode(), "模拟.txt", "exam", ["死锁", "饥饿"])
    assert [q["concepts"] for q in graph["questions"]] == [["死锁", "饥饿"], ["死锁"], []]
    assert graph["questions"][0]["text"] == "1. 比较死锁和饥饿。\n请给出一个例子。"


def test_unclassified_exam_item_stays_available_for_correction():
    passages = {1: "1. 说明死锁的必要条件。", 2: "2. 列举缺页中断的处理步骤。"}
    raw = {"concepts": [], "relations": [], "questions": [{"question_id": 1, "concepts": ["死锁"]}]}
    grounded = extractor._resolve_references(raw, passages, "exam")
    result = extractor._validate_output(grounded, "\n".join(passages.values()), ["死锁", "缺页中断"], "exam")
    assert result["questions"] == [{"text": passages[1], "concepts": ["死锁"]},
                                   {"text": passages[2], "concepts": ["缺页中断"]}]


def test_source_headings_and_body_survive_a_flat_model_response():
    body = "访问的页未装入内存时会发生缺页中断。"
    text = "# 内存管理\n## 缺页中断\n" + body
    raw = {"concepts": [{"name": title, "parent": None, "summary": title, "quotes": [title]}
                        for title in ("内存管理", "缺页中断", body)], "relations": [], "questions": []}
    graph = extractor._apply_outline(raw, text)
    nodes = {n["name"]: n for n in graph["concepts"]}
    assert nodes.keys() == {"内存管理", "缺页中断"}
    assert nodes["缺页中断"]["parent"] == "内存管理"
    assert body in nodes["缺页中断"]["quotes"]


def test_pptx_title_and_table_are_recovered_without_losing_source_words():
    slides = Presentation()
    slide = slides.slides.add_slide(slides.slide_layouts[5])
    slide.shapes.title.text = "银行家算法"
    table = slide.shapes.add_table(1, 2, 0, 1000000, 4000000, 1000000).table
    table.cell(0, 0).text = "请求"
    table.cell(0, 1).text = "检查安全状态"
    output = io.BytesIO()
    slides.save(output)
    result = extractor.extract_document(output.getvalue(), "讲义.pptx", "material", [])
    node = next(x for x in result["concepts"] if x["name"] == "银行家算法")
    assert any("检查安全状态" in q for q in node["quotes"])


def test_real_pdf_text_layer():
    writer = PdfWriter()
    page = writer.add_blank_page(200, 200)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                             NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({
        NameObject("/F1"): font})})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 10 80 Td (Deadlock prevention) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    buf = io.BytesIO()
    writer.write(buf)
    assert read_text(buf.getvalue(), "notes.pdf") == "Deadlock prevention"


def test_oversized_pptx_member_fails_before_parsing(monkeypatch):
    from app import document_text

    monkeypatch.setattr(document_text, "MAX_ZIP_BYTES", 8)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("ppt/slides/slide1.xml", "x" * 32)
    with pytest.raises(ValueError, match="解压"):
        read_text(buf.getvalue(), "slides.pptx")


@pytest.mark.parametrize("fenced", [False, True], ids=["json", "local-model-markdown"])
def test_model_http_path_rejects_fabricated_evidence_and_cyclic_hierarchy(monkeypatch, fenced):
    text = "事务隔离保护并发执行的一致性。隔离级别描述可观察的现象。"
    raw = {
        "concepts": [
            {"name": "事务隔离", "parent": "隔离级别", "summary": "隔离事务。", "quote_ids": [1, 955]},
            {"name": "隔离级别", "parent": "事务隔离", "summary": "描述允许的现象。", "quote_ids": [2]},
            {"name": "缺乏证据", "quote_ids": [9483]},
        ],
        "relations": [{"source": "事务隔离", "target": "隔离级别", "explanation": "关联", "evidence_id": 0}],
        "questions": [],
    }

    def serve(request):
        assert str(request.url) == "https://model.example/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer test-only"
        body = json.loads(request.content)
        assert body["model"] == "test-model"
        sent_passages = json.loads(body["messages"][-1]["content"])["passages"]
        assert "".join(p["text"] for p in sent_passages) == text
        content = json.dumps(raw)
        if fenced:
            content = "```json\n" + content + "\n```"
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    monkeypatch.setenv("STUDYLOOP_MODEL", "test-model")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://model.example/v1")
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    client = httpx.Client
    monkeypatch.setattr(httpx, "Client", lambda **kwargs: client(transport=httpx.MockTransport(serve), **kwargs))
    graph = extractor.extract_document(text.encode(), "notes.txt", "material", [])
    assert graph["mode"] == "model"
    assert {node["name"] for node in graph["concepts"]} == {"事务隔离", "隔离级别"}
    assert any(node["parent"] is None for node in graph["concepts"])
    assert graph["relations"] == []
    assert all(q in text for node in graph["concepts"] for q in node["quotes"])
