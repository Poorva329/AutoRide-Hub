from flask import Blueprint, request, jsonify, g
from database import get_db
from utils.ids import utc_now_iso
from utils.security import (
    roles_required,
    serialize_doc,
    validate_phone,
    normalize_phone,
    save_uploaded_file,
    safe_upload_url,
    ALLOWED_IMAGE_EXT,
)
from services.common import log_audit, get_fare_settings

passenger_bp = Blueprint("passenger", __name__, url_prefix="/api/passenger")


def _get_passenger(uid: str):
    return get_db().passengers.find_one({"user_id": uid})


@passenger_bp.get("/profile")
@roles_required("passenger")
def get_profile():
    prof = _get_passenger(g.user_id)
    if not prof:
        return jsonify({"error": "Passenger profile not found."}), 404
    data = serialize_doc(prof)
    data["photo_url"] = safe_upload_url(data.get("photo_path"))
    return jsonify(data)


@passenger_bp.put("/profile")
@roles_required("passenger")
def update_profile():
    db = get_db()
    prof = _get_passenger(g.user_id)
    if not prof:
        return jsonify({"error": "Passenger profile not found."}), 404
    data = request.get_json(silent=True) or {}
    updates = {}
    if "name" in data:
        name = str(data["name"]).strip()
        if len(name) < 2:
            return jsonify({"error": "Name must be at least 2 characters."}), 400
        updates["name"] = name
    if "phone" in data:
        phone = normalize_phone(data["phone"])
        if not validate_phone(phone):
            return jsonify({"error": "Please enter a valid mobile number."}), 400
        updates["phone"] = phone
    if "address" in data:
        updates["address"] = str(data["address"]).strip()

    if not updates:
        return jsonify({"error": "No valid fields to update."}), 400

    updates["updated_at"] = utc_now_iso()
    db.passengers.update_one({"_id": prof["_id"]}, {"$set": updates})
    user_updates = {k: updates[k] for k in ("name", "phone") if k in updates}
    if user_updates:
        user_updates["updated_at"] = updates["updated_at"]
        db.users.update_one({"_id": g.current_user["_id"]}, {"$set": user_updates})

    log_audit(g.user_id, g.current_user["email"], "passenger", "update_profile", "passenger", prof["passenger_id"])
    updated = serialize_doc(db.passengers.find_one({"_id": prof["_id"]}))
    updated["photo_url"] = safe_upload_url(updated.get("photo_path"))
    return jsonify(updated)


@passenger_bp.post("/photo")
@roles_required("passenger")
def upload_photo():
    db = get_db()
    prof = _get_passenger(g.user_id)
    if not prof:
        return jsonify({"error": "Passenger profile not found."}), 404
    if not request.files or not request.files.get("photo"):
        return jsonify({"error": "Please select an image file."}), 400
    path, err = save_uploaded_file(request.files["photo"], "avatars", ALLOWED_IMAGE_EXT)
    if err:
        return jsonify({"error": err}), 400
    db.passengers.update_one(
        {"_id": prof["_id"]},
        {"$set": {"photo_path": path, "updated_at": utc_now_iso()}},
    )
    return jsonify({"photo_path": path, "photo_url": safe_upload_url(path)})


@passenger_bp.get("/dashboard")
@roles_required("passenger")
def dashboard():
    db = get_db()
    prof = _get_passenger(g.user_id)
    if not prof:
        return jsonify({"error": "Passenger profile not found."}), 404
    pid = prof["passenger_id"]
    bookings = list(db.bookings.find({"passenger_id": pid}).sort("created_at", -1))
    complaints = list(db.complaints.find({"passenger_id": pid}).sort("created_at", -1))
    payments = list(db.payments.find({"passenger_id": pid}).sort("created_at", -1))
    feedback_list = list(db.feedback.find({"passenger_id": pid}).sort("created_at", -1))
    unread_notifs = db.notifications.count_documents({"user_id": g.user_id, "is_read": False})
    available_drivers = db.drivers.count_documents({
        "is_online": True,
        "availability_status": "Available",
        "verification_status": "Approved",
    })
    active_booking = next(
        (b for b in bookings if b.get("status") in ("Requested", "Accepted", "Driver Arriving", "Ride Started")),
        None,
    )
    fare_settings = serialize_doc(get_fare_settings())
    return jsonify({
        "profile": {**serialize_doc(prof), "photo_url": safe_upload_url(prof.get("photo_path"))},
        "stats": {
            "total_bookings": len(bookings),
            "completed_rides": sum(1 for b in bookings if b.get("status") == "Completed"),
            "cancelled_rides": sum(1 for b in bookings if b.get("status") == "Cancelled"),
            "active_rides": sum(
                1 for b in bookings if b.get("status") in ("Requested", "Accepted", "Driver Arriving", "Ride Started")
            ),
            "open_complaints": sum(1 for c in complaints if c.get("status") in ("Open", "Under Review")),
            "total_paid": round(sum(float(p.get("amount", 0)) for p in payments if p.get("status") == "Success"), 2),
            "ratings_given": len(feedback_list),
            "unread_notifications": unread_notifs,
            "available_drivers_now": available_drivers,
        },
        "active_booking": serialize_doc(active_booking),
        "recent_bookings": serialize_doc(bookings[:5]),
        "fare_settings": fare_settings,
    })
