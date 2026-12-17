from datetime import datetime, timedelta, timezone
from jose import jwt, JWTError
from passlib.context import CryptContext
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from bson import ObjectId
from .config import settings
from .db import db

pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth = OAuth2PasswordBearer(tokenUrl="/api/auth/login")
def hash_password(p): return pwd.hash(p)
def verify_password(p,h): return pwd.verify(p,h)
def create_token(user_id):
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_minutes)
    return jwt.encode({"sub": user_id, "exp": exp}, settings.jwt_secret, algorithm=settings.jwt_algorithm)
async def current_user(token: str = Depends(oauth)):
    try: uid = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])["sub"]
    except (JWTError, KeyError): raise HTTPException(401, "Invalid or expired token")
    user = await db.users.find_one({"_id": ObjectId(uid)})
    if not user: raise HTTPException(401, "User no longer exists")
    return user

def oid(value):
    try: return ObjectId(value)
    except Exception: raise HTTPException(400, "Invalid identifier")
