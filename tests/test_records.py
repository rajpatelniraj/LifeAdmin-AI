from unittest import TestCase
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main

class Tests(TestCase):
    def setUp(self):
        root=self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(main,'DB',Path(root)/'db.sqlite'))
        self.c=self.enterContext(TestClient(main.app))
        self.assertEqual(self.c.post("/api/account/register",json=dict(username="tester",password="Testing_Only_123")).status_code,201)
        self.row=dict(name='Home',vendor='Demo',date='2027-01-12',amount='1250',state='open',kind='बिल')
    def add(self):
        return self.c.post('/api/records?revision=0',json=self.row)
    def view(self):
        return self.c.get('/api/records').json()
    def test_crud(self):
        self.assertEqual(self.add().status_code,201)
        r=self.c.put('/api/records/1?revision=1',json=dict(self.row,state='done'))
        self.assertEqual(r.json()['records'][0]['state'],'done')
        self.assertEqual(self.c.delete('/api/records/1?revision=2').json()['records'],[])
    def test_restart(self):
        self.add()
        with TestClient(main.app) as c:
            c.cookies.update(self.c.cookies)
            self.assertEqual(c.get('/api/records').json()['records'][0]['name'],'Home')
    def test_conflict(self):
        self.add()
        self.assertEqual(self.add().status_code,409)
        self.assertEqual(self.c.delete('/api/records/1?revision=0').status_code,409)
        self.assertEqual(self.view()['revision'],1)
    def test_invalid(self):
        for k,v in [('date','2027-02-29'),('name',' '),('amount','-90'),('amount','1.011'),('state','unknown'),('kind','other')]:
            r=self.c.post('/api/records?revision=0',json={**self.row,k:v})
            self.assertEqual(r.status_code,422)
        self.assertEqual(self.view()['revision'],0)
    def test_merge(self):
        self.add()
        batch=[self.row,self.row,dict(self.row,kind='दस्तावेज़',amount='')]
        r=self.c.post('/api/import?revision=1',json={'records':batch})
        self.assertEqual(r.json()['added'],1)
        self.assertEqual(len(self.view()['records']),2)
    def test_replace(self):
        self.add()
        r=self.c.post('/api/import?revision=1',json={'records':[{},self.row],'mode':'replace'})
        self.assertEqual(r.status_code,422)
        self.assertEqual(len(self.view()['records']),1)
        r=self.c.post('/api/import?revision=1',json={'records':[],'mode':'replace'})
        self.assertEqual(r.json()['records'],[])
    def test_missing(self):
        self.assertEqual(self.c.delete('/api/records/10?revision=0').status_code,404)
        self.assertEqual(self.view()['revision'],0)
    def test_origin(self):
        self.assertEqual(self.c.get('/api/records',headers={'Origin':'https://example.com'}).status_code,403)
