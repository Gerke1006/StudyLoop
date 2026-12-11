"""Validate durable uploads and exam counts on a running basic-mode instance."""
import argparse
import time

import httpx


def import_file(client, course, name, text, kind):
    response = client.post(course + "/documents", files={"file": (name, text.encode())}, data={"kind": kind})
    response.raise_for_status()
    doc_id = response.json()["id"]
    for _ in range(120):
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
    run(parser.parse_args().url)
