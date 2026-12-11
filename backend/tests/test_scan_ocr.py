"""Run with STUDYLOOP_TEST_OCR=1 and requirements-ocr.txt installed."""
import io
import os
from pathlib import Path

import pytest

from app.document_text import read_text


@pytest.mark.skipif(os.getenv("STUDYLOOP_TEST_OCR") != "1", reason="optional ONNX OCR integration")
def test_image_only_pdf_uses_actual_ocr(monkeypatch):
    from PIL import Image, ImageDraw, ImageFont

    monkeypatch.setenv("STUDYLOOP_OCR", "1")
    font_path = Path(os.getenv("STUDYLOOP_TEST_FONT", "C:/Windows/Fonts/msyh.ttc"))
    image = Image.new("RGB", (1000, 250), "white")
    if font_path.is_file():
        font = ImageFont.truetype(str(font_path), 46)
        lines = ["操作系统课程", "死锁预防：破坏循环等待条件"]
        required = ["操作系统", "循环等待"]
    else:
        font = ImageFont.load_default(size=46)
        lines = ["Operating systems", "Deadlock prevention"]
        required = lines
    draw = ImageDraw.Draw(image)
    for index, line in enumerate(lines):
        draw.text((28, 25 + 85 * index), line, fill="black", font=font)
    pdf = io.BytesIO()
    image.save(pdf, format="PDF", resolution=120)
    recognized = read_text(pdf.getvalue(), "scan.pdf")
    assert all(fragment.casefold() in recognized.casefold() for fragment in required)
