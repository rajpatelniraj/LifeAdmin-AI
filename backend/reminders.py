"""IST reminders. Outgoing mail requires an explicit server-side opt-in."""
from contextlib import closing
from datetime import datetime, date
from email.message import EmailMessage
import logging
import os
import re
import smtplib
import sqlite3
import ssl
from threading import Event, Thread

from .workflow import IST


def options():
    env = os.environ
    at = env.get('LIFEADMIN_TIME', '09:00')
    if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', at):
        return 'invalid', '09:00'
    if env.get('LIFEADMIN_MAIL') != 'YES':
        return 'off', at
    address = env.get('LIFEADMIN_ADDRESS','')
    if not (re.fullmatch(r'[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+', address)
            and env.get('LIFEADMIN_PASSWORD') and env.get('LIFEADMIN_SMTP')):
        return 'invalid', at
    return 'on', at


def summary(db, now):
    tasks = []
    for rid, name, kind, due in db.execute(
            "SELECT id,name,kind,date FROM records WHERE state='open' ORDER BY date,id"):
        days = (date.fromisoformat(due)-now.date()).days
        if days > 7:
            break
        label = (f'{-days} दिन बीते' if days < 0 else 'आज' if days == 0
                 else 'कल' if days == 1 else f'{days} दिन बाद')
        tasks.append(dict(id=rid,name=name,kind=kind,date=due,days=days,label=label))
    return tasks


def view(path, now=None):
    now = now or datetime.now(IST)
    day = now.date().isoformat()
    mode, at = options()
    with closing(sqlite3.connect(path)) as db:
        db.execute('BEGIN')
        status = db.execute('SELECT status FROM digest WHERE day=?',(day,)).fetchone()
        return dict(day=day, time=at, mode=mode, status=status[0] if status else 'waiting',
                    ready=now.strftime('%H:%M') >= at, items=summary(db,now))


def send(day, items):
    address = os.environ['LIFEADMIN_ADDRESS']
    msg = EmailMessage()
    msg['From'] = msg['To'] = address
    msg['Subject'] = f'LifeAdmin | {day} | {len(items)} reminders'
    lines = [f"{x['date']} • {x['kind']} • {x['label']}" for x in items]
    msg.set_content('आज की कार्यसूची\n\n'+'\n'.join(lines)+'\n\nविवरण के लिए LifeAdmin खोलें।')
    with smtplib.SMTP_SSL(os.environ['LIFEADMIN_SMTP'],465,timeout=15,
                          context=ssl.create_default_context()) as smtp:
        smtp.login(address,os.environ['LIFEADMIN_PASSWORD'])
        smtp.send_message(msg)


def tick(path, now=None):
    now = now or datetime.now(IST)
    mode, at = options()
    if mode != 'on' or now.strftime('%H:%M') < at:
        return
    day = now.date().isoformat()
    with closing(sqlite3.connect(path)) as db:
        with db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('SELECT 1 FROM digest WHERE day=?',(day,)).fetchone():
                return
            items = summary(db,now)
            if not items:
                return
            db.execute("INSERT INTO digest VALUES(?, 'attempted')",(day,))
        try:
            send(day,items)
            status = 'sent'
        except Exception:
            # A connection failure after submission can leave delivery uncertain.
            status = 'failed'
        with db:
            db.execute('UPDATE digest SET status=? WHERE day=?',(status,day))


def start(path):
    stop = Event()

    def run():
        while not stop.is_set():
            try:
                tick(path)
            except sqlite3.Error:
                logging.warning('LifeAdmin reminder database unavailable')
            stop.wait(60)

    if options()[0] == 'on':
        Thread(target=run, daemon=True).start()
    return stop
