from celery import Celery
from .jobs import BROKER, run

celery_app = Celery("studyloop", broker=BROKER)
celery_app.conf.update(task_acks_late=True, task_reject_on_worker_lost=True,
                       worker_prefetch_multiplier=1, task_ignore_result=True)


@celery_app.task(name="studyloop.import_document")
def import_document(course, document, generation):
    run(course, document, generation)
