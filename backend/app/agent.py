"""Bounded, per-batch decisions for a course import. No cross-course memory."""
from dataclasses import asdict, dataclass
from typing import TypedDict

from .model_config import MAX_CALLS


class InvalidAnswer(ValueError):
    """A new model answer can repair this, unlike an HTTP or credential failure."""


@dataclass(frozen=True)
class Lookup:
    call_id: str
    keyword: str


@dataclass
class Report:
    provider: str
    model: str
    stage: str = "read"
    batch: int = 0
    batches: int = 0
    calls: int = 0
    repairs: int = 0
    lookups: int = 0
    tokens: int | None = None
    concepts: int = 0
    relations: int = 0
    questions: int = 0
    unmatched: int = 0

    def mark(self, stage, notify):
        self.stage = stage
        if notify:
            notify(asdict(self))

    def usage(self, total):
        # If one request omitted usage, an apparent total would be misleading.
        if type(total) is int and total >= 0 and (self.calls == 1 or self.tokens is not None):
            self.tokens = (self.tokens or 0) + total
        else:
            self.tokens = None

    def finish(self, graph):
        self.concepts = len(graph["concepts"])
        self.relations = len(graph["relations"])
        self.questions = len(graph["questions"])
        self.unmatched = sum(not q["concepts"] for q in graph["questions"])
        self.stage = "done"
        return asdict(self)


class Batch(TypedDict, total=False):
    text: str
    candidates: list[str]
    calls: int
    lookup: Lookup | None
    matches: list[str]
    feedback: str
    answer: dict | None
    result: dict


def workflow(kind, catalogue, flash, report, notify, select, complete, validate):
    """Compile once for this document. Each batch gets fresh call/repair limits."""
    from langgraph.graph import END, START, StateGraph

    def candidates(state):
        report.mark("select", notify)
        return {"candidates": select(state["text"]), "calls": 0, "feedback": ""}

    def generate(state):
        count = state["calls"] + 1
        if count > MAX_CALLS:
            raise ValueError("本段已达到模型调用上限，请检查资料后重试。")
        repair = bool(state["feedback"])
        offered = flash and count == 1 and len(catalogue) > len(state["candidates"])
        report.calls += 1
        if repair:
            report.repairs += 1
        report.mark("repair" if repair else ("match" if kind == "exam" else "extract"), notify)
        try:
            answer = complete(state, offered)
        except InvalidAnswer:
            answer = None
        if isinstance(answer, Lookup):
            return {"lookup": answer, "calls": count}
        return {"answer": answer, "calls": count, "lookup": None}

    def lookup(state):
        # The tool accepts a term only. It has no file, URL or database access.
        report.lookups += 1
        report.mark("lookup", notify)
        keyword = state["lookup"].keyword.casefold()
        extra = [name for name in catalogue
                 if keyword in name.casefold() and name not in state["candidates"]][:12]
        return {"matches": extra, "candidates": state["candidates"] + extra}

    def verify(state):
        report.mark("verify", notify)
        raw = state["answer"]
        if raw is None:
            issue = "请返回完整的 JSON 对象，包含 concepts、relations 和 questions 三个数组。"
        else:
            part = validate(raw, state["text"], state["candidates"], kind)
            if kind == "exam" or part["concepts"]:
                return {"result": part, "feedback": ""}
            issue = "没有知识点能对应原文。请为每个知识点选择 passages 中存在的整数编号作为 quote_ids。"
        if state["feedback"]:
            if raw is not None and not raw["concepts"]:
                # A cover or bibliography may legitimately have no concepts.
                return {"result": part, "feedback": ""}
            raise ValueError("模型纠正后仍未通过核对。" + issue)
        return {"feedback": issue}

    graph = StateGraph(Batch)
    graph.add_node("select", candidates)
    graph.add_node("generate", generate)
    graph.add_node("lookup", lookup)
    graph.add_node("verify", verify)
    graph.add_edge(START, "select")
    graph.add_edge("select", "generate")
    graph.add_conditional_edges("generate", lambda s: "lookup" if s["lookup"] else "verify",
                                ["lookup", "verify"])
    graph.add_edge("lookup", "generate")
    graph.add_conditional_edges("verify", lambda s: "generate" if s["feedback"] else END,
                                ["generate", END])
    return graph.compile()
