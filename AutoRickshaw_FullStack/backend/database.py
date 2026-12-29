from datetime import datetime, timezone
from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import InvalidURI, PyMongoError
from config import Config, diagnose_mongo_uri

_client = None
_db = None
_db_error = None
_db_hint = None
_using_test_db = False

COLLECTIONS = (
    "users",
    "passengers",
    "drivers",
    "vehicles",
    "bookings",
    "payments",
    "complaints",
    "feedback",
    "notifications",
    "fare_settings",
    "audit_logs",
)

DEFAULT_FARE_SETTINGS = {
    "key": "default",
    "base_fare": 30.0,
    "per_km_rate": 15.0,
    "minimum_fare": 30.0,
    "night_multiplier": 1.25,
    "night_start_hour": 22,
    "night_end_hour": 5,
    "fare_anomaly_percent": 25.0,
    "fare_anomaly_flat": 30.0,
    "currency": "INR",
    "currency_symbol": "₹",
    "demo_disclaimer": (
        "Demonstration fare rates only — configurable by Traffic Police/Admin. "
        "Not officially approved government fares."
    ),
    "auto_expiry_warning_days": 30,
}


class DatabaseUnavailableError(RuntimeError):
    """Raised when MongoDB is not connected."""


def _sanitize_error(err: Exception) -> str:
    msg = str(err)
    if "mongodb://" in msg or "mongodb+srv://" in msg:
        return "MongoDB connection failed while parsing or connecting with MONGO_URI."
    return msg


def init_db(uri: str | None = None, db_name: str | None = None, force: bool = False) -> bool:
    """Connect strictly to MongoDB. Never silently falls back to in-memory storage."""
    global _client, _db, _db_error, _db_hint, _using_test_db
    if _using_test_db and not force:
        return True
    if _db is not None and not force:
        return True

    target_uri = (uri if uri is not None else Config.MONGO_URI).strip()
    target_db_name = (db_name if db_name is not None else Config.DB_NAME).strip() or "autorickshaw_hub"

    _db_hint = diagnose_mongo_uri(target_uri)
    if not target_uri:
        _client = None
        _db = None
        _db_error = "MONGO_URI is missing."
        return False

    try:
        client = MongoClient(target_uri, serverSelectionTimeoutMS=5000, connectTimeoutMS=5000)
        client.admin.command("ping")
        _client = client
        _db = client[target_db_name]
        _db_error = None
        _db_hint = None
        _using_test_db = False
        ensure_indexes(_db)
        ensure_default_fare_settings(_db)
        return True
    except InvalidURI as exc:
        _client = None
        _db = None
        _db_error = f"Invalid MongoDB URI: {_sanitize_error(exc)}"
        if not _db_hint:
            _db_hint = (
                "Ensure username and password in backend/.env are URL-encoded "
                "(RFC 3986) without '<' or '>' brackets."
            )
        return False
    except PyMongoError as exc:
        _client = None
        _db = None
        _db_error = f"MongoDB connection failed: {_sanitize_error(exc)}"
        if not _db_hint:
            _db_hint = (
                "Verify MongoDB Atlas network access (IP allowlist), cluster status, "
                "and credentials in backend/.env."
            )
        return False
    except Exception as exc:
        _client = None
        _db = None
        _db_error = f"Unexpected database error: {_sanitize_error(exc)}"
        return False


def set_test_db(db_instance) -> None:
    """Explicit hook used strictly by automated tests (never called in production)."""
    global _db, _db_error, _db_hint, _using_test_db
    _db = db_instance
    _db_error = None
    _db_hint = None
    _using_test_db = True
    ensure_indexes(_db)
    ensure_default_fare_settings(_db)


def clear_db() -> None:
    global _client, _db, _db_error, _db_hint, _using_test_db
    _client = None
    _db = None
    _db_error = None
    _db_hint = None
    _using_test_db = False


def get_db():
    if _db is None:
        raise DatabaseUnavailableError(_db_error or "Database is not connected.")
    return _db


def get_db_status() -> dict:
    if _db is None:
        return {
            "connected": False,
            "mode": "disconnected",
            "database": Config.DB_NAME,
            "error": _db_error or "MongoDB is not connected.",
            "hint": _db_hint,
        }
    if not _using_test_db:
        try:
            _client.admin.command("ping")
        except Exception as exc:
            return {
                "connected": False,
                "mode": "disconnected",
                "database": Config.DB_NAME,
                "error": f"MongoDB ping failed: {_sanitize_error(exc)}",
                "hint": "Check network connectivity and MongoDB Atlas cluster availability.",
            }
    return {
        "connected": True,
        "mode": "test_mongodb" if _using_test_db else "mongodb_atlas",
        "database": _db.name,
        "error": None,
        "hint": None,
    }


def ensure_indexes(db) -> None:
    # 1. users
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.users.create_index([("phone", ASCENDING)])
    db.users.create_index([("role", ASCENDING)])

    # 2. passengers
    db.passengers.create_index([("user_id", ASCENDING)], unique=True)
    db.passengers.create_index([("passenger_id", ASCENDING)], unique=True)

    # 3. drivers
    db.drivers.create_index([("user_id", ASCENDING)], unique=True)
    db.drivers.create_index([("driver_id", ASCENDING)], unique=True)
    db.drivers.create_index([("license_number", ASCENDING)], unique=True)
    db.drivers.create_index([("verification_status", ASCENDING)])
    db.drivers.create_index([("is_online", ASCENDING), ("availability_status", ASCENDING)])

    # 4. vehicles
    db.vehicles.create_index([("vehicle_id", ASCENDING)], unique=True)
    db.vehicles.create_index([("registration_number", ASCENDING)], unique=True)
    db.vehicles.create_index([("driver_id", ASCENDING)])
    db.vehicles.create_index([("verification_status", ASCENDING)])

    # 5. bookings
    db.bookings.create_index([("booking_id", ASCENDING)], unique=True)
    db.bookings.create_index([("passenger_id", ASCENDING), ("created_at", DESCENDING)])
    db.bookings.create_index([("driver_id", ASCENDING), ("created_at", DESCENDING)])
    db.bookings.create_index([("status", ASCENDING), ("created_at", DESCENDING)])

    # 6. payments
    db.payments.create_index([("payment_ref", ASCENDING)], unique=True)
    db.payments.create_index([("booking_id", ASCENDING)])
    db.payments.create_index([("passenger_id", ASCENDING), ("created_at", DESCENDING)])
    db.payments.create_index([("status", ASCENDING)])

    # 7. complaints
    db.complaints.create_index([("complaint_id", ASCENDING)], unique=True)
    db.complaints.create_index([("passenger_id", ASCENDING), ("created_at", DESCENDING)])
    db.complaints.create_index([("booking_id", ASCENDING)])
    db.complaints.create_index([("status", ASCENDING)])
    db.complaints.create_index([("category", ASCENDING)])

    # 8. feedback
    db.feedback.create_index([("feedback_id", ASCENDING)], unique=True)
    db.feedback.create_index([("booking_id", ASCENDING)], unique=True)
    db.feedback.create_index([("driver_id", ASCENDING)])

    # 9. notifications
    db.notifications.create_index([("notification_id", ASCENDING)], unique=True)
    db.notifications.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    db.notifications.create_index([("user_id", ASCENDING), ("is_read", ASCENDING)])

    # 10. fare_settings
    db.fare_settings.create_index([("key", ASCENDING)], unique=True)

    # 11. audit_logs
    db.audit_logs.create_index([("audit_id", ASCENDING)], unique=True)
    db.audit_logs.create_index([("created_at", DESCENDING)])
    db.audit_logs.create_index([("actor_user_id", ASCENDING)])


def ensure_default_fare_settings(db) -> None:
    now = datetime.now(timezone.utc).isoformat()
    existing = db.fare_settings.find_one({"key": "default"})
    if not existing:
        doc = dict(DEFAULT_FARE_SETTINGS)
        doc["created_at"] = now
        doc["updated_at"] = now
        doc["updated_by"] = "system"
        db.fare_settings.insert_one(doc)
