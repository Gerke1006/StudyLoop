"""Optional, course-scoped nearest-concept lookup for the extraction model."""
import hashlib
import json
import math
import os
import httpx
from sqlalchemy import text
from .db import engine
from .model_config import model_config


def embedding_model():
    return os.environ.get("STUDYLOOP_EMBEDDING_MODEL", "").strip()


def initialize_vectors():
    if engine.dialect.name != "postgresql" or not embedding_model():
        return
    with engine.begin() as db:
        db.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        db.execute(text("""CREATE TABLE IF NOT EXISTS concept_embedding (
            course varchar(32) NOT NULL REFERENCES course(key) ON DELETE CASCADE,
            cid text NOT NULL, model text NOT NULL, signature text NOT NULL,
            embedding vector NOT NULL, PRIMARY KEY (course,cid,model))"""))


def embed(inputs, model):
    config = model_config()
    address = os.getenv("STUDYLOOP_EMBEDDING_BASE_URL", "").strip()
    key = os.getenv("STUDYLOOP_EMBEDDING_API_KEY", "").strip()
    if key and not address:
        raise ValueError("使用独立嵌入密钥时，请同时设置 STUDYLOOP_EMBEDDING_BASE_URL。")
    base = (address or config.endpoint).rstrip("/")
    if not key and base == config.endpoint:
        key = config.key
    if not key:
        raise ValueError("请在服务端设置嵌入模型使用的密钥。")
    try:
        response = httpx.post(base + "/embeddings", headers={"Authorization": "Bearer " + key},
                              json={"input": inputs, "model": model}, timeout=httpx.Timeout(90, connect=10))
        response.raise_for_status()
        entries = sorted(response.json()["data"], key=lambda item: item["index"])
        vectors = [item["embedding"] for item in entries]
        if (len(vectors) != len(inputs) or any(not isinstance(v, list) or not v or
                not all(isinstance(x, (float, int)) and math.isfinite(x) for x in v) for v in vectors)):
            raise ValueError
        return [json.dumps(v, allow_nan=False) for v in vectors]
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise ValueError("嵌入模型返回失败，请检查服务端的嵌入模型名称、地址和额度。") from None


def candidate_selector(course, existing):
    model = embedding_model()
    if not existing or not model or not model_config().model or engine.dialect.name != "postgresql":
        return None
    by_id = {n["id"]: n for n in existing}
    with engine.connect() as db:
        cached = dict(db.execute(text("SELECT cid, signature FROM concept_embedding WHERE course=:c AND model=:m"),
                                 {"c": course, "m": model}).all())
    rows = []
    for cid, node in by_id.items():
        content = node["name"] + "\n" + node["summary"]
        signature = hashlib.sha256(content.encode()).hexdigest()
        if cached.get(cid) != signature:
            rows.append((cid, signature, content))
    for start in range(0, len(rows), 10):
        batch = rows[start:start + 10]
        vecs = embed([item[2] for item in batch], model)
        with engine.begin() as db:
            db.execute(text("""INSERT INTO concept_embedding(course,cid,model,signature,embedding)
                VALUES (:c,:id,:m,:s,CAST(:v AS vector))
                ON CONFLICT(course,cid,model) DO UPDATE SET
                signature=EXCLUDED.signature, embedding=EXCLUDED.embedding"""),
                [{"c": course, "id": cid, "m": model, "s": sig, "v": v}
                 for (cid, sig, _), v in zip(batch, vecs)])

    def select_for_chunk(chunk):
        query = embed([chunk[:4000]], model)[0]
        with engine.connect() as db:
            nearest = db.scalars(text("""SELECT cid FROM concept_embedding WHERE course=:c
                AND model=:m AND cid=ANY(:ids) ORDER BY embedding <=> CAST(:v AS vector) LIMIT 24"""),
                {"c": course, "m": model, "ids": list(by_id), "v": query}).all()
        literal = [n["name"] for n in existing if n["name"].casefold() in chunk.casefold()]
        return list(dict.fromkeys(literal + [by_id[i]["name"] for i in nearest]))
    return select_for_chunk


def clear_course_vectors(db, key):
    if engine.dialect.name == "postgresql":
        # Also covers a deployment that previously enabled embeddings.
        if db.scalar(text("SELECT to_regclass('concept_embedding')")):
            db.execute(text("DELETE FROM concept_embedding WHERE course=:c"), {"c": key})
