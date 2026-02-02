# db.py
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine

load_dotenv()

DB_NAME = os.getenv("DB_NAME", "postgres")
DB_USER = os.getenv("DB_USER")
DB_HOST = os.getenv("DB_HOST")
DB_PORT = os.getenv("DB_PORT", "5432")
DB_PASSWORD = os.getenv("DB_PASSWORD")

# Azure PostgreSQL은 보통 SSL 요구 -> 기본값 require 권장
DB_SSLMODE = os.getenv("DB_SSLMODE", "require")  # 필요 없으면 .env에서 disable로 변경 가능

missing = [k for k, v in {
    "DB_USER": DB_USER,
    "DB_HOST": DB_HOST,
    "DB_PASSWORD": DB_PASSWORD,
}.items() if not v]

if missing:
    raise RuntimeError(f"Missing env vars: {', '.join(missing)}")

# 비밀번호에 특수문자(@, :, / 등)가 있을 수 있으니 안전하게 URL 인코딩
from urllib.parse import quote_plus
pw = quote_plus(DB_PASSWORD)

DB_URL = (
    f"postgresql+psycopg2://{DB_USER}:{pw}"
    f"@{DB_HOST}:{DB_PORT}/{DB_NAME}"
)

# sslmode 파라미터 붙이기 (require/disable/verify-full 등)
if DB_SSLMODE:
    DB_URL += f"?sslmode={DB_SSLMODE}"

engine = create_engine(
    DB_URL,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
)

def get_db_url(mask_password: bool = True) -> str:
    """디버깅용: 현재 DB_URL 확인(비번 마스킹)."""
    if not mask_password:
        return DB_URL
    return DB_URL.replace(pw, "****")
