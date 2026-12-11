FROM python:3.12.13-slim-bookworm
WORKDIR /srv/studyloop
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY requirements*.txt ./
RUN pip install --no-cache-dir -r requirements-prod.txt
ARG WITH_OCR=0
RUN if [ "$WITH_OCR" = "1" ]; then apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir -r requirements-ocr.txt; fi
COPY app ./app
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
