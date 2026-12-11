"""Read supported course files into text, keeping their original wording."""

from io import BytesIO
from functools import lru_cache
from pathlib import Path
from threading import Lock
from zipfile import BadZipFile, ZipFile
import os

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pypdf import PdfReader


MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 200
MAX_CHARACTERS = 180_000
MAX_ZIP_BYTES = 100 * 1024 * 1024
MAX_ZIP_ENTRIES = 3000
OCR_MAX_SIDE = 2200
OCR_LOCK = Lock()


@lru_cache(maxsize=1)
def _ocr_engine():
    from rapidocr_onnxruntime import RapidOCR

    return RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1)


def _ocr_page(data, number):
    """Render the requested page and run the bundled Chinese ONNX models."""
    if os.getenv("STUDYLOOP_OCR", "").lower() not in {"1", "true", "yes"}:
        raise ValueError(f"第 {number} 页只有图像。请开启 OCR 后重试，或上传带文字层的 PDF。")
    try:
        import pypdfium2
        engine = _ocr_engine()
    except ImportError as exc:
        raise ValueError("后台未安装扫描识别依赖。请安装 requirements-ocr.txt 后重试。") from exc
    try:
        # PDFium requires serialized native calls within one process.
        with OCR_LOCK, pypdfium2.PdfDocument(data) as document:
            page = document[number - 1]
            scale = min(3.0, OCR_MAX_SIDE / max(page.get_size()))
            bitmap = page.render(scale=scale)
            result, _ = engine(bitmap.to_pil().convert("RGB"))
            text = "\n".join(line[1] for line in result or []).strip()
    except Exception as exc:
        raise ValueError(f"第 {number} 页 OCR 失败。请检查识别引擎或上传可复制文字的版本。") from exc
    if not text:
        raise ValueError(f"第 {number} 页未识别出文字，请检查清晰度或补充文字版。")
    return text


def _pdf_blocks(data):
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted and not reader.decrypt(""):
        raise ValueError("PDF 设置了打开密码，请解锁后上传。")
    if len(reader.pages) > MAX_PAGES:
        raise ValueError(f"文件超过 {MAX_PAGES} 页，请分章上传。")
    for number, page in enumerate(reader.pages, start=1):
        text = page.extract_text().strip()
        if not text and len(page.images):
            text = _ocr_page(data, number)
        if text:
            yield text


def _slide_text(shapes):
    for shape in shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from _slide_text(shape.shapes)
        elif shape.has_table:
            for row in shape.table.rows:
                yield " | ".join(cell.text for cell in row.cells)
        elif shape.has_text_frame:
            yield shape.text_frame.text


def _pptx_blocks(data):
    with ZipFile(BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > MAX_ZIP_ENTRIES or sum(i.file_size for i in entries) > MAX_ZIP_BYTES:
            raise ValueError("PPTX 解压后过大，请分章导出或压缩其中的图片。")
    slide_deck = Presentation(BytesIO(data))
    if len(slide_deck.slides) > MAX_PAGES:
        raise ValueError(f"幻灯片超过 {MAX_PAGES} 张，请分章上传。")
    for number, slide in enumerate(slide_deck.slides, start=1):
        title = slide.shapes.title
        if title is not None and title.text.strip():
            yield "# " + title.text.strip()
        others = (shape for shape in slide.shapes if title is None or shape.shape_id != title.shape_id)
        body = "\n".join(_slide_text(others)).strip()
        if body:
            yield body
        elif title is None and any(s.shape_type == MSO_SHAPE_TYPE.PICTURE for s in slide.shapes):
            raise ValueError(f"第 {number} 张幻灯片是图片，请导出为 PDF 后使用 OCR 导入。")


def read_text(data: bytes, filename: str) -> str:
    if not data:
        raise ValueError("文件为空。")
    if len(data) > MAX_BYTES:
        raise ValueError("单个文件最大 20 MiB，请分章上传。")
    suffix = Path(filename).suffix.lower()
    try:
        if suffix in {".txt", ".md", ".markdown"}:
            blocks = [data.decode("utf-8-sig")]
        elif suffix == ".pdf":
            blocks = _pdf_blocks(data)
        elif suffix == ".pptx":
            blocks = _pptx_blocks(data)
        else:
            raise ValueError("支持 PDF、PPTX、Markdown 和 UTF-8 文本文件。")
        parts = []
        length = 0
        for block in blocks:
            block = block.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "").strip()
            if block:
                length += len(block) + 2
                if length > MAX_CHARACTERS:
                    raise ValueError("正文太长，请按章节拆分文件。")
                parts.append(block)
    except UnicodeDecodeError as exc:
        raise ValueError("文本编码无法识别，请另存为 UTF-8 后上传。") from exc
    except BadZipFile as exc:
        raise ValueError("无法打开 PPTX，请检查文件格式。") from exc
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("文件读取失败，请确认文件完整并重新导出。") from exc
    if not parts:
        raise ValueError("没有可整理的文字，请检查文件内容。")
    return "\n\n".join(parts)
