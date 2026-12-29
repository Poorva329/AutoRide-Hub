from flask import Blueprint, request, jsonify, g
from pymongo.errors import DuplicateKeyError
from bson import ObjectId
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import (
    hash_password,
    verify_password,
    create_auth_token,
    login_required,
    sanitize_user,
    serialize_doc,
    validate_email,
    validate_phone,
    validate_password,
    normalize_email,
    normalize_phone,
    save_uploaded_file,
    safe_upload_url,
    ALLOWED_IMAGE_EXT,
    ALLOWED_DOC_EXT,
)
from services.common import log_audit, create_notification, notify_police_users

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _extract_payload():
    if request.content_type and "multipart/form-data" in request.content_type:
        return request.form.to_dict()
    return request.get_json(silent=True) or {}


def _build_profile_bundle(user: dict) -> dict:
    db = get_db()
    uid = str(user["_id"])
    role = user["role"]
    bundle = {"user": sanitize_user(user), "profile": None}
    if role == "passenger":
        prof = db.passengers.find_one({"user_id": uid})
        if prof:
            p = serialize_doc(prof)
            p["photo_url"] = safe_upload_url(p.get("photo_path"))
            bundle["profile"] = p
    elif role == "driver":
        prof = db.drivers.find_one({"user_id": uid})
        if prof:
            d = serialize_doc(prof)
            d["photo_url"] = safe_upload_url(d.get("photo_path"))
            d["license_doc_url"] = safe_upload_url(d.get("license_doc_path"))
            bundle["profile"] = d
    else:
        bundle["profile"] = {
            "badge_id": user.get("badge_id"),
            "department": user.get("department", "Traffic Police"),
            "designation": user.get("designation", "Monitoring Officer"),
        }
    return bundle


@auth_bp.post("/register/passenger")
def register_passenger():
    db = get_db()
    data = _extract_payload()
    name = (data.get("name") or "").strip()
    phone = normalize_phone(data.get("phone"))
    email = normalize_email(data.get("email"))
    password = data.get("password") or ""

    if len(name) < 2:
        return jsonify({"error": "Please enter your full name (at least 2 characters)."}), 400
    if not validate_phone(phone):
        return jsonify({"error": "Please enter a valid mobile number."}), 400
    if not validate_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    pw_err = validate_password(password)
    if pw_err:
        return jsonify({"error": pw_err}), 400

    if db.users.find_one({"email": email}):
        return jsonify({"error": "An account with this email already exists."}), 409

    photo_path = None
    if request.files and request.files.get("photo"):
        photo_path, up_err = save_uploaded_file(request.files["photo"], "avatars", ALLOWED_IMAGE_EXT)
        if up_err:
            return jsonify({"error": up_err}), 400

    now = utc_now_iso()
    user_doc = {
        "email": email,
        "phone": phone,
        "name": name,
        "role": "passenger",
        "password_hash": hash_password(password),
        "is_active": True,
        "token_version": 1,
        "created_at": now,
        "updated_at": now,
    }
    try:
        uid = str(db.users.insert_one(user_doc).inserted_id)
    except DuplicateKeyError:
        return jsonify({"error": "An account with this email already exists."}), 409

    user_doc["_id"] = ObjectId(uid)
    passenger_doc = {
        "passenger_id": generate_id("PSG"),
        "user_id": uid,
        "name": name,
        "phone": phone,
        "email": email,
        "photo_path": photo_path,
        "address": (data.get("address") or "").strip(),
        "created_at": now,
        "updated_at": now,
    }
    db.passengers.insert_one(passenger_doc)

    create_notification(
        uid,
        "welcome",
        "Welcome to AutoRide Hub",
        f"Your passenger account ({passenger_doc['passenger_id']}) is ready. Book safe rides with transparent demo fares.",
        related_id=passenger_doc["passenger_id"],
    )
    log_audit(uid, email, "passenger", "register_passenger", "passenger", passenger_doc["passenger_id"])

    token = create_auth_token(user_doc)
    return jsonify({"token": token, **_build_profile_bundle(user_doc)}), 201


@auth_bp.post("/register/driver")
def register_driver():
    db = get_db()
    data = _extract_payload()
    name = (data.get("name") or "").strip()
    phone = normalize_phone(data.get("phone"))
    email = normalize_email(data.get("email"))
    address = (data.get("address") or "").strip()
    license_number = (data.get("license_number") or "").strip().upper()
    password = data.get("password") or ""

    if len(name) < 2:
        return jsonify({"error": "Please enter driver's full name."}), 400
    if not validate_phone(phone):
        return jsonify({"error": "Please enter a valid mobile number."}), 400
    if not validate_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(address) < 5:
        return jsonify({"error": "Please enter a valid residential address."}), 400
    if len(license_number) < 5:
        return jsonify({"error": "Please enter a valid driving licence number."}), 400
    pw_err = validate_password(password)
    if pw_err:
        return jsonify({"error": pw_err}), 400

    if db.users.find_one({"email": email}):
        return jsonify({"error": "An account with this email already exists."}), 409
    if db.drivers.find_one({"license_number": license_number}):
        return jsonify({"error": "This driving licence number is already registered."}), 409

    photo_path = None
    license_doc_path = None
    if request.files:
        if request.files.get("photo") and request.files["photo"].filename:
            photo_path, up_err = save_uploaded_file(request.files["photo"], "avatars", ALLOWED_IMAGE_EXT)
            if up_err:
                return jsonify({"error": f"Profile photo error: {up_err}"}), 400
        if request.files.get("license_document") and request.files["license_document"].filename:
            license_doc_path, up_err = save_uploaded_file(
                request.files["license_document"], "licenses", ALLOWED_DOC_EXT
            )
            if up_err:
                return jsonify({"error": f"Licence document error: {up_err}"}), 400

    now = utc_now_iso()
    user_doc = {
        "email": email,
        "phone": phone,
        "name": name,
        "role": "driver",
        "password_hash": hash_password(password),
        "is_active": True,
        "token_version": 1,
        "created_at": now,
        "updated_at": now,
    }
    try:
        uid = str(db.users.insert_one(user_doc).inserted_id)
    except DuplicateKeyError:
        return jsonify({"error": "An account with this email already exists."}), 409

    user_doc["_id"] = ObjectId(uid)
    driver_doc = {
        "driver_id": generate_id("DRV"),
        "user_id": uid,
        "name": name,
        "phone": phone,
        "email": email,
        "address": address,
        "license_number": license_number,
        "photo_path": photo_path,
        "license_doc_path": license_doc_path,
        "verification_status": "Pending",
        "verification_note": "Submitted for manual Traffic Police review. No external govt. verification claimed.",
        "verification_history": [
            {"status": "Pending", "note": "Registration submitted", "by": "self", "at": now}
        ],
        "is_online": False,
        "availability_status": "Busy",
        "location_sharing_enabled": False,
        "current_location": None,
        "rating_avg": 0.0,
        "rating_count": 0,
        "created_at": now,
        "updated_at": now,
    }
    try:
        db.drivers.insert_one(driver_doc)
    except DuplicateKeyError:
        db.users.delete_one({"_id": ObjectId(uid)})
        return jsonify({"error": "This driving licence number is already registered."}), 409

    create_notification(
        uid,
        "verification",
        "Registration Submitted",
        f"Driver ID {driver_doc['driver_id']} is pending review by Traffic Police.",
        related_id=driver_doc["driver_id"],
    )
    notify_police_users(
        "driver_verification",
        "New Driver Pending Review",
        f"{name} ({driver_doc['driver_id']}) submitted licence {license_number} for verification.",
        related_id=driver_doc["driver_id"],
        severity="warning",
    )
    log_audit(uid, email, "driver", "register_driver", "driver", driver_doc["driver_id"])

    token = create_auth_token(user_doc)
    return jsonify({"token": token, **_build_profile_bundle(user_doc)}), 201


@auth_bp.post("/login")
def login():
    db = get_db()
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email"))
    password = data.get("password") or ""
    expected_portal = (data.get("portal") or "").strip().lower()

    if not validate_email(email) or not password:
        return jsonify({"error": "Please enter both email address and password."}), 400

    user = db.users.find_one({"email": email})
    if not user or not verify_password(password, user.get("password_hash", "")):
        return jsonify({"error": "Invalid email address or password."}), 401

    if not user.get("is_active", True):
        return jsonify({"error": "This account has been deactivated. Contact Traffic Police/Admin."}), 403

    role = user["role"]
    if expected_portal:
        portal_roles = {
            "passenger": {"passenger"},
            "driver": {"driver"},
            "police": {"police", "admin"},
            "admin": {"admin", "police"},
        }
        allowed = portal_roles.get(expected_portal)
        if allowed and role not in allowed:
            return jsonify({
                "error": f"This account belongs to the {role.title()} Portal, not the {expected_portal.title()} Portal."
            }), 403

    now = utc_now_iso()
    db.users.update_one({"_id": user["_id"]}, {"$set": {"last_login_at": now}})
    log_audit(str(user["_id"]), email, role, "login", "user", str(user["_id"]))

    token = create_auth_token(user)
    return jsonify({"token": token, **_build_profile_bundle(user)})


@auth_bp.post("/logout")
@login_required
def logout():
    db = get_db()
    db.users.update_one(
        {"_id": g.current_user["_id"]},
        {"$inc": {"token_version": 1}, "$set": {"updated_at": utc_now_iso()}},
    )
    log_audit(g.user_id, g.current_user["email"], g.user_role, "logout", "user", g.user_id)
    return jsonify({"message": "Logged out successfully."})


@auth_bp.get("/me")
@login_required
def me():
    return jsonify(_build_profile_bundle(g.current_user))


@auth_bp.post("/change-password")
@login_required
def change_password():
    db = get_db()
    data = request.get_json(silent=True) or {}
    current_pw = data.get("current_password") or ""
    new_pw = data.get("new_password") or ""

    if not verify_password(current_pw, g.current_user.get("password_hash", "")):
        return jsonify({"error": "Current password is incorrect."}), 400
    pw_err = validate_password(new_pw)
    if pw_err:
        return jsonify({"error": pw_err}), 400
    if current_pw == new_pw:
        return jsonify({"error": "New password must be different from your current password."}), 400

    db.users.update_one(
        {"_id": g.current_user["_id"]},
        {
            "$set": {"password_hash": hash_password(new_pw), "updated_at": utc_now_iso()},
            "$inc": {"token_version": 1},
        },
    )
    updated_user = db.users.find_one({"_id": g.current_user["_id"]})
    new_token = create_auth_token(updated_user)
    log_audit(g.user_id, g.current_user["email"], g.user_role, "change_password", "user", g.user_id)
    return jsonify({"message": "Password updated successfully.", "token": new_token})
