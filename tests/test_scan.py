from tempfile import TemporaryDirectory
from backend import main
from pathlib import Path
from unittest import TestCase, skipUnless
from unittest.mock import patch
from shutil import which
from fastapi.testclient import TestClient
from backend.main import app
from backend.scan import LIMIT

samples = Path(__file__).resolve().parents[1]/'samples'


class ScanTests(TestCase):
    def setUp(self):
        self.enterContext(patch.object(main,"DB",Path(self.enterContext(TemporaryDirectory()))/"db"))
        self.client = self.enterContext(TestClient(app))
        self.assertEqual(self.client.post("/api/account/register",json=dict(username="tester",password="Testing_Only_123")).status_code,201)

    def scan(self, data, page=1):
        return self.client.post('/api/scan?page='+str(page),content=data,
                                headers={'content-type':'application/octet-stream'})

    def test_pdf(self):
        result = self.scan((samples/'demo.pdf').read_bytes()).json()
        self.assertEqual(result['pages'],2)
        self.assertIn('1,250.50',result['text'])
        self.assertEqual(result['method'],'PDF text')

    @skipUnless(which('tesseract'),'Tesseract not on PATH')
    def test_image_and_scan(self):
        for name,page in [('demo.png',1),('demo.pdf',2)]:
            result = self.scan((samples/name).read_bytes(),page).json()
            self.assertIn('15/01/2027',result['text'])
            self.assertIn('OCR',result['method'])

    def test_invalid_page(self):
        self.assertEqual(self.scan((samples/'demo.pdf').read_bytes(),3).status_code,422)

    def test_invalid_file(self):
        self.assertEqual(self.scan(b'not a file').status_code,422)

    def test_limit(self):
        self.assertEqual(self.scan(b'x'*(LIMIT+1)).status_code,413)

    def test_ocr_missing(self):
        with patch('backend.scan.subprocess.check_output',side_effect=OSError):
            self.assertEqual(self.scan((samples/'demo.png').read_bytes()).status_code,503)
