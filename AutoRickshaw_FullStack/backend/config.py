import os
import secrets
from urllib.parse import urlsplit
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))


def diagnose_mongo_uri(uri: str | None) -> str | None:
    """Return a credential-safe diagnostic hint if the MongoDB URI looks malformed."""
    if not uri or not uri.strip():
        return "MONGO_URI is not set in backend/.env. Add your MongoDB Atlas connection string."
    cleaned = uri.strip()
    if not (cleaned.startswith("mongodb://") or cleaned.startswith("mongodb+srv://")):
        return "MONGO_URI must start with 'mongodb://' or 'mongodb+srv://'."
    try:
        rest = cleaned.split("://", 1)[1]
        if "@" not in rest:
            return None
        userinfo, _ = rest.rsplit("@", 1)
        if "<" in userinfo or ">" in userinfo:
            return (
                "MONGO_URI contains angle brackets ('<' or '>') in credentials. "
                "Remove placeholder brackets around your password in backend/.env."
            )
        if "USERNAME" in userinfo or "PASSWORD" in userinfo:
            return "MONGO_URI still contains placeholder text (USERNAME/PASSWORD). Replace it with your Atlas credentials."
        if "@" in userinfo:
            return (
                "MONGO_URI password contains an unescaped '@' character. "
                "URL-encode special characters (e.g. replace '@' with '%40') in backend/.env."
            )
        if userinfo.count(":") > 1:
            return (
                "MONGO_URI credentials contain an extra unescaped ':' character. "
                "URL-encode special characters (e.g. replace ':' with '%3A') in backend/.env."
            )
        parsed = urlsplit(cleaned)
        if not parsed.hostname:
            return "MONGO_URI is missing a valid cluster hostname."
    except Exception:
        return "MONGO_URI format could not be parsed. Verify it in backend/.env."
    return None


class Config:
    MONGO_URI = (os.getenv("MONGO_URI") or os.getenv("MONGODB_URI") or "").strip()
    DB_NAME = os.getenv("DB_NAME", "autorickshaw_hub").strip() or "autorickshaw_hub"

    _env_secret = os.getenv("SECRET_KEY", "").strip()
    SECRET_KEY = _env_secret if _env_secret else secrets.token_hex(32)
    SECRET_KEY_IS_EPHEMERAL = not bool(_env_secret)

    TOKEN_EXPIRY_SECONDS = int(os.getenv("TOKEN_EXPIRY_HOURS", "24")) * 3600
    CORS_ORIGINS = [
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
        ).split(",")
        if o.strip()
    ]
    UPLOAD_FOLDER = os.getenv("UPLOAD_FOLDER", os.path.join(BASE_DIR, "uploads"))
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "5"))
    MAX_CONTENT_LENGTH = MAX_UPLOAD_MB * 1024 * 1024
    PORT = int(os.getenv("PORT", "5000"))
    DEBUG = os.getenv("FLASK_DEBUG", "false").lower() in ("1", "true", "yes")
    OSRM_BASE_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org").rstrip("/")
    ENABLE_EXTERNAL_ROUTING = os.getenv("ENABLE_EXTERNAL_ROUTING", "true").lower() in ("1", "true", "yes")
