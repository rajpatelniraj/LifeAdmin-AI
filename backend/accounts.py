"""Local LifeAdmin accounts."""
import hashlib
import hmac
import secrets
import sqlite3
import time
from contextlib import closing
from datetime import date, datetime, timedelta, timezone


from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr

COOKIE = 'lifeadmin_session'
TTL = 8 * 3600
IST = timezone(timedelta(hours=5, minutes=30))


def setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY, vault TEXT UNIQUE DEFAULT (lower(hex(randomblob(16)))), username TEXT UNIQUE, salt BLOB, digest BLOB,
      admin INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions(
      token TEXT PRIMARY KEY, owner INTEGER REFERENCES users(id), expires INTEGER);
    CREATE TABLE IF NOT EXISTS failures(name TEXT, stamp INTEGER);
    """)


class Input(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Login(Input):
    username: str = Field(pattern=r'^[a-zA-Z][a-zA-Z0-9_]{2,31}$')
    password: SecretStr = Field(min_length=12, max_length=128)


def derive(password, salt):
    return hashlib.scrypt(password.get_secret_value().encode(), salt=salt,
                          n=2**15, r=8, p=3, maxmem=64*1024**2)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def routes(path):
    api = APIRouter(prefix='/api/account', tags=['Account'])

    def connection():
        with closing(sqlite3.connect(path())) as db:
            db.row_factory = sqlite3.Row
            yield db

    def current(request: Request, db=Depends(connection)):
        row = db.execute("""SELECT id,username,admin,vault FROM users JOIN sessions ON users.id=sessions.owner
              WHERE active=1 AND token=? AND expires>?""",
              (digest(request.cookies.get(COOKIE,'')),time.time())).fetchone()
        if not row:
            raise HTTPException(401,'Please sign in')
        if request.headers.get('x-lifeadmin-user',row['username']) != row['username']:
            raise HTTPException(401,'Account changed')
        return row

    def issue(db, user_id, request, response):
        token = secrets.token_urlsafe(32)
        db.execute('DELETE FROM sessions WHERE token=? OR expires<=?',
                   (digest(request.cookies.get(COOKIE,'')),time.time()))
        db.execute('INSERT INTO sessions VALUES(?,?,?)',(digest(token),user_id,int(time.time())+TTL))
        response.set_cookie(COOKIE, token, httponly=True, samesite='strict',max_age=TTL,
                            secure=request.url.scheme=='https')
        return {'ok':True}

    @api.post('/register',status_code=201)
    def register(body: Login, request: Request, response: Response, db=Depends(connection)):
        salt = secrets.token_bytes(16)
        key = derive(body.password,salt)
        try:
            with db:
                user_id=db.execute('INSERT INTO users(username,salt,digest) VALUES(?,?,?)',
                                  (body.username.lower(),salt,key)).lastrowid
                return issue(db,user_id,request,response)
        except sqlite3.IntegrityError:
            raise HTTPException(409,'Username taken')

    @api.post('/login')
    def login(body: Login, request: Request, response: Response, db=Depends(connection)):
        name=body.username.lower()
        with db:
            db.execute('DELETE FROM failures WHERE stamp<?',(time.time()-300,))
            if db.execute('SELECT COUNT(*) FROM failures WHERE name=?',(name,)).fetchone()[0]>=6:
                raise HTTPException(429,'Try again in five minutes')
            row=db.execute('SELECT * FROM users WHERE username=?',(name,)).fetchone()
            key=derive(body.password,row['salt'] if row else bytes(16))
            if row and hmac.compare_digest(row['digest'],key) and row['active']:
                db.execute('DELETE FROM failures WHERE name=?',(name,))
                return issue(db,row['id'],request,response)
            db.execute('INSERT INTO failures VALUES(?,?)',(name,int(time.time())))
        raise HTTPException(401,'Sign in failed')

    @api.post('/logout')
    def logout(request:Request,response:Response,db=Depends(connection)):
        with db:
            db.execute('DELETE FROM sessions WHERE token=?',(digest(request.cookies.get(COOKIE,'')),))
        response.delete_cookie(COOKIE)
        return {'ok':True}

    @api.get('/me')
    def me(user=Depends(current)):
        return dict(username=user['username'],admin=bool(user['admin']))

    return api,current
