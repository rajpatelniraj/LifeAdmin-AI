import os
from datetime import datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main, reminders as r


class Reminders(TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(TemporaryDirectory()))/'test.db'
        self.enterContext(patch.object(main, 'DB', self.path))
        self.enterContext(patch.dict(os.environ, LIFEADMIN_MAIL='NO', LIFEADMIN_TIME='09:00',
                                     LIFEADMIN_SMTP='mail.invalid', LIFEADMIN_PASSWORD='example',
                                     LIFEADMIN_ADDRESS='test@example.invalid'))
        self.client = self.enterContext(TestClient(main.app))
        self.assertEqual(self.client.post("/api/account/register",json=dict(username="tester",password="Testing_Only_123")).status_code,201)
        self.client.get("/api/records")
        self.path=next(self.path.parent.glob('records-*.sqlite3'))
        self.smtp = self.enterContext(patch.object(r.smtplib,'SMTP_SSL'))
        self.send = self.smtp.return_value.__enter__.return_value.send_message
        self.now = datetime(2026,12,29,9,0,tzinfo=r.IST)

    def add(self, days=0, state='open'):
        row = dict(name='private name',kind='बीमा',amount='12345',state=state,
                   date=str(self.now.date()+timedelta(days=days)))
        rev = self.client.get('/api/records').json()['revision']
        self.assertEqual(self.client.post(f'/api/records?revision={rev}',json=row).status_code,201)

    def test_default(self):
        self.add()
        r.tick(self.path,self.now)
        self.smtp.assert_not_called()
        self.assertEqual(self.client.get('/api/reminders').json()['mode'],'off')

    def test_order(self):
        for d in [7,8,0,1,-3]:
            self.add(d)
        self.add(-1,'done')
        self.assertEqual([x['days'] for x in r.view(self.path,self.now)['items']],[-3,0,1,7])

    def test_schedule(self):
        os.environ['LIFEADMIN_MAIL']='YES'
        r.tick(self.path,self.now)
        self.add()
        r.tick(self.path,self.now-timedelta(minutes=1))
        self.smtp.assert_not_called()
        r.tick(self.path,self.now)
        r.tick(self.path,self.now+timedelta(hours=1))
        self.send.assert_called_once()
        msg = self.send.call_args.args[0]
        self.assertEqual(msg['To'],msg['From'])
        self.assertNotIn('private name',msg.get_content())
        self.assertNotIn('12345',msg.get_content())
        self.assertEqual(r.view(self.path,self.now)['status'],'sent')
        r.tick(self.path,self.now+timedelta(days=1))
        self.assertEqual(self.send.call_count,2)

    def test_failure(self):
        os.environ['LIFEADMIN_MAIL']='YES'
        self.add()
        self.smtp.side_effect=OSError
        for _ in range(2):
            r.tick(self.path,self.now)
        self.smtp.assert_called_once()
        self.assertEqual(r.view(self.path,self.now)['status'],'failed')

    def test_invalid_time(self):
        os.environ.update(LIFEADMIN_MAIL='YES',LIFEADMIN_TIME='25:00')
        self.add()
        r.tick(self.path,self.now)
        self.smtp.assert_not_called()
        self.assertEqual(r.options()[0],'invalid')
