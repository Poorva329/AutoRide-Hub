from flask import Blueprint, request, jsonify, g
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import login_required, roles_required, serialize_doc
from services.common import log_audit, create_notification

feedback_bp = Blueprint("feedback", __name__, url_prefix="/api/feedback")


@feedback_bp.get("")
@login_required
def list_feedback():
    db = get_db()
    if g.user_role == "passenger":
        psg = db.passengers.find_one({"user_id": g.user_id})
        if not psg:
            return jsonify([])
        items = list(db.feedback.find({"passenger_id": psg["passenger_id"]}).sort("created_at", -1))
    elif g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv:
            return jsonify([])
        items = list(db.feedback.find({"driver_id": drv["driver_id"]}).sort("created_at", -1))
    else:
        items = list(db.feedback.find().sort("created_at", -1))
    return jsonify(serialize_doc(items))


@feedback_bp.post("")
@roles_required("passenger")
def submit_feedback():
    db = get_db()
    psg = db.passengers.find_one({"user_id": g.user_id})
    if not psg:
        return jsonify({"error": "Passenger profile not found."}), 404

    data = request.get_json(silent=True) or {}
    booking_id = (data.get("booking_id") or "").strip()
    comment = (data.get("comment") or "").strip()
    try:
        rating = int(data.get("rating", 0))
    except (ValueError, TypeError):
        rating = 0

    if not booking_id:
        return jsonify({"error": "Please select a completed booking to rate."}), 400
    if rating < 1 or rating > 5:
        return jsonify({"error": "Rating must be between 1 and 5 stars."}), 400

    booking = db.bookings.find_one({"booking_id": booking_id, "passenger_id": psg["passenger_id"]})
    if not booking:
        return jsonify({"error": "Booking not found in your account."}), 404
    if booking.get("status") != "Completed":
        return jsonify({"error": "Feedback can only be submitted for completed rides."}), 400
    if db.feedback.find_one({"booking_id": booking_id}):
        return jsonify({"error": "Feedback has already been submitted for this booking."}), 409

    now = utc_now_iso()
    doc = {
        "feedback_id": generate_id("FDB"),
        "booking_id": booking_id,
        "passenger_id": psg["passenger_id"],
        "passenger_name": psg["name"],
        "driver_id": booking.get("driver_id"),
        "driver_name": booking.get("driver_name"),
        "rating": rating,
        "comment": comment,
        "created_at": now,
    }
    db.feedback.insert_one(doc)
    db.bookings.update_one({"_id": booking["_id"]}, {"$set": {"feedback_submitted": True, "passenger_rating": rating, "updated_at": now}})

    if booking.get("driver_id"):
        all_fb = list(db.feedback.find({"driver_id": booking["driver_id"]}, {"rating": 1}))
        avg = round(sum(x["rating"] for x in all_fb) / len(all_fb), 2) if all_fb else 0.0
        db.drivers.update_one(
            {"driver_id": booking["driver_id"]},
            {"$set": {"rating_avg": avg, "rating_count": len(all_fb), "updated_at": now}},
        )
        if booking.get("driver_user_id"):
            create_notification(
                booking["driver_user_id"],
                "new_feedback",
                f"New {rating}★ Rating ({booking_id})",
                comment or f"A passenger rated ride {booking_id} {rating}/5.",
                related_id=doc["feedback_id"],
                severity="success" if rating >= 4 else "info",
            )

    log_audit(g.user_id, g.current_user["email"], "passenger", "submit_feedback", "feedback", doc["feedback_id"], {"rating": rating, "booking_id": booking_id})
    return jsonify(serialize_doc(doc)), 201
