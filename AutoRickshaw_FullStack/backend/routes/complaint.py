from flask import Blueprint, request, jsonify, g
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import (
    login_required,
    roles_required,
    serialize_doc,
    save_uploaded_file,
    safe_upload_url,
    ALLOWED_IMAGE_EXT,
)
from services.common import log_audit, create_notification, notify_police_users

complaint_bp = Blueprint("complaint", __name__, url_prefix="/api/complaints")

COMPLAINT_CATEGORIES = (
    "Overcharging",
    "Refusal of service",
    "Driver misconduct",
    "Unsafe driving",
    "Vehicle condition",
    "Unnecessary route changes",
    "Other complaints",
)


def _extract_payload():
    if request.content_type and "multipart/form-data" in request.content_type:
        return request.form.to_dict()
    return request.get_json(silent=True) or {}


def _attach_url(c: dict) -> dict:
    d = serialize_doc(c)
    d["evidence_url"] = safe_upload_url(d.get("evidence_path"))
    return d


@complaint_bp.get("/categories")
def categories():
    return jsonify(list(COMPLAINT_CATEGORIES))


@complaint_bp.get("")
@login_required
def list_complaints():
    db = get_db()
    if g.user_role == "passenger":
        psg = db.passengers.find_one({"user_id": g.user_id})
        if not psg:
            return jsonify([])
        items = list(db.complaints.find({"passenger_id": psg["passenger_id"]}).sort("created_at", -1))
    elif g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv:
            return jsonify([])
        items = list(db.complaints.find({"driver_id": drv["driver_id"]}).sort("created_at", -1))
    else:
        q = (request.args.get("q") or "").strip()
        category = (request.args.get("category") or "").strip()
        status = (request.args.get("status") or "").strip()
        query = {}
        if category:
            query["category"] = category
        if status:
            query["status"] = status
        if q:
            query["$or"] = [
                {"complaint_id": {"$regex": q, "$options": "i"}},
                {"passenger_name": {"$regex": q, "$options": "i"}},
                {"booking_id": {"$regex": q, "$options": "i"}},
                {"description": {"$regex": q, "$options": "i"}},
            ]
        items = list(db.complaints.find(query).sort("created_at", -1))
    return jsonify([_attach_url(c) for c in items])


@complaint_bp.post("")
@roles_required("passenger")
def submit_complaint():
    db = get_db()
    psg = db.passengers.find_one({"user_id": g.user_id})
    if not psg:
        return jsonify({"error": "Passenger profile not found."}), 404

    data = _extract_payload()
    category = (data.get("category") or "").strip()
    description = (data.get("description") or "").strip()
    booking_id = (data.get("booking_id") or "").strip() or None

    if category not in COMPLAINT_CATEGORIES:
        return jsonify({"error": "Please select a valid complaint category."}), 400
    if len(description) < 10:
        return jsonify({"error": "Please describe your complaint in at least 10 characters."}), 400

    booking = None
    if booking_id:
        booking = db.bookings.find_one({"booking_id": booking_id, "passenger_id": psg["passenger_id"]})
        if not booking:
            return jsonify({"error": "Referenced booking ID was not found in your bookings."}), 404

    evidence_path = None
    if request.files and request.files.get("evidence") and request.files["evidence"].filename:
        evidence_path, up_err = save_uploaded_file(request.files["evidence"], "complaints", ALLOWED_IMAGE_EXT)
        if up_err:
            return jsonify({"error": f"Evidence upload error: {up_err}"}), 400

    now = utc_now_iso()
    complaint_id = generate_id("CMP")
    doc = {
        "complaint_id": complaint_id,
        "passenger_id": psg["passenger_id"],
        "passenger_user_id": g.user_id,
        "passenger_name": psg["name"],
        "passenger_phone": psg["phone"],
        "passenger_email": psg["email"],
        "booking_id": booking_id,
        "driver_id": booking.get("driver_id") if booking else None,
        "driver_user_id": booking.get("driver_user_id") if booking else None,
        "driver_name": booking.get("driver_name") if booking else None,
        "vehicle_registration": booking.get("vehicle_registration") if booking else None,
        "category": category,
        "description": description,
        "evidence_path": evidence_path,
        "status": "Open",
        "assigned_to": None,
        "official_response": "",
        "resolution_details": "",
        "status_history": [
            {"status": "Open", "by": psg["email"], "note": "Complaint registered by passenger", "at": now}
        ],
        "created_at": now,
        "updated_at": now,
    }
    db.complaints.insert_one(doc)

    create_notification(
        g.user_id,
        "complaint_created",
        f"Complaint Registered ({complaint_id})",
        f"Your '{category}' grievance has been submitted to Traffic Police for review.",
        related_id=complaint_id,
    )
    notify_police_users(
        "new_complaint",
        f"New Complaint ({complaint_id})",
        f"{category} reported by {psg['name']}" + (f" (Booking {booking_id})" if booking_id else ""),
        related_id=complaint_id,
        severity="warning",
    )
    if booking and booking.get("driver_user_id"):
        create_notification(
            booking["driver_user_id"],
            "complaint_notice",
            f"Grievance Notice ({complaint_id})",
            f"A passenger submitted a '{category}' complaint linked to ride {booking_id}. Under authorised review.",
            related_id=complaint_id,
            severity="warning",
        )
    log_audit(g.user_id, g.current_user["email"], "passenger", "submit_complaint", "complaint", complaint_id, {"category": category})
    return jsonify(_attach_url(doc)), 201


@complaint_bp.put("/<complaint_id>")
@roles_required("police", "admin")
def update_complaint(complaint_id):
    db = get_db()
    c = db.complaints.find_one({"complaint_id": complaint_id})
    if not c:
        return jsonify({"error": "Complaint not found."}), 404

    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or c["status"]).strip()
    if new_status not in ("Open", "Under Review", "Resolved", "Rejected"):
        return jsonify({"error": "Invalid complaint status."}), 400

    official_response = data.get("official_response")
    resolution_details = data.get("resolution_details")
    assigned_to = data.get("assigned_to")
    now = utc_now_iso()

    updates = {"status": new_status, "updated_at": now}
    if official_response is not None:
        updates["official_response"] = str(official_response).strip()
    if resolution_details is not None:
        updates["resolution_details"] = str(resolution_details).strip()
    if assigned_to is not None:
        updates["assigned_to"] = str(assigned_to).strip() or g.current_user["email"]
    elif not c.get("assigned_to") and new_status != "Open":
        updates["assigned_to"] = g.current_user["email"]

    if new_status in ("Resolved", "Rejected"):
        updates["resolved_at"] = now

    note = (official_response or resolution_details or f"Status updated to {new_status}").strip()
    db.complaints.update_one(
        {"_id": c["_id"]},
        {
            "$set": updates,
            "$push": {
                "status_history": {
                    "status": new_status,
                    "by": g.current_user["email"],
                    "note": note,
                    "at": now,
                }
            },
        },
    )
    create_notification(
        c["passenger_user_id"],
        "complaint_updated",
        f"Complaint {new_status} ({complaint_id})",
        f"Traffic Police updated your complaint status to {new_status}." + (f" Response: {note}" if note else ""),
        related_id=complaint_id,
        severity="success" if new_status == "Resolved" else "info",
    )
    log_audit(g.user_id, g.current_user["email"], g.user_role, "update_complaint", "complaint", complaint_id, {"status": new_status})
    return jsonify(_attach_url(db.complaints.find_one({"_id": c["_id"]})))
