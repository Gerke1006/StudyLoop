"""Pure graph transformations shared by HTTP requests and import workers."""
import copy
import unicodedata
import uuid
from collections import defaultdict


LEGACY_SLUG = "demo"


def stable_id(prefix, *parts):
    return prefix + uuid.uuid5(uuid.NAMESPACE_URL, repr(parts)).hex


def normalized(name):
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


def document_info(doc):
    return {"id": doc.id, "name": doc.name, "kind": doc.kind, "status": doc.status,
            "error": doc.error, "mode": (doc.result or {}).get("mode"),
            "agent": (doc.result or {}).get("agent")}


def prepare_result(raw, existing, doc_id):
    lookup = {normalized(c["name"]): c["id"] for c in existing}

    def concept_id(name):
        key = normalized(name)
        return lookup.get(key) or stable_id("c-", key)

    concepts = []
    for c in raw["concepts"]:
        concepts.append({"id": concept_id(c["name"]), "name": c["name"], "summary": c["summary"],
                         "parentId": concept_id(c["parent"]) if c.get("parent") else None,
                         "quotes": list(dict.fromkeys(c["quotes"]))})
    edges = []
    for edge in raw["relations"]:
        source, target = concept_id(edge["source"]), concept_id(edge["target"])
        if source != target:
            edges.append({"id": stable_id("r-", source, target), "source": source, "target": target,
                          "explanation": edge["explanation"], "evidence": edge.get("evidence", "")})
    questions = [{"id": stable_id("q-", doc_id, i, q["text"]), "text": q["text"],
                  "conceptIds": list(dict.fromkeys(concept_id(n) for n in q["concepts"]))}
                 for i, q in enumerate(raw["questions"])]
    return {"concepts": concepts, "relations": edges, "questions": questions, "mode": raw.get("mode"),
            "agent": raw.get("agent")}


def split_document_concept(edits, document, old_id, new_id, name):
    updated = copy.deepcopy(edits)
    splits = updated.setdefault("splits", {}).setdefault(document.id, {})
    # The stored extraction keeps its original IDs across manual splits.
    source_id = next((key for key, value in splits.items() if value["id"] == old_id), old_id)
    splits[source_id] = {"id": new_id, "name": name}
    assignments = updated.get("questions", {})
    for question in (document.result or {}).get("questions", []):
        qid = question["id"]
        if old_id in assignments.get(qid, []):
            assignments[qid] = [new_id if cid == old_id else cid for cid in assignments[qid]]
    return updated


def snapshot(course, documents):
    legacy = course.slug == LEGACY_SLUG
    if legacy:
        # Only uploaded files have storage keys. Exclude built-in rows from both
        # API snapshots and the known concepts used by future imports.
        documents = [d for d in documents if d.blob is not None]
    edits = course.edits or {}
    ratings, splits = edits.get("ratings", {}), edits.get("splits", {})
    overrides, assignments = edits.get("relations", {}), edits.get("questions", {})
    nodes, edges, questions = {}, {}, []
    for d in documents:
        result = d.result or {}
        mapping = {c_id: s["id"] for c_id, s in splits.get(d.id, {}).items()}
        for c in result.get("concepts", []):
            cid = mapping.get(c["id"], c["id"])
            name = splits.get(d.id, {}).get(c["id"], {}).get("name", c["name"])
            parent = mapping.get(c["parentId"], c["parentId"])
            entry = nodes.setdefault(cid, {"id": cid, "name": name, "parentId": parent,
                                           "summary": c["summary"], "rating": ratings.get(cid), "sources": []})
            if entry["parentId"] is None and parent != cid:
                entry["parentId"] = parent
            for quote in c["quotes"]:
                entry["sources"].append({"documentId": d.id, "filename": d.name, "text": quote})
        for edge in result.get("relations", []):
            source = mapping.get(edge["source"], edge["source"])
            target = mapping.get(edge["target"], edge["target"])
            eid = edge["id"] if (source, target) == (edge["source"], edge["target"]) else stable_id("r-", source, target)
            explanation = overrides.get(eid, edge["explanation"])
            if explanation and source != target:
                edges[eid] = {**edge, "id": eid, "source": source, "target": target, "explanation": explanation}
        if d.kind == "exam":
            for q in result.get("questions", []):
                ids = assignments.get(q["id"], [mapping.get(x, x) for x in q["conceptIds"]])
                questions.append({**q, "documentId": d.id, "conceptIds": list(dict.fromkeys(ids))})

    # Enforce an acyclic hierarchy even when two different materials disagree.
    for c in nodes.values():
        visited = {c["id"]}
        cursor = c
        while cursor["parentId"]:
            parent = cursor["parentId"]
            if parent not in nodes or parent in visited:
                cursor["parentId"] = None
                break
            visited.add(parent)
            cursor = nodes[parent]

    exams, hits = defaultdict(set), defaultdict(set)
    by_length = sorted(nodes.values(), key=lambda node: len(node["name"]), reverse=True)
    for q in questions:
        q["conceptIds"] = [cid for cid in q["conceptIds"] if cid in nodes]
        # Papers and notes may be uploaded together. Complete initially
        # unmatched questions once their literal course terms become available.
        # A user's explicit empty mapping must remain empty.
        if not q["conceptIds"] and q["id"] not in assignments:
            matched = []
            question = normalized(q["text"])
            for node in by_length:
                name = normalized(node["name"])
                if name in question and not any(name in previous for previous in matched):
                    matched.append(name)
                    q["conceptIds"].append(node["id"])
        for cid in q["conceptIds"]:
            while cid:
                exams[cid].add(q["documentId"])
                hits[cid].add(q["id"])
                cid = nodes[cid]["parentId"]
    for c in nodes.values():
        c["examCount"], c["questionCount"] = len(exams[c["id"]]), len(hits[c["id"]])
    return {"id": course.key if legacy else course.slug, "title": course.title,
            "concepts": list(nodes.values()), "questions": questions,
            "documents": [document_info(d) for d in documents],
            "relations": [e for e in edges.values() if e["source"] in nodes and e["target"] in nodes]}
