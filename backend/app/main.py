import asyncio
import copy
import hashlib
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StringConstraints
from typing_extensions import Annotated
from sqlalchemy import case, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError

from . import jobs, storage
from .db import Course, Document, Session, initialize, now, uid
from .document_text import MAX_BYTES
from .graph import LEGACY_SLUG, document_info, normalized, snapshot, split_document_concept
from .semantic import clear_course_vectors, embedding_model, initialize_vectors
from .model_config import model_config


ALLOWED_SUFFIXES = {".pdf", ".pptx", ".txt", ".md", ".markdown"}
COOKIE = "studyloop_session"
KIND = Literal["exam", "material"]
log = logging.getLogger(__name__)


async def recovery_loop():
    while True:
        try:
            await asyncio.to_thread(jobs.recover)
        except Exception as exc:
            log.warning("Task recovery delayed (%s)", type(exc).__name__)
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(_):
    initialize()
    initialize_vectors()
    recovery = asyncio.create_task(recovery_loop())
    yield
    recovery.cancel()
    with suppress(asyncio.CancelledError):
        await recovery


app = FastAPI(title="StudyLoop", lifespan=lifespan)


@app.middleware("http")
async def identify(request: Request, call_next):
    if request.url.path in {"/api/health", "/api/agent"}:
        return await call_next(request)
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        if (origin and urlsplit(origin).netloc != request.headers.get("host")) or request.headers.get("sec-fetch-site") == "cross-site":
            return JSONResponse({"detail": "请从 StudyLoop 页面提交修改。"}, status_code=403)
    incoming = request.cookies.get(COOKIE, "")
    token = incoming if re.fullmatch(r"[A-Za-z0-9_-]{43}", incoming) else secrets.token_urlsafe(32)
    request.state.owner = hashlib.sha256(token.encode()).hexdigest()
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    if token != incoming:
        response.set_cookie(COOKIE, token, httponly=True, samesite="lax", max_age=3600*24*365,
                            secure=os.environ.get("COOKIE_SECURE") == "1" or request.url.scheme == "https")
    return response


@app.exception_handler(StaleDataError)
async def stale_edit(_, __):
    return JSONResponse({"detail": "课程刚收到另一项修改，请刷新后重试。"}, status_code=409)


def db_session():
    with Session() as db:
        yield db


def visible_courses(owner):
    # Existing installations may contain uploads inside a former starter course.
    # Reuse its stable UUID without rewriting the course, its edits or the files.
    uploads = select(Document.id).where(Document.course == Course.key, Document.blob.is_not(None)).exists()
    return select(Course).where(Course.owner == owner, (Course.slug != LEGACY_SLUG) | uploads)


def owned_course(course_id: str, request: Request, db=Depends(db_session)):
    public_id = case((Course.slug == LEGACY_SLUG, Course.key), else_=Course.slug)
    course = db.scalar(visible_courses(request.state.owner).where(public_id == course_id))
    if course is None:
        raise HTTPException(404, "找不到课程。")
    return course


def current_graph(db, course):
    return snapshot(course, jobs.documents(db, course.key))


def summary(db, course):
    graph = current_graph(db, course)
    return {key: graph[key] for key in ("id", "title")} | {
        "conceptCount": len(graph["concepts"]), "documentCount": len(graph["documents"])}


def find_doc(db, course, doc_id):
    doc = db.get(Document, (course.key, doc_id))
    if doc is None or (course.slug == LEGACY_SLUG and doc.blob is None):
        raise HTTPException(404, "找不到这份资料。")
    return doc


def find_item(items, item_id):
    for item in items:
        if item["id"] == item_id:
            return item
    raise HTTPException(404, "这项内容已不存在，请刷新课程。")


def persist(db, course, group, key, value):
    edits = copy.deepcopy(course.edits)
    edits.setdefault(group, {})[key] = value
    course.edits = edits
    db.commit()


InputName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class NewCourse(BaseModel):
    title: InputName


class FileKind(BaseModel):
    kind: KIND


class Score(BaseModel):
    rating: int | None = Field(ge=1, le=5)


class Split(BaseModel):
    name: InputName
    documentId: str


class RelationEdit(BaseModel):
    explanation: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


class QuestionEdit(BaseModel):
    conceptIds: list[str] = Field(max_length=150)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/agent")
def agent_settings(db=Depends(db_session)):
    try:
        config = model_config()
    except ValueError as exc:
        raise HTTPException(503, str(exc)) from None
    embeddings = bool(embedding_model() and db.get_bind().dialect.name == "postgresql")
    return JSONResponse(config.public(embeddings), headers={"Cache-Control": "no-store"})


@app.get("/api/courses")
def list_courses(request: Request, db=Depends(db_session)):
    courses = db.scalars(visible_courses(request.state.owner).order_by(Course.created))
    return [summary(db, c) for c in courses]


@app.post("/api/courses", status_code=201)
def add_course(payload: NewCourse, request: Request, db=Depends(db_session)):
    course = Course(owner=request.state.owner, slug=uid(), title=payload.title)
    db.add(course)
    db.commit()
    return summary(db, course)


@app.get("/api/courses/{course_id}")
def get_course(course=Depends(owned_course), db=Depends(db_session)):
    return current_graph(db, course)


@app.post("/api/courses/{course_id}/documents", status_code=202)
def upload(background: BackgroundTasks, file: UploadFile = File(...), kind: KIND = Form("material"),
           course=Depends(owned_course), db=Depends(db_session)):
    filename = Path((file.filename or "").replace("\\", "/")).name
    if not filename or len(filename) > 255 or Path(filename).suffix.lower() not in ALLOWED_SUFFIXES:
        raise HTTPException(422, "请选择 PDF、PPTX、Markdown 或 TXT 文件。")
    data = file.file.read(MAX_BYTES + 1)
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(413, "请上传非空且不超过 20 MiB 的文件。")
    digest = hashlib.sha256(data).hexdigest()
    match = select(Document).where(Document.course == course.key, Document.digest == digest)
    existing = db.scalar(match)
    if existing:
        return document_info(existing)
    doc_id = uid()
    key = course.key + "/" + doc_id
    storage.save(key, data)
    doc = Document(course=course.key, id=doc_id, name=filename, digest=digest, kind=kind, blob=key)
    try:
        db.add(doc)
        db.commit()
    except IntegrityError:
        db.rollback()
        storage.remove(key)
        existing = db.scalar(match)
        if existing:
            return document_info(existing)
        raise
    except Exception:
        db.rollback()
        storage.remove(key)
        raise
    background.add_task(jobs.dispatch, course.key, doc.id, doc.generation)
    return document_info(doc)


def enqueue(doc, db, background):
    # Concurrent clicks on one revision must not start two paid runs.
    token = uid()
    changed = db.execute(update(Document).where(
        Document.course == doc.course, Document.id == doc.id, Document.generation == doc.generation
    ).values(status="queued", error=None, generation=token, changed=now(),
             result={**(doc.result or {}), "agent": None}))
    if not changed.rowcount:
        raise HTTPException(409, "这份文件正在更新，请稍后刷新。")
    db.commit()
    background.add_task(jobs.dispatch, doc.course, doc.id, doc.generation)


@app.patch("/api/courses/{course_id}/documents/{doc_id}")
def change_kind(doc_id: str, payload: FileKind, background: BackgroundTasks,
                course=Depends(owned_course), db=Depends(db_session)):
    doc = find_doc(db, course, doc_id)
    if doc.kind != payload.kind:
        doc.kind = payload.kind
        if doc.blob:
            enqueue(doc, db, background)
        else:
            db.commit()
    return document_info(doc)


@app.post("/api/courses/{course_id}/documents/{doc_id}/reanalyze", status_code=202)
def reanalyze(doc_id: str, background: BackgroundTasks, course=Depends(owned_course), db=Depends(db_session)):
    doc = find_doc(db, course, doc_id)
    if doc.status != "ready" or not doc.blob:
        raise HTTPException(409, "只有已整理的原始文件可以重新整理。")
    enqueue(doc, db, background)
    return document_info(doc)


@app.post("/api/courses/{course_id}/documents/{doc_id}/retry")
def retry(doc_id: str, background: BackgroundTasks, course=Depends(owned_course), db=Depends(db_session)):
    doc = find_doc(db, course, doc_id)
    if doc.status == "error" and doc.blob:
        enqueue(doc, db, background)
    return document_info(doc)


@app.delete("/api/courses/{course_id}/documents/{doc_id}")
def delete_doc(doc_id: str, course=Depends(owned_course), db=Depends(db_session)):
    doc = find_doc(db, course, doc_id)
    key = doc.blob
    storage.remove(key)
    clear_course_vectors(db, course.key)
    db.delete(doc)
    db.commit()
    return {"ok": True}


@app.patch("/api/courses/{course_id}/concepts/{cid}")
def rate(cid: str, payload: Score, course=Depends(owned_course), db=Depends(db_session)):
    find_item(current_graph(db, course)["concepts"], cid)
    persist(db, course, "ratings", cid, payload.rating)
    return {"ok": True}


@app.post("/api/courses/{course_id}/concepts/{cid}/split")
def split(cid: str, payload: Split, course=Depends(owned_course), db=Depends(db_session)):
    nodes = current_graph(db, course)["concepts"]
    node = find_item(nodes, cid)
    doc_ids = {s["documentId"] for s in node["sources"]}
    if payload.documentId not in doc_ids or len(doc_ids) < 2:
        raise HTTPException(422, "请选择具有多个文件来源的知识点，然后指定拆出的文件。")
    if any(normalized(n["name"]) == normalized(payload.name) for n in nodes):
        raise HTTPException(422, "请给拆出的知识点取一个不同的名称。")
    target = uid()
    document = find_doc(db, course, payload.documentId)
    course.edits = split_document_concept(course.edits, document, cid, target, payload.name)
    db.commit()
    return {"id": target}


@app.patch("/api/courses/{course_id}/relations/{rid}")
def edit_edge(rid: str, payload: RelationEdit, course=Depends(owned_course), db=Depends(db_session)):
    find_item(current_graph(db, course)["relations"], rid)
    persist(db, course, "relations", rid, payload.explanation)
    return {"ok": True}


@app.delete("/api/courses/{course_id}/relations/{rid}")
def remove_edge(rid: str, course=Depends(owned_course), db=Depends(db_session)):
    find_item(current_graph(db, course)["relations"], rid)
    persist(db, course, "relations", rid, None)
    return {"ok": True}


@app.patch("/api/courses/{course_id}/questions/{qid}")
def correct_question(qid: str, payload: QuestionEdit, course=Depends(owned_course), db=Depends(db_session)):
    graph = current_graph(db, course)
    find_item(graph["questions"], qid)
    concepts = list(dict.fromkeys(payload.conceptIds))
    if set(concepts) - {n["id"] for n in graph["concepts"]}:
        raise HTTPException(422, "指定的知识点不属于本课程。")
    persist(db, course, "questions", qid, concepts)
    return {"ok": True}
