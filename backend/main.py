"""Local, single-user paperwork and deadline manager."""
import os
import sqlite3
from . import reminders, accounts
from fastapi import Depends
from fastapi.responses import HTMLResponse, RedirectResponse
from contextlib import asynccontextmanager, closing, contextmanager
from datetime import date as Date
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parents[1]
DB = Path(os.environ.get('LIFEADMIN_DB',ROOT/'data/accounts.sqlite3'))
MAX = 3000

class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True)

class Record(StrictModel):
    name: str = Field(min_length=1,max_length=70)
    vendor: str = Field(default='',max_length=60)
    kind: Literal['बिल','वारंटी','बीमा','दस्तावेज़','सदस्यता']
    amount: str = Field(default='',pattern=r'^(?:[0-9]{1,11}(?:\.[0-9]{1,2})?)?$')
    date: Date = Field(ge=Date(1900,1,1),le=Date(2200,12,31))
    state: Literal['open','done']='open'

    @field_validator('amount')
    @classmethod
    def amount_limit(cls,x):
        if x and float(x)>10**9:
            raise ValueError('Maximum exceeded')
        return x

class Batch(StrictModel):
    records: list[Record] = Field(max_length=MAX)
    mode: Literal['merge','replace']='merge'

def vault(key):
    path = DB.with_name('records-'+key+'.sqlite3')
    with closing(sqlite3.connect(path)) as db,db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,vendor TEXT NOT NULL,kind TEXT NOT NULL,
            amount TEXT NOT NULL,date TEXT NOT NULL,state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL);
        INSERT OR IGNORE INTO meta VALUES(1,0);
        CREATE TABLE IF NOT EXISTS digest(day TEXT PRIMARY KEY,status TEXT NOT NULL);
        """)
    return path


@asynccontextmanager
async def lifespan(app):
    DB.parent.mkdir(parents=True,exist_ok=True)
    with closing(sqlite3.connect(DB)) as db,db:
        accounts.setup(db)
        row = db.execute('SELECT vault FROM users WHERE username=? AND active=1',
                         (os.getenv('LIFEADMIN_USER','').lower(),)).fetchone()
    app.state.mail_path = vault(row[0]) if row else None
    stop = reminders.start(app.state.mail_path) if row else None
    try:
        yield
    finally:
        if stop:
            stop.set()

app=FastAPI(title='LifeAdmin AI',version="7.0",lifespan=lifespan,docs_url=None,redoc_url=None)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=['localhost','127.0.0.1','testserver'])

@app.middleware('http')
async def local(request:Request,call_next):
    if request.headers.get('origin') not in (None,'http://'+request.headers.get('host','')):
        return Response(status_code=403)
    if request.url.path != "/api/scan" and request.method in ('POST','PUT') and request.headers.get('content-type','').split(';')[0]!='application/json':
        return Response(status_code=415)
    result=await call_next(request)
    result.headers['Cache-Control']='no-store'
    result.headers['X-Frame-Options']='DENY'
    return result

@app.exception_handler(RequestValidationError)
async def invalid(request,exc):
    return JSONResponse({'detail':'invalid'},status_code=422)

router, current = accounts.routes(lambda: DB)
app.include_router(router)


def account_path(user=Depends(current)):
    return vault(user['vault'])


@app.get('/login')
def login_page():
    return FileResponse(ROOT/'frontend/login.html')


@app.get('/')
def home(request:Request):
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory=sqlite3.Row
        try:
            user=current(request,db)
        except HTTPException:
            return RedirectResponse('/login')
    html=(ROOT/'frontend/index.html').read_text(encoding='utf8')
    return HTMLResponse(html.replace('__ACCOUNT__',user['username']))


app.mount('/assets',StaticFiles(directory=ROOT/'frontend'),name='assets')

@app.get('/api/health')
def health():
    return {'app':'lifeadmin-v7'}

@contextmanager
def transaction(path,revision=None):
    with closing(sqlite3.connect(path)) as db,db:
        db.row_factory=sqlite3.Row
        db.execute('BEGIN' if revision is None else 'BEGIN IMMEDIATE')
        if revision is not None:
            if not db.execute('UPDATE meta SET revision=revision+1 WHERE id=1 AND revision=?',(revision,)).rowcount:
                raise HTTPException(409,'stale')
        yield db

def snapshot(db):
    return dict(revision=db.execute('SELECT revision FROM meta').fetchone()[0],
                records=[dict(row) for row in db.execute('SELECT * FROM records ORDER BY id')])

def values(item):
    return (item.name,item.vendor,item.kind,item.amount,item.date.isoformat(),item.state)

INSERT='INSERT INTO records(name,vendor,kind,amount,date,state) VALUES(?,?,?,?,?,?)'

@app.get('/api/records')
def all_records(path=Depends(account_path)):
    with transaction(path) as db:
        return snapshot(db)

@app.post('/api/records',status_code=201)
def create(body:Record,revision:int,path=Depends(account_path)):
    with transaction(path,revision) as db:
        if db.execute('SELECT COUNT(*) FROM records').fetchone()[0]>=MAX:
            raise HTTPException(422,'limit')
        db.execute(INSERT,values(body))
        return snapshot(db)

@app.put('/api/records/{rid}')
def update(rid:int,body:Record,revision:int,path=Depends(account_path)):
    with transaction(path,revision) as db:
        if not db.execute('UPDATE records SET name=?,vendor=?,kind=?,amount=?,date=?,state=? WHERE id=?',
                          (*values(body),rid)).rowcount:
            raise HTTPException(404,'missing')
        return snapshot(db)

@app.delete('/api/records/{rid}')
def remove(rid:int,revision:int,path=Depends(account_path)):
    with transaction(path,revision) as db:
        if not db.execute('DELETE FROM records WHERE id=?',(rid,)).rowcount:
            raise HTTPException(404,'missing')
        return snapshot(db)

@app.post('/api/import')
def restore(body:Batch,revision:int,path=Depends(account_path)):
    with transaction(path,revision) as db:
        if body.mode=='replace':
            db.execute('DELETE FROM records')
        existing={tuple(row) for row in db.execute('SELECT name,vendor,kind,amount,date,state FROM records')}
        additions=[]
        for item in body.records:
            row=values(item)
            if body.mode=='merge' and row in existing:
                continue
            additions.append(row)
            existing.add(row)
        if db.execute('SELECT COUNT(*) FROM records').fetchone()[0]+len(additions)>MAX:
            raise HTTPException(422,'limit')
        db.executemany(INSERT,additions)
        return dict(**snapshot(db),added=len(additions))


from .workflow import analyze


class AnalysisInput(StrictModel):
    records: list[Record] = Field(max_length=MAX)


@app.post('/api/analyze',dependencies=[Depends(current)])
def analyze_list(payload: AnalysisInput):
    return analyze([r.model_dump(mode='json') for r in payload.records])


from fastapi import Query
from starlette.concurrency import run_in_threadpool
from .scan import LIMIT, read_page


@app.post('/api/scan',dependencies=[Depends(current)])
async def scan(request: Request, page: int = Query(1, ge=1), force: bool = False):
    if request.headers.get('content-type') != 'application/octet-stream':
        raise HTTPException(415, 'फ़ाइल का प्रकार जाँचें।')
    data = bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk) > LIMIT:
            raise HTTPException(413, 'अधिकतम फ़ाइल आकार 8 MB है।')
        data.extend(chunk)
    return await run_in_threadpool(read_page, bytes(data), page, force)


@app.get('/api/reminders')
def reminder_list(path=Depends(account_path)):
    result=reminders.view(path)
    if path != app.state.mail_path:
        result['mode']='off'
    return result
