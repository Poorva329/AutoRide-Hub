import os
import re
import uuid
from functools import wraps
from flask import request, jsonify, g, current_app
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from bson import ObjectId
from PIL import Image
from database import get_db

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^\+?[0-9][0-9\s\-]{7,14}$")
ALLOWED_IMAGE_EXT = {"png", "jpg", "jpeg", "webp"}
ALLOWED_DOC_EXT = {"png", "jpg", "jpeg", "webp", "pdf"}


def hash_password(password: str) -> str:
    return generate_password_hash(password, method="pbkdf2:sha256", salt_length=16)


def verify_password(password: str, password_hash: str) -> bool:
    if not password or not password_hash:
        return False
    return check_password_hash(password_hash, password)


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="autoride-auth-v1")


def create_auth_token(user: dict) -> str:
    payload = {
        "uid": str(user["_id"]),
        "role": user["role"],
        "tv": int(user.get("token_version", 1)),
    }
    return _serializer().dumps(payload)


def decode_auth_token(token: str) -> dict | None:
    try:
        return _serializer().loads(token, max_age=current_app.config["TOKEN_EXPIRY_SECONDS"])
    except (BadSignature, SignatureExpired):
        return None


def get_token_from_request() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    query_token = request.args.get("token", "").strip()
    if query_token:
        return query_token
    return None


def sanitize_user(user: dict | None) -> dict | None:
    if not user:
        return None
    out = serialize_doc(user)
    out.pop("password_hash", None)
    out.pop("token_version", None)
    return out


def serialize_doc(doc):
    if doc is None:
        return None
    if isinstance(doc, list):
        return [serialize_doc(x) for x in doc]
    if isinstance(doc, ObjectId):
        return str(doc)
    if isinstance(doc, dict):
        result = {}
        for k, v in doc.items():
            if k == "_id":
                result["id"] = str(v)
            elif k == "password_hash":
                continue
            elif isinstance(v, ObjectId):
                result[k] = str(v)
            elif isinstance(v, list):
                result[k] = [serialize_doc(i) for i in v]
            elif isinstance(v, dict):
                result[k] = serialize_doc(v)
            else:
                result[k] = v
        return result
    return doc


def validate_email(email: str) -> bool:
    return bool(email and EMAIL_RE.match(email.strip()))


def validate_phone(phone: str) -> bool:
    return bool(phone and PHONE_RE.match(phone.strip()))


def validate_password(password: str) -> str | None:
    if not password or len(password) < 6:
        return "Password must be at least 6 characters long."
    if len(password) > 128:
        return "Password is too long."
    return None


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def normalize_phone(phone: str) -> str:
    return re.sub(r"[\s\-]", "", (phone or "").strip())


def parse_float(value, default=None):
    if value is None or value == "":
        return default
    try:
        return float(value)
    except (ValueError, TypeError):
        return None


def load_current_user():
    token = get_token_from_request()
    if not token:
        return None, "Authentication token is required."
    payload = decode_auth_token(token)
    if not payload:
        return None, "Session expired or invalid token. Please log in again."
    db = get_db()
    try:
        oid = ObjectId(payload["uid"])
    except Exception:
        return None, "Invalid authentication token."
    user = db.users.find_one({"_id": oid})
    if not user:
        return None, "Account not found."
    if not user.get("is_active", True):
        return None, "Account has been deactivated. Contact Traffic Police/Admin."
    if int(user.get("token_version", 1)) != int(payload.get("tv", 0)):
        return None, "Session has been invalidated. Please log in again."
    return user, None


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user, err = load_current_user()
        if err:
            return jsonify({"error": err}), 401
        g.current_user = user
        g.user_id = str(user["_id"])
        g.user_role = user["role"]
        return fn(*args, **kwargs)

    return wrapper


def roles_required(*allowed_roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user, err = load_current_user()
            if err:
                return jsonify({"error": err}), 401
            if user["role"] not in allowed_roles:
                return jsonify({
                    "error": f"Access denied. This resource requires one of: {', '.join(allowed_roles)}."
                }), 403
            g.current_user = user
            g.user_id = str(user["_id"])
            g.user_role = user["role"]
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def save_uploaded_file(file_storage, subfolder: str, allowed_extensions=None) -> tuple[str | None, str | None]:
    """Validate and safely store an uploaded file under uploads/<subfolder>/<uuid>.<ext>."""
    if not file_storage or not file_storage.filename:
        return None, None
    allowed = allowed_extensions or ALLOWED_DOC_EXT
    raw_name = secure_filename(file_storage.filename)
    if "." not in raw_name:
        return None, "Uploaded file must have a valid extension."
    ext = raw_name.rsplit(".", 1)[1].lower()
    if ext not in allowed:
        return None, f"Invalid file type '.{ext}'. Allowed: {', '.join(sorted(allowed))}."

    # Validate file contents (basic magic/image check)
    file_storage.stream.seek(0)
    header = file_storage.stream.read(16)
    file_storage.stream.seek(0)
    if not header:
        return None, "Uploaded file is empty."
    if ext == "pdf":
        if not header.startswith(b"%PDF"):
            return None, "Uploaded PDF file is invalid or corrupted."
    else:
        try:
            with Image.open(file_storage.stream) as img:
                img.verify()
            file_storage.stream.seek(0)
        except Exception:
            return None, "Uploaded image file is invalid or corrupted."

    safe_sub = re.sub(r"[^a-zA-Z0-9_\-]", "", subfolder) or "misc"
    folder = os.path.join(current_app.config["UPLOAD_FOLDER"], safe_sub)
    os.makedirs(folder, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}.{ext}"
    full_path = os.path.join(folder, stored_name)
    file_storage.save(full_path)
    return f"{safe_sub}/{stored_name}", None


def safe_upload_url(rel_path: str | None) -> str | None:
    if not rel_path:
        return None
    return f"/api/uploads/{rel_path}"
