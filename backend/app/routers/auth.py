from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import ratelimit
from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import RegisterIn, TokenOut, UserOut
from ..security import DUMMY_HASH, create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(email=email, password_hash=hash_password(body.password), full_name=body.full_name)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=TokenOut)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Form login (username = email) so Swagger's Authorize button works too."""
    key = form.username.strip().lower()[:255]
    wait = ratelimit.seconds_locked(key)
    if wait:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS,
                            f"Too many failed attempts. Try again in {max(1, wait // 60)} minute(s).",
                            headers={"Retry-After": str(wait)})
    bad = HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password",
                        headers={"WWW-Authenticate": "Bearer"})
    if "\x00" in form.username or "\x00" in form.password:
        ratelimit.record_failure(key)
        raise bad
    user = db.scalar(select(User).where(User.email == key))
    # Always do the slow password check, even for unknown emails, so response time
    # does not reveal which emails have accounts.
    ok = verify_password(form.password, user.password_hash if user else DUMMY_HASH)
    if not user or not ok:
        ratelimit.record_failure(key)
        raise bad
    ratelimit.record_success(key)
    return TokenOut(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
