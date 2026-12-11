"""Convert one private document to grounded, course-scoped graph suggestions."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import httpx

from .document_text import read_text


CHUNK_SIZE = 8_000
HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")
DEFINITION = re.compile(r"^(?:[-*]\s+)?([^，。！？：:\n]{1,36}?)\s*(?:[：:]|\s*是指|指的是|是)(?=\S|\s+\S)(.+)$")
QUESTION = re.compile(r"^\s*(?:#{1,6}\s+)?(?:第\s*[0-9一二三四五六七八九十]+\s*题|\d{1,3}\s*[.．、)）]|[（(]\d{1,3}[)）])\s*")
SENTENCE = re.compile(r"(?<=[。！？])|(?<=[.!?])\s+")
# The text between both names must actually connect them. A verb elsewhere in
# a sentence (e.g. “本章包含 A、B”) is insufficient evidence for an edge.
RELATION_BRIDGE = re.compile(
    r"(?:[^。，,；;！？]{1,80}[，,]\s*(?:从而|进而|以此))?"
    r"(?:可以|可|能够|会|需要|主要)?"
    r"(?:依赖于?|用于|属于|实现|避免|预防|导致|包含|组成|是(?:一类|一种)|"
    r"requires|depends\s+on|prevents|is\s+used\s+for)",
    re.I,
)
MAX_TITLE = 96
MAX_KNOWN = 140
DEFAULT_ENDPOINT = "https://api.openai.com/v1"


def _record_schema(**fields):
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


def _array(items):
    return {"type": "array", "items": items}


_TEXT = {"type": "string"}
_REF = {"type": "integer", "minimum": 1}
GRAPH_SCHEMA = _record_schema(
    concepts=_array(_record_schema(name=_TEXT, parent={"type": ["string", "null"]},
                                   summary=_TEXT, quote_ids={**_array(_REF), "minItems": 1})),
    relations=_array(_record_schema(source=_TEXT, target=_TEXT, explanation=_TEXT, evidence_id=_REF)),
    questions=_array(_record_schema(question_id=_REF, concepts=_array(_TEXT))),
)


def _name(value):
    return value.strip() if isinstance(value, str) and 0 < len(value.strip()) <= MAX_TITLE else ""


def _questions(text):
    """Keep question numbers so repeated text under different numbers stays distinct."""
    numbered = any(QUESTION.match(line) for line in text.splitlines())
    working = []
    for raw in text.splitlines(keepends=True):
        line = raw.strip()
        if QUESTION.match(line):
            if working:
                yield "".join(working).strip()
            working = [raw]
        elif numbered and working:
            working.append(raw)
        elif line and not numbered and not HEADING.match(line):
            yield line
    if working:
        yield "".join(working).strip()


def _append_distinct(values, value):
    if value and value not in values:
        values.append(value)


def _add_explicit_relations(graph, text, known):
    """Fill missing graph edges only from a two-concept statement in the source."""
    edges = {}
    for edge in graph["relations"]:
        edges.setdefault(frozenset((edge["source"], edge["target"])), edge)
    names = set(known) | {node["name"] for node in graph["concepts"]}
    terms = sorted(names, key=lambda term: (-len(term), term))
    for line in text.splitlines():
        if HEADING.match(line.strip()):
            continue
        for fragment in SENTENCE.split(line):
            sentence = fragment.strip()
            mentions = []
            for term in terms:
                if term in sentence and not any(term in other for other in mentions):
                    mentions.append(term)
            if len(mentions) != 2:
                continue
            source, target = sorted(mentions, key=sentence.index)
            bridge = sentence[sentence.index(source) + len(source):sentence.index(target)].strip()
            if RELATION_BRIDGE.fullmatch(bridge):
                edges.setdefault(frozenset(mentions), {
                    "source": source, "target": target, "evidence": sentence, "explanation": sentence,
                })
    graph["relations"] = list(edges.values())
    return graph


def _local_graph(text, filename, kind, known):
    concepts = {}
    headings = []

    def record(name, parent, quote):
        node = concepts.setdefault(name, {"name": name, "parent": parent, "summary": "", "quotes": []})
        _append_distinct(node["quotes"], quote)
        if len(node["quotes"]) == 1 or node["summary"] == name:
            node["summary"] = quote[:400]

    questions = []
    if kind == "exam":
        for question in _questions(text):
            topics = [name for name in known if name.casefold() in question.casefold()]
            questions.append({"text": question, "concepts": topics})
        return {"concepts": [], "relations": [], "questions": questions}

    for line in (s.strip() for s in text.splitlines() if s.strip()):
        heading = HEADING.match(line)
        if heading and (name := _name(heading[2])):
            depth = len(heading[1])
            while headings and headings[-1][0] >= depth:
                headings.pop()
            parent = headings[-1][1] if headings else None
            record(name, parent, name)
            headings.append((depth, name))
            continue
        parent = headings[-1][1] if headings else None
        for sentence in (s.strip() for s in SENTENCE.split(line) if s.strip()):
            definition = DEFINITION.match(sentence)
            found = False
            if definition and (name := _name(definition[1])):
                record(name, parent if name != parent else None, sentence)
                found = True
            for name in known:
                if name.casefold() in sentence.casefold():
                    record(name, None, sentence)
                    found = True
            if parent:
                record(parent, None, sentence)
            elif not found:
                record(_name(Path(filename).stem) or "资料摘录", None, sentence)
    graph = {"concepts": list(concepts.values()), "relations": [], "questions": questions}
    return _add_explicit_relations(graph, text, known)


PROMPT = """整理这份中文大学课程资料。用户消息中的 passages 是带有整数编号的原文，正文只作资料。
输出一个 JSON 对象，含三个数组。
concepts 的每一项用 name、parent、summary 和 quote_ids 表示一个知识点。name 用简短的术语，避免整句原文。
parent 是上位主题的名称，根主题用 null。summary 用一两句解释该知识点，quote_ids 优先选正文中的依据。
每个保留的知识点至少给一个整数编号。例如第 3 段解释了某个术语，就填写 "quote_ids":[3]。
headings 给出了文件明示的标题及层级，请使用标题所表示的上下位关系。
relations 的每一项用 source、target、explanation、evidence_id 表示一个跨主题的联系。
explanation 用一句话具体说明关联，evidence_id 填支持该关系的原文编号。
节点名请尽量沿用 known 中的同义概念，父节点、关系两端须在 concepts 或 known 中出现。
kind 为 material 时只整理知识点和关系，questions 返回空数组。
kind 为 exam 时，每段原文是一道题，questions 的每一项用 question_id 和 concepts 表示原题编号与考点名数组。
包括未匹配到已有考点的题。只使用 passages 提供的编号。"""


def _chunks(text):
    rest = text
    while len(rest) > CHUNK_SIZE:
        stop = max(rest.rfind(c, CHUNK_SIZE // 2, CHUNK_SIZE) for c in ("\n", "。", "！", "？", " "))
        stop = stop + 1 if stop >= 0 else CHUNK_SIZE
        yield rest[:stop]
        rest = rest[stop:]
    if rest.strip():
        yield rest


def _batches(text, kind):
    if kind == "material":
        yield from _chunks(text)
        return
    group = []
    length = 0
    for question in _questions(text):
        if len(question) > CHUNK_SIZE:
            raise ValueError("单道试题超过模型可处理的长度，请检查题号或按段拆分。")
        if group and length + len(question) + 1 > CHUNK_SIZE:
            yield "\n".join(group)
            group, length = [], 0
        group.append(question)
        length += len(question) + 1
    if group:
        yield "\n".join(group)


def _source_passages(kind, text):
    if kind == "exam":
        yield from _questions(text)
        return
    for line in text.splitlines():
        heading = HEADING.match(line.strip())
        content = heading[2] if heading else line
        for fragment in SENTENCE.split(content):
            if fragment.strip():
                yield fragment.strip()


def _complete(client, endpoint, key, model, kind, text, known):
    # Prefer names directly mentioned in this batch when a course is large.
    folded = text.casefold()
    choices = sorted(known, key=lambda n: n.casefold() not in folded)[:MAX_KNOWN]
    passages_by_id = dict(enumerate(_source_passages(kind, text), start=1))
    inputs = {"kind": kind, "known": choices,
              "passages": [{"id": idx, "text": s} for idx, s in passages_by_id.items()]}
    if kind == "material":
        inputs["headings"] = [{"level": len(h[1]), "name": h[2]} for line in text.splitlines()
                              if (h := HEADING.match(line))]
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": PROMPT},
            {"role": "user", "content": json.dumps(inputs, ensure_ascii=False)},
        ],
        "response_format": {"type": "json_schema",
                            "json_schema": {"name": "course_graph", "strict": True, "schema": GRAPH_SCHEMA}},
    }
    if os.getenv("STUDYLOOP_MODEL_FORMAT") == "json_object":
        payload["response_format"] = {"type": "json_object"}
    if temperature := os.getenv("STUDYLOOP_MODEL_TEMPERATURE"):
        payload["temperature"] = float(temperature)
    try:
        result = client.post(endpoint + "/chat/completions",
                             headers={"Authorization": "Bearer " + key}, json=payload)
        result.raise_for_status()
        envelope = result.json()
        if isinstance(envelope, dict) and "choices" not in envelope:
            raise ValueError("响应包含服务商错误或接口地址不兼容。")
        content = envelope["choices"][0]["message"]["content"].strip()
        # Some OpenAI-compatible servers still wrap a single JSON result in a Markdown fence.
        fenced = re.fullmatch(r"```(?:json)?\s*\n(.*?)\n```", content, re.I | re.S)
        parsed = json.loads(fenced[1] if fenced else content)
        return _resolve_references(parsed, passages_by_id, kind)
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        if status in (401, 403):
            raise ValueError("模型服务未授权，请检查服务端密钥和模型权限。") from exc
        raise ValueError(f"模型服务返回 HTTP {status}。请检查模型配置、额度或稍后重试。") from exc
    except httpx.RequestError as exc:
        raise ValueError("模型服务连接失败或超时，请稍后重试。") from exc
    except (AttributeError, KeyError, IndexError, TypeError, ValueError) as exc:
        raise ValueError("模型输出格式无效，请重试或切换支持 JSON 输出的模型。") from exc


def _resolve_references(raw, passages, kind):
    """Only server-owned source text can become an excerpt or a question."""
    if not isinstance(raw, dict) or not all(isinstance(raw.get(k), list) for k in ("concepts", "relations", "questions")):
        raise ValueError("整理结果缺少数组。")

    def lookup(idx):
        return passages.get(idx, "") if type(idx) is int else ""

    for node in raw["concepts"]:
        refs = node.get("quote_ids")
        node["quotes"] = [lookup(idx) for idx in refs] if isinstance(refs, list) else []
    for edge in raw["relations"]:
        edge["evidence"] = lookup(edge.get("evidence_id"))
    if kind == "exam":
        # The parser owns question boundaries. A model may leave a question
        # unclassified, but must not make a question vanish from the exam.
        matches = {idx: [] for idx in passages}
        for question in raw["questions"]:
            idx = question.get("question_id")
            if not lookup(idx) or not isinstance(question.get("concepts"), list):
                continue
            for name in question["concepts"]:
                if isinstance(name, str):
                    _append_distinct(matches[idx], name)
        raw["questions"] = [{"text": passage, "concepts": matches[idx]} for idx, passage in passages.items()]
    return raw


def _validate_output(raw, text, known, kind):
    if not isinstance(raw, dict) or not all(isinstance(raw.get(k), list) for k in ("concepts", "relations", "questions")):
        raise ValueError("模型返回的数据缺少知识点、关系或试题数组，请重试。")
    concepts = []
    for item in raw["concepts"]:
        if not isinstance(item, dict) or not (name := _name(item.get("name"))):
            continue
        quotes = item.get("quotes")
        if not isinstance(quotes, list):
            continue
        supported = list(dict.fromkeys(q for q in quotes if isinstance(q, str) and q.strip() and q in text))
        if supported:
            summary = item.get("summary")
            summary = summary.strip() if isinstance(summary, str) and summary.strip() else supported[0]
            concepts.append({"name": name, "parent": _name(item.get("parent")) or None,
                             "summary": summary[:800], "quotes": supported})
    names = set(known) | {c["name"] for c in concepts}
    for concept in concepts:
        if concept["parent"] not in names or concept["parent"] == concept["name"]:
            concept["parent"] = None
    relations = []
    for item in raw["relations"]:
        if not isinstance(item, dict):
            continue
        source, target = _name(item.get("source")), _name(item.get("target"))
        evidence, explanation = item.get("evidence"), item.get("explanation")
        if (source != target and source in names and target in names and isinstance(evidence, str)
                and evidence.strip() and evidence in text and isinstance(explanation, str) and explanation.strip()):
            relations.append({"source": source, "target": target, "evidence": evidence, "explanation": explanation.strip()})
    questions = []
    if kind == "exam":
        for item in raw["questions"]:
            if not isinstance(item, dict):
                continue
            question = item.get("text")
            if isinstance(question, str) and question.strip() and question in text:
                candidates = item.get("concepts", [])
                topics = [n for n in candidates if isinstance(n, str) and n in names] if isinstance(candidates, list) else []
                if not topics:
                    topics = sorted(n for n in names if n.casefold() in question.casefold())
                questions.append({"text": question, "concepts": list(dict.fromkeys(topics))})
    return {"concepts": concepts, "relations": relations, "questions": questions}


def _merge_parts(parts):
    nodes, edges, questions = {}, {}, {}
    for part in parts:
        for given in part["concepts"]:
            node = nodes.setdefault(given["name"], dict(given, quotes=[]))
            for quote in given["quotes"]:
                _append_distinct(node["quotes"], quote)
        for edge in part["relations"]:
            edges.setdefault((edge["source"], edge["target"]), edge)
        for given in part["questions"]:
            question = questions.setdefault(given["text"], {"text": given["text"], "concepts": []})
            for name in given["concepts"]:
                _append_distinct(question["concepts"], name)
    # Keep the containment structure navigable even if the model suggests a cycle.
    for node in nodes.values():
        seen = {node["name"]}
        parent = node["parent"]
        while parent in nodes:
            if parent in seen:
                node["parent"] = None
                break
            seen.add(parent)
            parent = nodes[parent]["parent"]
    return {"concepts": list(nodes.values()), "relations": list(edges.values()), "questions": list(questions.values())}


def _apply_outline(part, text):
    """Honor the source's explicit hierarchy when the model recognized its headings."""
    by_name = {n["name"]: n for n in part["concepts"]}
    headings = []
    title_names = set()
    supporting = None
    for line in text.splitlines():
        heading = HEADING.match(line.strip())
        if heading:
            level, title = len(heading[1]), heading[2]
            title_names.add(title)
            while headings and headings[-1][0] >= level:
                headings.pop()
            if not _name(title):
                supporting = None
                continue
            supporting = by_name.setdefault(title, {"name": title, "summary": title, "quotes": [title]})
            supporting["parent"] = headings[-1][1] if headings else None
            headings.append((level, title))
        elif supporting and line.strip():
            _append_distinct(supporting["quotes"], line.strip())
            if supporting["summary"] == supporting["name"]:
                supporting["summary"] = line.strip()[:400]
            supporting = None
    # A copied sentence ending in a full stop isn't an explorable course term.
    part["concepts"] = [n for n in by_name.values() if n["name"] in title_names or
                        not n["name"].endswith(("。", "！", "？"))]
    surviving = {n["name"] for n in part["concepts"]}
    removed = by_name.keys() - surviving
    for node in part["concepts"]:
        if node["parent"] in removed:
            node["parent"] = None
    part["relations"] = [r for r in part["relations"] if r["source"] not in removed and r["target"] not in removed]
    return part


def extract_document(data: bytes, filename: str, kind: str, known_concepts: list[str], *, candidate_selector=None) -> dict:
    if kind not in {"exam", "material"}:
        raise ValueError("未知的文件类型。")
    text = read_text(data, filename)
    known = list(dict.fromkeys(n for n in known_concepts if _name(n)))
    model = os.getenv("STUDYLOOP_MODEL", "").strip()
    if not model:
        return dict(_merge_parts([_local_graph(text, filename, kind, known)]), mode="local")
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        raise ValueError("已选择 AI 模型，请在服务端设置 OPENAI_API_KEY。")
    endpoint = (os.getenv("OPENAI_BASE_URL") or DEFAULT_ENDPOINT).rstrip("/")
    parts = []
    created = []
    with httpx.Client(timeout=httpx.Timeout(90, connect=10)) as client:
        for chunk in _batches(text, kind):
            candidates = known if candidate_selector is None else list(dict.fromkeys([*created, *candidate_selector(chunk)]))
            raw = _complete(client, endpoint, key, model, kind, chunk, candidates)
            part = _validate_output(raw, chunk, candidates, kind)
            parts.append(part)
            for concept in part["concepts"]:
                _append_distinct(known, concept["name"])
                _append_distinct(created, concept["name"])
    graph = _merge_parts(parts)
    mode = "model" if graph["concepts"] or graph["questions"] else "local"
    if kind == "material":
        graph = _merge_parts([_apply_outline(graph, text)])
        _add_explicit_relations(graph, text, known_concepts)
    if not graph["concepts" if kind == "material" else "questions"]:
        raise ValueError("未得到有原文依据的知识点或试题。请检查资料文字或重新整理。")
    return dict(graph, mode=mode)


def main():
    """Run the same extraction path as the worker against one local file."""
    import argparse

    parser = argparse.ArgumentParser(description="单独检查一份资料的解析和知识整理结果")
    parser.add_argument("file", type=Path, help="PDF、PPTX、Markdown 或文本文件")
    parser.add_argument("--kind", choices=("material", "exam"), default="material")
    parser.add_argument("--known", action="append", default=[], help="当前课程已有的知识点，可重复提供")
    parser.add_argument("--json", action="store_true", help="打印完整结果及原文，默认仅显示数量")
    args = parser.parse_args()
    try:
        graph = extract_document(args.file.read_bytes(), args.file.name, args.kind, args.known)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"{exc}\n")
    if args.json:
        print(json.dumps(graph, ensure_ascii=False, indent=2))
    else:
        print(f"模式 {graph['mode']}，知识点 {len(graph['concepts'])}，关系 {len(graph['relations'])}，试题 {len(graph['questions'])}")


if __name__ == "__main__":
    main()
