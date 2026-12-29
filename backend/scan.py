"""Local single-page document reader. No files are saved by the app."""
import io
import math
import os
from pathlib import Path
import shutil
import subprocess
from threading import Lock

import pypdfium2 as pdf
from PIL import Image, ImageOps
from fastapi import HTTPException

reader_lock = Lock()  # PDFium calls must not overlap.
LIMIT = 8 * 1024 * 1024


def ocr(image):
    binary = os.getenv('TESSERACT_CMD') or shutil.which('tesseract')
    if not binary:
        path = Path(os.getenv('ProgramFiles', 'C:/Program Files'))/'Tesseract-OCR/tesseract.exe'
        if path.is_file():
            binary = str(path)
    if not binary:
        raise HTTPException(503, 'फोटो और स्कैन के लिए Tesseract OCR इंस्टॉल करें। README देखें।')
    image.thumbnail((3200,3200))
    buf = io.BytesIO()
    ImageOps.autocontrast(image.convert('L')).save(buf, 'PNG')
    try:
        env = {k:v for k,v in os.environ.items() if not k.startswith("LIFEADMIN_")}
        languages = subprocess.check_output([binary,'--list-langs'],timeout=5,env=env).splitlines()
        lang = 'eng+hin' if b'hin' in languages else 'eng'
        result = subprocess.run([binary,'stdin','stdout','-l',lang,'--psm','6'],
                                input=buf.getvalue(), capture_output=True, check=True, timeout=35,env=env)
    except (OSError, subprocess.SubprocessError):
        raise HTTPException(503, 'OCR पूरा नहीं हुआ। Tesseract और eng डेटा जाँचें या छोटी साफ़ फोटो दें।')
    return result.stdout.decode('utf8',errors='replace'), 'OCR · '+lang


def read_page(raw, page, force):
    with reader_lock:
        count = 1
        try:
            if raw.startswith(b'%PDF-'):
                with pdf.PdfDocument(raw) as doc:
                    count = len(doc)
                    if not 1 <= page <= count:
                        raise HTTPException(422, f'PDF में {count} पन्ने हैं। सही पन्ना चुनें।')
                    p = doc[page-1]
                    text = '' if force else p.get_textpage().get_text_range().strip()
                    if len(text) >= 12:
                        method = 'PDF text'
                    else:
                        side = max(p.get_size())
                        if not math.isfinite(side) or side < 1:
                            raise ValueError
                        bitmap = p.render(scale=min(3,3000/side))
                        text, method = ocr(bitmap.to_pil())
            else:
                if page != 1:
                    raise HTTPException(422,'फोटो के लिए पन्ना 1 चुनें।')
                with Image.open(io.BytesIO(raw), formats=['PNG','JPEG']) as img:
                    if img.width * img.height > 20000000:
                        raise HTTPException(413,'20 मेगापिक्सेल तक की फोटो चुनें।')
                    text, method = ocr(ImageOps.exif_transpose(img))
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(422,'फ़ाइल नहीं खुली। साफ़ JPG, PNG या बिना पासवर्ड की PDF दें।')
    text = text.strip()
    if not text:
        raise HTTPException(422,'टेक्स्ट नहीं मिला। सीधी, साफ़ फोटो या दूसरा पन्ना चुनें।')
    return dict(text=text[:6000], truncated=len(text)>6000, pages=count, method=method)
