"""Exercise the public HTTP contract with a real SQLite DB in a temp folder."""
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app import db as database
from app import jobs, main, storage


@pytest.fixture
def client(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path.as_posix()}/test.sqlite3")
    database.Base.metadata.create_all(engine)
    session = database.sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main, "Session", session)
    monkeypatch.setattr(main, "initialize", lambda: None)
    monkeypatch.setattr(main, "initialize_vectors", lambda: None)
    monkeypatch.setattr(jobs, "Session", session)
    monkeypatch.setattr(jobs, "BROKER", None)
    monkeypatch.setattr(storage, "DATA_DIR", tmp_path)
    monkeypatch.delenv("S3_BUCKET", raising=False)
    monkeypatch.delenv("STUDYLOOP_MODEL", raising=False)
    with TestClient(main.app) as api:
        yield api
    engine.dispose()


def wait_for_document(client, path, docid, expected="ready"):
    for _ in range(100):
        graph = client.get(path).json()
        doc = next(row for row in graph["documents"] if row["id"] == docid)
        if doc["status"] == expected:
            return graph
        assert doc["status"] in {"queued", "processing"}, doc
        time.sleep(.04)
    pytest.fail(f"Document did not reach {expected}")


def upload(client, path, name, text, kind="material"):
    response = client.post(path + "/documents", files={"file": (name, text.encode(), "text/plain")},
                           data={"kind": kind})
    assert response.status_code == 202, response.text
    return response.json()["id"]


def test_private_graph_duplicate_upload_corrections_and_exam_coverage(client):
    path = "/api/courses/" + client.post("/api/courses", json={"title": "自编课程"}).json()["id"]
    material = "# 数据库\n## 索引\n索引：用于高效查找数据。\n## 排序\n排序：用于整理数据顺序。"
    doc = upload(client, path, "课程.md", material)
    graph = wait_for_document(client, path, doc)
    assert upload(client, path, "重新命名.md", material) == doc
    index = next(c["id"] for c in graph["concepts"] if c["name"] == "索引")
    ordering = next(c["id"] for c in graph["concepts"] if c["name"] == "排序")
    assert client.patch(f"{path}/concepts/{index}", json={"rating": 2}).is_success
    for i in range(3):
        eid = upload(client, path, f"历年{i}.txt", f"1. 说明排序的用途（{i}）", "exam")
        wait_for_document(client, path, eid)
    many = upload(client, path, "模拟.txt", "\n".join(f"{n}. 如何使用索引？" for n in range(1, 6)), "exam")
    graph = wait_for_document(client, path, many)
    nodes = {c["id"]: c for c in graph["concepts"]}
    assert (nodes[index]["rating"], nodes[index]["examCount"], nodes[index]["questionCount"]) == (2, 1, 5)
    assert nodes[ordering]["examCount"] == 3
    root = next(c for c in nodes.values() if c["name"] == "数据库")
    assert (root["examCount"], root["questionCount"]) == (4, 8)
    first = next(q for q in graph["questions"] if q["documentId"] == many)
    assert client.patch(f'{path}/questions/{first["id"]}', json={"conceptIds": [ordering]}).is_success
    updated = client.get(path).json()
    assert next(c["examCount"] for c in updated["concepts"] if c["id"] == ordering) == 4
    assert client.delete(f"{path}/documents/{many}").is_success
    assert len(client.get(path).json()["questions"]) == 3
    # An independent browser cannot read this course by guessing its id.
    client.cookies.clear()
    assert client.get(path).status_code == 404


def test_split_ratings_and_relation_edits_survive_refresh_without_touching_public_sample(client):
    path = "/api/courses/demo"
    graph = client.get(path).json()
    node = next(c for c in graph["concepts"] if len({s["documentId"] for s in c["sources"]}) >= 2)
    cid = node["id"]
    assert client.patch(f"{path}/concepts/{cid}", json={"rating": 4}).is_success
    moved = node["sources"][0]["documentId"]
    split = client.post(f"{path}/concepts/{cid}/split", json={"name": "拆出的新概念", "documentId": moved})
    assert split.is_success
    edge = client.get(path).json()["relations"][0]
    assert client.patch(f'{path}/relations/{edge["id"]}', json={"explanation": "依据老师修正的具体解释"}).is_success
    graph = client.get(path).json()
    assert next(c for c in graph["concepts"] if c["id"] == cid)["rating"] == 4
    new_node = next(c for c in graph["concepts"] if c["id"] == split.json()["id"])
    assert all(s["documentId"] == moved for s in new_node["sources"])
    assert any(e["explanation"] == "依据老师修正的具体解释" for e in graph["relations"])
    client.cookies.clear()
    fresh_demo = client.get(path).json()
    assert not any(n["name"] == "拆出的新概念" for n in fresh_demo["concepts"])
    assert not any(e["explanation"] == "依据老师修正的具体解释" for e in fresh_demo["relations"])


def test_import_failure_retry_and_kind_change(client, monkeypatch):
    from app import extractor

    path = "/api/courses/" + client.post("/api/courses", json={"title": "恢复"}).json()["id"]
    real_extract = extractor.extract_document
    def unavailable(*args, **kwargs):
        raise ValueError("计算服务暂不可用")
    monkeypatch.setattr(extractor, "extract_document", unavailable)
    docid = upload(client, path, "术语.txt", "事务：一组相关操作。")
    wait_for_document(client, path, docid, "error")
    monkeypatch.setattr(extractor, "extract_document", real_extract)
    assert client.post(f"{path}/documents/{docid}/retry").is_success
    assert wait_for_document(client, path, docid)["concepts"]
    exam = upload(client, path, "试卷.txt", "1. 解释事务的特性。", "exam")
    assert wait_for_document(client, path, exam)["questions"]
    client.patch(f"{path}/documents/{exam}", json={"kind": "material"})
    assert not wait_for_document(client, path, exam)["questions"]


def test_paper_first_and_deliberate_empty_correction(client):
    path = "/api/courses/" + client.post("/api/courses", json={"title": "并行导入"}).json()["id"]
    exam = upload(client, path, "先上传的卷子.txt", "1. 解释事务。", "exam")
    question = wait_for_document(client, path, exam)["questions"][0]
    assert not question["conceptIds"]
    notes = upload(client, path, "补传的笔记.txt", "事务：一组相关操作。")
    graph = wait_for_document(client, path, notes)
    assert graph["questions"][0]["conceptIds"] == [graph["concepts"][0]["id"]]
    response = client.patch(f'{path}/questions/{question["id"]}', json={"conceptIds": []})
    assert response.is_success and not client.get(path).json()["questions"][0]["conceptIds"]


def test_split_moves_prior_question_edits_only_for_that_paper(client, monkeypatch):
    from app import extractor

    def paper_result(data, filename, kind, known):
        # A grounded model extraction can return a concept from the exam itself.
        text = data.decode()
        return {"concepts": [{"name": "锁", "parent": None, "summary": "限制资源访问", "quotes": [text]}],
                "relations": [], "questions": [{"text": text, "concepts": ["锁"]}]}

    monkeypatch.setattr(extractor, "extract_document", paper_result)
    path = "/api/courses/" + client.post("/api/courses", json={"title": "来源拆分"}).json()["id"]
    first = upload(client, path, "一卷.txt", "1. 解释锁。", "exam")
    wait_for_document(client, path, first)
    second = upload(client, path, "二卷.txt", "1. 说明锁的用途。", "exam")
    graph = wait_for_document(client, path, second)
    original = graph["concepts"][0]["id"]
    by_paper = {q["documentId"]: q["id"] for q in graph["questions"]}
    for qid in by_paper.values():
        assert client.patch(f"{path}/questions/{qid}", json={"conceptIds": [original]}).is_success

    response = client.post(f"{path}/concepts/{original}/split", json={"name": "互斥锁", "documentId": first})
    assert response.is_success
    new = response.json()["id"]
    graph = client.get(path).json()
    assert {q["documentId"]: q["conceptIds"] for q in graph["questions"]} == {first: [new], second: [original]}
    assert {c["id"]: c["examCount"] for c in graph["concepts"]} == {original: 1, new: 1}

    assert client.patch(f"{path}/questions/{by_paper[first]}", json={"conceptIds": [original]}).is_success
    graph = client.get(path).json()
    assert {q["documentId"]: q["conceptIds"] for q in graph["questions"]} == {first: [original], second: [original]}
    assert {c["id"]: c["examCount"] for c in graph["concepts"]} == {original: 2, new: 0}


def test_worker_crash_and_delayed_broker_delivery(client, monkeypatch):
    path = "/api/courses/" + client.post("/api/courses", json={"title": "故障恢复"}).json()["id"]
    doc_id = upload(client, path, "笔记.txt", "索引：加速查找。")
    wait_for_document(client, path, doc_id)
    sent = []
    monkeypatch.setattr(jobs, "dispatch", lambda *args: sent.append(args))
    with jobs.Session.begin() as db:
        doc = db.query(database.Document).filter_by(id=doc_id).one()
        key, expired = doc.course, doc.generation
        doc.status, doc.changed = "processing", 0
    jobs.recover()
    assert len(sent) == 1 and sent[0][2] != expired
    jobs.run(key, doc_id, expired)
    with jobs.Session.begin() as db:
        doc = db.get(database.Document, (key, doc_id))
        assert doc.status == "queued"
        doc.changed = 0
    jobs.recover()
    assert sent[0] == sent[1]
    jobs.run(*sent[0])
    jobs.run(*sent[1])
    result = client.get(path).json()
    assert result["documents"][0]["status"] == "ready"
    assert len(result["concepts"]) == len(result["concepts"][0]["sources"]) == 1
