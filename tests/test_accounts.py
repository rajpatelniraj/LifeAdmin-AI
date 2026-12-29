from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main


class Accounts(TestCase):
    def setUp(self):
        path=Path(self.enterContext(TemporaryDirectory()))/'accounts.sqlite3'
        self.enterContext(patch.object(main,'DB',path))
        self.c=self.enterContext(TestClient(main.app))
        self.login=dict(username='first',password='Example_pass_01')

    def register(self):
        self.assertEqual(self.c.post('/api/account/register',json=self.login).status_code,201)

    def test_signed_out(self):
        for path in ['records','reminders']:
            self.assertEqual(self.c.get('/api/'+path).status_code,401)
        self.assertEqual(self.c.post('/api/analyze',json={'records':[]}).status_code,401)
        self.assertEqual(self.c.post('/api/scan',content=b'x').status_code,401)

    def test_logout(self):
        self.register()
        self.assertEqual(self.c.post('/api/account/logout',json={}).status_code,200)
        self.assertEqual(self.c.get('/api/records').status_code,401)
        self.assertEqual(self.c.post('/api/account/login',json=self.login).status_code,200)

    def test_isolation(self):
        self.register()
        r=dict(name='Personal',date='2025-01-01',kind='बिल')
        self.assertEqual(self.c.post('/api/records?revision=0',json=r).status_code,201)
        self.c.post('/api/account/register',json=dict(self.login,username='second'))
        self.assertEqual(self.c.get('/api/records').json(),dict(records=[],revision=0))
        self.assertFalse(self.c.get('/api/reminders').json()['items'])
        self.assertEqual(self.c.get('/api/records',headers={'x-lifeadmin-user':'first'}).status_code,401)
        self.assertEqual(self.c.delete('/api/records/1?revision=0').status_code,404)
        self.c.post('/api/account/login',json=self.login)
        self.assertEqual(self.c.get('/api/records').json()['records'][0]['name'],'Personal')

    def test_invalid(self):
        self.register()
        self.assertEqual(self.c.post('/api/account/register',json=self.login).status_code,409)
        self.assertEqual(self.c.post('/api/account/login',json=dict(self.login,password='wrong_password')).status_code,401)
