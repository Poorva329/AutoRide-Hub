import secrets
from datetime import datetime, timezone


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def generate_id(prefix: str) -> str:
    year = datetime.now(timezone.utc).year
    token = secrets.token_hex(3).upper()
    return f"{prefix}-{year}-{token}"
