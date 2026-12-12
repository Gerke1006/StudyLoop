import logging
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Event, Thread

from sqlalchemy import and_, or_, select, update

from . import storage
from .db import Course, Document, Session, now, uid
from .graph import prepare_result, snapshot
from .semantic import candidate_selector
from .model_config import model_config


log = logging.getLogger(__name__)
executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="studyloop-import")
BROKER = os.environ.get("CELERY_BROKER_URL")
LEASE_SECONDS = 300


def documents(db, key):
    return list(db.scalars(select(Document).where(Document.course == key)
                           .order_by(Document.created, Document.id)))


def dispatch(key, doc_id, generation):
    try:
        if BROKER:
            from .worker import import_document
            import_document.apply_async(args=(key, doc_id, generation), retry=False)
        else:
            executor.submit(run, key, doc_id, generation)
    except Exception as exc:
        # The persisted queued row can be dispatched again by the recovery loop.
        log.warning("Could not dispatch import %s (%s)", doc_id, type(exc).__name__)


def heartbeat(filters, stopping):
    while not stopping.wait(45):
        try:
            with Session.begin() as db:
                if not db.execute(update(Document).where(*filters).values(changed=now())).rowcount:
                    return
        except Exception as exc:
            log.warning("Import heartbeat failed (%s)", type(exc).__name__)


def run(key, doc_id, generation):
    claim = uid()
    identity = (Document.course == key, Document.id == doc_id)
    current = (*identity, Document.generation == claim)
    with Session.begin() as db:
        locked = db.execute(update(Document).where(*identity, Document.generation == generation,
                            or_(Document.status == "queued",
                                and_(Document.status == "processing", Document.changed < now() - LEASE_SECONDS)))
                            .values(status="processing", generation=claim, changed=now()))
        if not locked.rowcount:
            return
    stopping = Event()
    Thread(target=heartbeat, args=(current, stopping), daemon=True).start()
    try:
        from .extractor import extract_document
        with Session() as db:
            doc = db.get(Document, (key, doc_id))
            if not doc or doc.generation != claim:
                return
            name, kind, blob = doc.name, doc.kind, doc.blob
            course = db.get(Course, key)
            docs = documents(db, key)
            previous = doc.result or {}
            # A parent supported only by the previous extraction will disappear
            # on replacement. Reuse its ID but never promise it to the model.
            existing = snapshot(course, docs)["concepts"]
            candidates = (snapshot(course, [d for d in docs if d.id != doc_id])["concepts"]
                          if previous.get("concepts") else existing)

        def progress(report):
            # Keep the last good extraction readable until this attempt succeeds.
            with Session.begin() as db:
                changed = db.execute(update(Document).where(*current).values(
                    changed=now(), result={**previous, "agent": report}))
                if not changed.rowcount:
                    raise ValueError("任务已被替换或取消。")

        options = {}
        config = model_config()
        if config.model:
            config.validate()
            options["notify"] = progress
            selector = candidate_selector(key, candidates)
            if selector:
                options["candidate_selector"] = selector
        raw = extract_document(storage.read(blob), name, kind, [c["name"] for c in candidates], **options)
        output = prepare_result(raw, existing, doc_id)
        values = {"status": "ready", "result": output, "error": None}
    except ValueError as exc:
        values = {"status": "error", "error": str(exc)[:450]}
    except Exception as exc:
        log.warning("Import %s failed (%s)", doc_id, type(exc).__name__)
        values = {"status": "error", "error": "处理失败。请确认文件可读取及模型服务可用，然后重试。"}
    finally:
        stopping.set()
    with Session.begin() as db:
        db.execute(update(Document).where(*current).values(**values, changed=now()))


def recover():
    claimed = []
    with Session.begin() as db:
        pending = list(db.execute(select(Document.course, Document.id, Document.generation, Document.status, Document.changed)
                       .where(or_(and_(Document.status == "queued", Document.changed < now() - 60),
                                  and_(Document.status == "processing", Document.changed < now() - LEASE_SECONDS)))
                       .order_by(Document.changed).limit(64)))
        for key, doc_id, generation, status, changed in pending:
            # A queued message may still be waiting in a busy broker. Keep it
            # valid; rotate only an expired worker's token to fence its writes.
            publish_token = generation if status == "queued" else uid()
            result = db.execute(update(Document).where(Document.course == key, Document.id == doc_id,
                       Document.generation == generation, Document.status == status, Document.changed == changed)
                       .values(status="queued", generation=publish_token, changed=now()).returning(Document.generation))
            next_generation = result.scalar_one_or_none()
            if next_generation:
                claimed.append((key, doc_id, next_generation))
    for job in claimed:
        dispatch(*job)
