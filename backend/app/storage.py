"""Generated object keys only. The original client filename is kept in SQL."""
import os
from functools import lru_cache
from .db import DATA_DIR


@lru_cache(maxsize=1)
def client():
    import boto3
    return boto3.client("s3", endpoint_url=os.environ.get("S3_ENDPOINT_URL") or None)


def save(key, data):
    bucket = os.environ.get("S3_BUCKET")
    if bucket:
        client().put_object(Bucket=bucket, Key=key, Body=data)
    else:
        path = DATA_DIR / "uploads" / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def read(key):
    bucket = os.environ.get("S3_BUCKET")
    if bucket:
        with client().get_object(Bucket=bucket, Key=key)["Body"] as stream:
            return stream.read()
    return (DATA_DIR / "uploads" / key).read_bytes()


def remove(key):
    if not key:
        return
    bucket = os.environ.get("S3_BUCKET")
    if bucket:
        client().delete_object(Bucket=bucket, Key=key)
    else:
        (DATA_DIR / "uploads" / key).unlink(missing_ok=True)
