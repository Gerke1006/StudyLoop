"""Exercise real file imports on a running StudyLoop instance."""
import argparse
import time

import httpx


def import_file(client, course, name, text, kind, wait_seconds=60):
    response = client.post(course + "/documents", files={"file": (name, text.encode())}, data={"kind": kind})
    response.raise_for_status()
    doc_id = response.json()["id"]
    until = time.monotonic() + wait_seconds
    while time.monotonic() < until:
        snapshot = client.get(course)
        snapshot.raise_for_status()
        graph = snapshot.json()
        entry = next(doc for doc in graph["documents"] if doc["id"] == doc_id)
        if entry["status"] == "ready":
            return doc_id, graph
        if entry["status"] == "error":
            raise RuntimeError(entry["error"])
        time.sleep(0.5)
    raise TimeoutError(name)


def check_model(url):
    material = ("# 并发控制\n## 死锁预防\n死锁预防是通过破坏死锁的必要条件来避免死锁的策略。\n"
                "## 一次性申请全部资源\n一次性申请全部资源破坏了请求与保持条件，从而实现死锁预防。")
    exam = "1. 一次性申请全部资源破坏了死锁的哪个必要条件？\n2. 死锁预防的基本思想是什么？"
    with httpx.Client(base_url=url.rstrip("/") + "/api", timeout=15) as client:
        response = client.get("agent")
        response.raise_for_status()
        config = response.json()
        assert config["model"] and config["configured"], "请先在服务端启用模型"
        created = client.post("courses", json={"title": "验收样课 · 并发控制"})
        created.raise_for_status()
        course = "courses/" + created.json()["id"]
        _, graph = import_file(client, course, "自编并发控制.md", material, "material", 240)
        by_name = {node["name"]: node for node in graph["concepts"]}
        concepts = [by_name[name] for name in ("死锁预防", "一次性申请全部资源")]
        assert all(node["parentId"] == by_name["并发控制"]["id"] for node in concepts), "未保留讲义标题层级"
        assert all(any(s["filename"] == "自编并发控制.md" and s["text"] in material for s in node["sources"])
                   for node in concepts), "知识点缺少可核对的原文"
        expected = {node["id"] for node in concepts}
        assert any({r["source"], r["target"]} == expected and r["explanation"] and r["evidence"]
                   and r["evidence"] in material for r in graph["relations"]), "未保留原文明示的关联"
        _, graph = import_file(client, course, "自编小测.txt", exam, "exam", 240)
        assert all(d["mode"] == "model" for d in graph["documents"]), "此检查需要启用真实模型"
        assert len(graph["questions"]) == 2 and all(q["conceptIds"] and q["text"] in exam for q in graph["questions"])
        for q, name in zip(graph["questions"], ("一次性申请全部资源", "死锁预防")):
            assert by_name[name]["id"] in q["conceptIds"], "与讲义中的目标考点未对齐"
        assert "循环等待条件" not in {n["name"] for n in graph["concepts"]}, "试卷新增了题干里没有的推测答案"
        for doc in graph["documents"]:
            run = doc["agent"]
            assert run["stage"] == "done" and run["model"] == config["model"]
            assert run["batches"] <= run["calls"] <= run["batches"] * config["maxCallsPerBatch"]
            print(f'{doc["kind"]} {run["model"]}: {run["calls"]} calls, {run["lookups"]} lookups, '
                  f'{run["repairs"]} repairs, {run["tokens"]} tokens, {run["concepts"]} concepts, '
                  f'{run["relations"]} relations, {run["questions"]} questions ({run["unmatched"]} unmatched)')
    print("Passed live model import, hierarchy, supported relation and exam mapping on the sample.")


def run(url):
    with httpx.Client(base_url=url.rstrip("/") + "/api", timeout=15) as client:
        created = client.post("courses", json={"title": "验收样课 · 数据库"})
        created.raise_for_status()
        course = "courses/" + created.json()["id"]
        notes = "# 数据库\n## 索引\n索引：帮助定位记录。\n## 事务\n事务：把多个操作作为一个整体。"
        original, _ = import_file(client, course, "笔记.md", notes, "material")
        import_file(client, course, "模拟卷 A.txt", "1. 解释索引。\n2. 说明索引用途。", "exam")
        exam, graph = import_file(client, course, "模拟卷 B.txt", "1. 解释索引与事务。", "exam")
        node = next(item for item in graph["concepts"] if item["name"] == "索引")
        assert (node["examCount"], node["questionCount"]) == (2, 3), node
        copy_id, graph = import_file(client, course, "副本.md", notes, "material")
        assert original == copy_id and len(graph["documents"]) == 3
        client.patch(course + "/concepts/" + node["id"], json={"rating": 2}).raise_for_status()
        client.delete(course + "/documents/" + exam).raise_for_status()
        node = next(item for item in client.get(course).json()["concepts"] if item["name"] == "索引")
        assert (node["examCount"], node["questionCount"], node["rating"]) == (1, 2, 2)
        with httpx.Client(base_url=client.base_url) as visitor:
            assert visitor.get(course).status_code == 404
    print("Passed upload, worker completion, deduplication, exam counts, rating and course isolation.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--model", action="store_true", help="Check a model-enabled instance with a short Chinese lecture and exam.")
    args = parser.parse_args()
    (check_model if args.model else run)(args.url)
