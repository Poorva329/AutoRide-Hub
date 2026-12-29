from datetime import datetime, timezone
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
    ALLOWED_DOC_EXT,
)
from services.common import log_audit, enrich_vehicle, sync_driver_expiry_reminders

driver_bp = Blueprint("driver", __name__, url_prefix="/api/driver")


def _get_driver(uid: str):
    return get_db().drivers.find_one({"user_id": uid})


def _sanitize_driver_self(d: dict) -> dict:
    out = serialize_doc(d)
    out["photo_url"] = safe_upload_url(out.get("photo_path"))
    out["license_doc_url"] = safe_upload_url(out.get("license_doc_path"))
    return out


def _mask_passenger_for_pending(booking: dict) -> dict:
    b = serialize_doc(booking)
    if b.get("status") == "Requested":
        b["passenger_phone"] = "Hidden until accepted"
    return b


@driver_bp.get("/profile")
@roles_required("driver")
def get_profile():
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    return jsonify(_sanitize_driver_self(drv))


@driver_bp.put("/profile")
@roles_required("driver")
def update_profile():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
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
        addr = str(data["address"]).strip()
        if len(addr) < 5:
            return jsonify({"error": "Address must be at least 5 characters."}), 400
        updates["address"] = addr

    if not updates:
        return jsonify({"error": "No valid editable fields provided."}), 400

    updates["updated_at"] = utc_now_iso()
    db.drivers.update_one({"_id": drv["_id"]}, {"$set": updates})
    user_updates = {k: updates[k] for k in ("name", "phone") if k in updates}
    if user_updates:
        user_updates["updated_at"] = updates["updated_at"]
        db.users.update_one({"_id": g.current_user["_id"]}, {"$set": user_updates})

    log_audit(g.user_id, g.current_user["email"], "driver", "update_profile", "driver", drv["driver_id"])
    return jsonify(_sanitize_driver_self(db.drivers.find_one({"_id": drv["_id"]})))


@driver_bp.post("/documents")
@roles_required("driver")
def upload_documents():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    if not request.files:
        return jsonify({"error": "Please attach a profile photo or licence document."}), 400
    updates = {}
    if request.files.get("photo") and request.files["photo"].filename:
        p, err = save_uploaded_file(request.files["photo"], "avatars", ALLOWED_IMAGE_EXT)
        if err:
            return jsonify({"error": f"Photo error: {err}"}), 400
        updates["photo_path"] = p
    if request.files.get("license_document") and request.files["license_document"].filename:
        lp, err = save_uploaded_file(request.files["license_document"], "licenses", ALLOWED_DOC_EXT)
        if err:
            return jsonify({"error": f"Licence document error: {err}"}), 400
        updates["license_doc_path"] = lp
    if not updates:
        return jsonify({"error": "No files provided."}), 400
    updates["updated_at"] = utc_now_iso()
    db.drivers.update_one({"_id": drv["_id"]}, {"$set": updates})
    log_audit(g.user_id, g.current_user["email"], "driver", "upload_documents", "driver", drv["driver_id"])
    return jsonify(_sanitize_driver_self(db.drivers.find_one({"_id": drv["_id"]})))


@driver_bp.put("/availability")
@roles_required("driver")
def update_availability():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    data = request.get_json(silent=True) or {}
    updates = {}

    if "is_online" in data:
        is_online = bool(data["is_online"])
        updates["is_online"] = is_online
        if not is_online:
            updates["availability_status"] = "Busy"
            updates["location_sharing_enabled"] = False
        elif "availability_status" not in data:
            updates["availability_status"] = "Available"

    if "availability_status" in data:
        status = str(data["availability_status"]).strip()
        if status not in ("Available", "Busy"):
            return jsonify({"error": "availability_status must be 'Available' or 'Busy'."}), 400
        updates["availability_status"] = status

    if "location_sharing_enabled" in data:
        sharing = bool(data["location_sharing_enabled"])
        updates["location_sharing_enabled"] = sharing
        if not sharing:
            updates["current_location"] = None

    if data.get("lat") is not None and data.get("lng") is not None:
        effective_sharing = updates.get("location_sharing_enabled", drv.get("location_sharing_enabled", False))
        if effective_sharing:
            try:
                lat, lng = float(data["lat"]), float(data["lng"])
                if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                    raise ValueError()
                updates["current_location"] = {
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "updated_at": utc_now_iso(),
                }
            except (ValueError, TypeError):
                return jsonify({"error": "Invalid latitude/longitude coordinates."}), 400

    if not updates:
        return jsonify({"error": "No availability settings provided."}), 400

    updates["updated_at"] = utc_now_iso()
    db.drivers.update_one({"_id": drv["_id"]}, {"$set": updates})
    return jsonify(_sanitize_driver_self(db.drivers.find_one({"_id": drv["_id"]})))


@driver_bp.get("/dashboard")
@roles_required("driver")
def dashboard():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    sync_driver_expiry_reminders(drv)
    did = drv["driver_id"]
    my_bookings = list(db.bookings.find({"driver_id": did}).sort("created_at", -1))
    vehicles = [enrich_vehicle(v) for v in db.vehicles.find({"driver_id": did}).sort("created_at", -1)]
    for v in vehicles:
        v["document_urls"] = {
            k: safe_upload_url(path) for k, path in (v.get("documents") or {}).items()
        }
    pending_requests = list(
        db.bookings.find({
            "status": "Requested",
            "driver_id": None,
            "rejected_by": {"$nin": [did]},
        }).sort("created_at", -1).limit(20)
    )
    active_ride = next(
        (b for b in my_bookings if b.get("status") in ("Accepted", "Driver Arriving", "Ride Started")),
        None,
    )
    completed = [b for b in my_bookings if b.get("status") == "Completed"]
    estimated_total = round(
        sum(float(b.get("final_fare") if b.get("final_fare") is not None else b.get("estimated_fare", 0)) for b in completed),
        2,
    )
    completed_ids = [b["booking_id"] for b in completed]
    collected_payments = list(
        db.payments.find({"booking_id": {"$in": completed_ids}, "status": "Success"})
    ) if completed_ids else []
    collected_total = round(sum(float(p.get("amount", 0)) for p in collected_payments), 2)
    unread_notifs = db.notifications.count_documents({"user_id": g.user_id, "is_read": False})
    expiry_alerts = sum(1 for v in vehicles if v.get("has_expiry_warning"))

    return jsonify({
        "profile": _sanitize_driver_self(drv),
        "vehicles": vehicles,
        "active_ride": serialize_doc(active_ride),
        "pending_requests": [_mask_passenger_for_pending(b) for b in pending_requests],
        "stats": {
            "total_rides": len(my_bookings),
            "completed_rides": len(completed),
            "cancelled_rides": sum(1 for b in my_bookings if b.get("status") == "Cancelled"),
            "accepted_rides": sum(
                1 for b in my_bookings if b.get("status") in ("Accepted", "Driver Arriving", "Ride Started")
            ),
            "pending_requests_count": len(pending_requests),
            "estimated_earnings": estimated_total,
            "collected_payments": collected_total,
            "rating_avg": float(drv.get("rating_avg", 0.0)),
            "rating_count": int(drv.get("rating_count", 0)),
            "expiry_alerts": expiry_alerts,
            "unread_notifications": unread_notifs,
        },
    })


@driver_bp.get("/requests")
@roles_required("driver")
def pending_requests():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    items = list(
        db.bookings.find({
            "status": "Requested",
            "driver_id": None,
            "rejected_by": {"$nin": [drv["driver_id"]]},
        }).sort("created_at", -1)
    )
    return jsonify([_mask_passenger_for_pending(b) for b in items])


@driver_bp.get("/rides")
@roles_required("driver")
def rides_history():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    status_filter = (request.args.get("status") or "").strip()
    query = {"driver_id": drv["driver_id"]}
    if status_filter:
        query["status"] = status_filter
    rides = list(db.bookings.find(query).sort("created_at", -1))
    # Attach payment status
    booking_ids = [r["booking_id"] for r in rides]
    pmap = {}
    if booking_ids:
        for p in db.payments.find({"booking_id": {"$in": booking_ids}}):
            if p.get("status") == "Success" or p["booking_id"] not in pmap:
                pmap[p["booking_id"]] = p.get("status", "Pending")
    out = []
    for r in rides:
        d = serialize_doc(r)
        d["payment_status"] = pmap.get(r["booking_id"], r.get("payment_status", "Unpaid"))
        out.append(d)
    return jsonify(out)


@driver_bp.get("/earnings")
@roles_required("driver")
def earnings():
    db = get_db()
    drv = _get_driver(g.user_id)
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    completed = list(
        db.bookings.find({"driver_id": drv["driver_id"], "status": "Completed"}).sort("completed_at", -1)
    )
    booking_ids = [b["booking_id"] for b in completed]
    paid_map = {}
    if booking_ids:
        for p in db.payments.find({"booking_id": {"$in": booking_ids}, "status": "Success"}):
            paid_map[p["booking_id"]] = paid_map.get(p["booking_id"], 0.0) + float(p.get("amount", 0))

    now = datetime.now(timezone.utc)
    today_key = now.strftime("%Y-%m-%d")
    month_key = now.strftime("%Y-%m")

    daily_map = {}
    monthly_map = {}
    total_estimated = 0.0
    total_collected = 0.0
    daily_estimated = 0.0
    daily_collected = 0.0
    monthly_estimated = 0.0
    monthly_collected = 0.0

    ledger = []
    for b in completed:
        fare = float(b.get("final_fare") if b.get("final_fare") is not None else b.get("estimated_fare", 0))
        paid = round(paid_map.get(b["booking_id"], 0.0), 2)
        ts = b.get("completed_at") or b.get("updated_at") or b.get("created_at") or ""
        day = ts[:10]
        month = ts[:7]

        total_estimated += fare
        total_collected += paid
        if day == today_key:
            daily_estimated += fare
            daily_collected += paid
        if month == month_key:
            monthly_estimated += fare
            monthly_collected += paid

        if day:
            daily_map.setdefault(day, {"date": day, "estimated": 0.0, "collected": 0.0, "rides": 0})
            daily_map[day]["estimated"] = round(daily_map[day]["estimated"] + fare, 2)
            daily_map[day]["collected"] = round(daily_map[day]["collected"] + paid, 2)
            daily_map[day]["rides"] += 1
        if month:
            monthly_map.setdefault(month, {"month": month, "estimated": 0.0, "collected": 0.0, "rides": 0})
            monthly_map[month]["estimated"] = round(monthly_map[month]["estimated"] + fare, 2)
            monthly_map[month]["collected"] = round(monthly_map[month]["collected"] + paid, 2)
            monthly_map[month]["rides"] += 1

        ledger.append({
            "booking_id": b["booking_id"],
            "date": ts,
            "route": f"{b.get('pickup')} → {b.get('destination')}",
            "estimated_fare": float(b.get("estimated_fare", 0)),
            "final_fare": fare,
            "collected_payment": paid,
            "payment_status": "Paid (Demo)" if paid > 0 else "Unpaid / Pending",
        })

    return jsonify({
        "summary": {
            "total_completed_rides": len(completed),
            "total_estimated_earnings": round(total_estimated, 2),
            "total_collected_payments": round(total_collected, 2),
            "daily_estimated_earnings": round(daily_estimated, 2),
            "daily_collected_payments": round(daily_collected, 2),
            "monthly_estimated_earnings": round(monthly_estimated, 2),
            "monthly_collected_payments": round(monthly_collected, 2),
            "note": (
                "Estimated earnings are computed from completed ride records (demo fares). "
                "Collected payments reflect simulated prepaid transactions marked Successful."
            ),
        },
        "daily_breakdown": sorted(daily_map.values(), key=lambda x: x["date"])[-14:],
        "monthly_breakdown": sorted(monthly_map.values(), key=lambda x: x["month"])[-12:],
        "ledger": ledger,
    })
