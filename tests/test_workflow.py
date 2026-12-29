from datetime import date, timedelta
from unittest import TestCase
from fastapi.testclient import TestClient
from backend.workflow import analyze
from backend import main
from unittest.mock import patch
from tempfile import TemporaryDirectory
from pathlib import Path

now = date(2026,12,29)

def row(days=0, **changes):
    return dict(dict(name='Internet bill', kind='बिल', vendor='Net service',
                     state='open', amount='599', date=str(now+timedelta(days=days))), **changes)

class WorkflowTests(TestCase):
    def test_dates(self):
        records = [row(i,kind='वारंटी') for i in [-1,0,1,7,8,30,31]]
        r = analyze(records+[row(state='done')],now)
        self.assertEqual(r['warranties'],dict(past=[0],today=[1],week=[2,3],month=[4,5],later=[6]))
        self.assertEqual(r['deadlines'],r['warranties'])
        self.assertEqual(len(r['actions']),6)

    def test_payment(self):
        r = analyze([row(state='done'),row(vendor='NET   Service',amount='599.00'),row(1)],now)
        self.assertEqual(r['payments'],[dict(ids=[0,1],done=1)])
        self.assertEqual(len(r['actions']),2)

    def test_exclusions(self):
        records=[row(),row(vendor='Other'),row(kind='बीमा'),row(2),row(amount='0'),row(amount='0')]
        self.assertFalse(analyze(records,now)['payments'])

    def test_hint(self):
        records=[row(name='पासपोर्ट')]
        self.assertEqual(analyze(records,now)['documents']['hints'],{0:'दस्तावेज़'})
        self.assertEqual(records[0]['kind'],'बिल')
        self.assertFalse(analyze([],now)['actions'])

    def test_read_only(self):
        root=self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(main,'DB',Path(root)/'db.sqlite'))
        c=self.enterContext(TestClient(main.app))
        self.assertEqual(c.post("/api/account/register",json=dict(username="tester",password="Testing_Only_123")).status_code,201)
        before=c.get('/api/records').json()
        self.assertEqual(c.post('/api/analyze',json={'records':[row()]}).status_code,200)
        self.assertEqual(c.post('/api/analyze',json={'records':[row(amount='-1')]}).status_code,422)
        self.assertEqual(before,c.get('/api/records').json())
