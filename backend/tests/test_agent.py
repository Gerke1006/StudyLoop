"""Replay model decisions without a real provider, database or course files."""
import json

import httpx
import pytest

from app.extractor import extract_document


@pytest.fixture
def responses(monkeypatch):
    monkeypatch.setenv("STUDYLOOP_PROVIDER", "siliconflow")
    monkeypatch.setenv("SILICONFLOW_API_KEY", "mock-only")
    replies, requests = [], []

    def serve(request):
        body = json.loads(request.content)
        assert body["enable_thinking"] is False
        requests.append(body)
        answer = replies.pop(0)
        return httpx.Response(200, json={"choices": [{"message": answer}], "usage": {"total_tokens": 41}})

    client = httpx.Client
    monkeypatch.setattr(httpx, "Client", lambda **kw: client(transport=httpx.MockTransport(serve), **kw))
    return replies, requests


def answer(reference):
    return {"content": json.dumps({"concepts": [{"name": "松弛", "quote_ids": [reference]}],
                                    "relations": [], "questions": []})}


def test_search_is_scoped_then_bad_evidence_is_repaired_once(responses):
    replies, requests = responses
    terms = [f"章节{i}" for i in range(25)] + ["最短路径", "最长路径"]
    replies.extend([
        {"tool_calls": [{"id": "call_1", "type": "function", "function": {
            "name": "search_course_concepts", "arguments": json.dumps({"keyword": "最短"})}}]},
        answer(5000), answer(1),
    ])
    events = []
    text = "松弛是改进到达某点的距离估计。"
    result = extract_document(text.encode(), "笔记.txt", "material", terms, notify=events.append)
    assert len(requests) == 3
    assert requests[0]["tools"][0]["function"]["name"] == "search_course_concepts"
    assert "最短路径" not in requests[0]["messages"][1]["content"]
    tool = requests[1]["messages"][-1]
    assert tool["role"] == "tool" and tool["tool_call_id"] == "call_1"
    assert json.loads(tool["content"]) == ["最短路径"]
    assert all("tools" not in body for body in requests[1:])
    assert "quote_ids" in requests[2]["messages"][0]["content"].split("上一份答案")[-1]
    assert result["concepts"][0]["quotes"] == [text]
    report = result["agent"]
    assert (report["calls"], report["repairs"], report["lookups"], report["tokens"]) == (3, 1, 1, 123)
    assert [e["stage"] for e in events if e["stage"] in ("lookup", "repair")] == ["lookup", "repair"]
    assert all("mock-only" not in str(e) and text not in str(e) for e in events)


@pytest.mark.parametrize("bad", [answer(404), {"content": "{bad"}, {"tool_calls": [
    {"id": "unknown", "function": {"name": "read_file", "arguments": "{}"}}]}])
def test_never_loops_or_runs_unapproved_tools(responses, bad):
    replies, requests = responses
    replies.extend([bad, bad])
    with pytest.raises(ValueError, match="纠正后仍未通过"):
        extract_document("松弛是算法的一步。".encode(), "讲义.txt", "material", [])
    assert len(requests) == 2


def test_unknown_exam_topic_remains_uncategorized_without_extra_calls(responses):
    replies, requests = responses
    replies.append({"content": json.dumps({"concepts": [], "relations": [], "questions": [
        {"question_id": 1, "concepts": ["未收录"]}]})})
    paper = "1. 简述算法的步骤。\n2. 自由发挥。"
    result = extract_document(paper.encode(), "考试.txt", "exam", ["栈"])
    assert len(requests) == 1 and result["agent"]["unmatched"] == 2
    assert [q["text"] for q in result["questions"]] == paper.splitlines()


def test_separate_embedding_credentials_cannot_follow_a_changed_chat_endpoint(monkeypatch):
    from app.semantic import embed

    monkeypatch.setenv("STUDYLOOP_PROVIDER", "siliconflow")
    monkeypatch.setenv("SILICONFLOW_API_KEY", "mock-chat")
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: pytest.fail("Mismatched credential sent"))
    monkeypatch.setenv("STUDYLOOP_EMBEDDING_API_KEY", "mock-embedding")
    monkeypatch.delenv("STUDYLOOP_EMBEDDING_BASE_URL", raising=False)
    with pytest.raises(ValueError, match="STUDYLOOP_EMBEDDING_BASE_URL"):
        embed(["自编术语"], "test")
    monkeypatch.setenv("STUDYLOOP_EMBEDDING_BASE_URL", "https://unrelated.invalid/v1")
    monkeypatch.delenv("STUDYLOOP_EMBEDDING_API_KEY")
    with pytest.raises(ValueError, match="密钥"):
        embed(["自编术语"], "test")


def test_exam_cannot_turn_a_guessed_answer_into_a_course_fact(responses):
    replies, _ = responses
    question = "1. 一次性申请全部资源破坏了哪项死锁条件？"
    literal, inferred = "一次性申请全部资源", "循环等待条件"
    replies.append({"content": json.dumps({
        "concepts": [{"name": name, "quote_ids": [1]} for name in (literal, inferred)],
        "relations": [{"source": literal, "target": inferred, "evidence_id": 1, "explanation": "错误推测"}],
        "questions": [{"question_id": 1, "concepts": [literal, inferred, "死锁预防"]}],
    })})
    result = extract_document(question.encode(), "试卷.txt", "exam", ["死锁预防"])
    assert [c["name"] for c in result["concepts"]] == [literal]
    assert result["relations"] == []
    assert result["questions"] == [{"text": question, "concepts": [literal, "死锁预防"]}]
