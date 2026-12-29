from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, g
from pymongo import ReturnDocument
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import login_required, roles_required, serialize_doc, parse_float
from services.common import (
    get_fare_settings,
    estimate_route,
    calculate_fare_breakdown,
    log_audit,
    create_notification,
    notify_police_users,
    compute_fare_anomaly,
)

booking_bp = Blueprint("booking", __name__, url_prefix="/api/bookings")

VALID_TRANSITIONS = {
    "Accepted": {"Driver Arriving", "Ride Started", "Cancelled"},
    "Driver Arriving": {"Ride Started", "Cancelled"},
    "Ride Started": {"Completed", "Cancelled"},
}


def _safe_booking_for_role(booking: dict, role: str, viewer_driver_id: str | None = None) -> dict:
    b = serialize_doc(booking)
    if role == "driver" and b.get("status") == "Requested" and b.get("driver_id") != viewer_driver_id:
        b["passenger_phone"] = "Hidden until accepted"
    return b


@booking_bp.get("/fare-settings")
def public_fare_settings():
    return jsonify(serialize_doc(get_fare_settings()))


@booking_bp.post("/estimate")
@login_required
def estimate_booking_fare():
    data = request.get_json(silent=True) or {}
    pickup_coords = data.get("pickup_coords")
    drop_coords = data.get("drop_coords")
    fallback_km = parse_float(data.get("distance_km"), 3.0)
    if fallback_km is None or fallback_km <= 0 or fallback_km > 500:
        return jsonify({"error": "Distance must be between 0.1 and 500 km."}), 400

    settings = get_fare_settings()
    route = estimate_route(pickup_coords, drop_coords, fallback_km=fallback_km)
    now_hour = datetime.now(timezone.utc).hour
    is_night = bool(data.get("is_night"))
    if "is_night" not in data:
        ns = int(settings.get("night_start_hour", 22))
        ne = int(settings.get("night_end_hour", 5))
        # Use local IST (+05:30) or explicit toggle if user didn't pass
        ist_hour = (now_hour + 5) % 24
        is_night = ist_hour >= ns or ist_hour < ne

    breakdown = calculate_fare_breakdown(route["distance_km"], settings=settings, is_night=is_night)
    return jsonify({**breakdown, **route})


@booking_bp.get("/available-drivers")
@roles_required("passenger", "police", "admin")
def available_drivers():
    db = get_db()
    drivers = list(
        db.drivers.find({
            "is_online": True,
            "availability_status": "Available",
            "verification_status": "Approved",
        }).sort("rating_avg", -1)
    )
    out = []
    for d in drivers:
        veh = db.vehicles.find_one({"driver_id": d["driver_id"], "verification_status": "Approved"})
        if not veh:
            veh = db.vehicles.find_one({"driver_id": d["driver_id"]})
        loc = d.get("current_location") if d.get("location_sharing_enabled") else None
        out.append({
            "driver_id": d["driver_id"],
            "name": d["name"],
            "rating_avg": float(d.get("rating_avg", 0.0)),
            "rating_count": int(d.get("rating_count", 0)),
            "vehicle_registration": veh.get("registration_number") if veh else None,
            "vehicle_model": veh.get("model") if veh else None,
            "location_sharing_enabled": bool(d.get("location_sharing_enabled")),
            "current_location": loc,
        })
    return jsonify(out)


@booking_bp.post("")
@roles_required("passenger")
def create_booking():
    db = get_db()
    psg = db.passengers.find_one({"user_id": g.user_id})
    if not psg:
        return jsonify({"error": "Passenger profile not found."}), 404

    data = request.get_json(silent=True) or {}
    pickup = (data.get("pickup") or "").strip()
    destination = (data.get("destination") or "").strip()
    pickup_coords = data.get("pickup_coords")
    drop_coords = data.get("drop_coords")
    manual_km = parse_float(data.get("distance_km"), 3.0)
    is_night = bool(data.get("is_night", False))
    notes = (data.get("notes") or "").strip()

    if len(pickup) < 2 or len(destination) < 2:
        return jsonify({"error": "Please enter both pickup location and destination."}), 400
    if manual_km is None or manual_km <= 0 or manual_km > 500:
        return jsonify({"error": "Estimated distance must be between 0.1 and 500 km."}), 400

    settings = get_fare_settings()
    route = estimate_route(pickup_coords, drop_coords, fallback_km=manual_km)
    breakdown = calculate_fare_breakdown(route["distance_km"], settings=settings, is_night=is_night)

    now = utc_now_iso()
    booking_id = generate_id("BK")
    doc = {
        "booking_id": booking_id,
        "passenger_id": psg["passenger_id"],
        "passenger_user_id": g.user_id,
        "passenger_name": psg["name"],
        "passenger_phone": psg["phone"],
        "driver_id": None,
        "driver_user_id": None,
        "driver_name": None,
        "driver_phone": None,
        "vehicle_id": None,
        "vehicle_registration": None,
        "pickup": pickup,
        "destination": destination,
        "pickup_coords": pickup_coords if isinstance(pickup_coords, dict) else None,
        "drop_coords": drop_coords if isinstance(drop_coords, dict) else None,
        "route_source": route["route_source"],
        "route_geometry": route["route_geometry"],
        "duration_min": route["duration_min"],
        "distance_km": breakdown["distance_km"],
        "fare_breakdown": breakdown,
        "estimated_fare": breakdown["estimated_fare"],
        "final_fare": None,
        "payment_status": "Unpaid",
        "payment_ref": None,
        "status": "Requested",
        "status_history": [
            {"status": "Requested", "by": psg["email"], "note": "Booking requested by passenger", "at": now}
        ],
        "rejected_by": [],
        "cancellation_reason": None,
        "cancelled_by_role": None,
        "driver_location": None,
        "driver_location_sharing": False,
        "eta_minutes": None,
        "fare_anomaly": {"is_flagged": False, "difference": 0.0, "difference_percent": 0.0, "reason": None},
        "investigation_status": "None",
        "investigation_remarks": "",
        "notes": notes,
        "feedback_submitted": False,
        "created_at": now,
        "updated_at": now,
    }
    db.bookings.insert_one(doc)

    create_notification(
        g.user_id,
        "booking_created",
        f"Booking Requested ({booking_id})",
        f"Pickup: {pickup} → {destination}. Estimated demo fare: ₹{breakdown['estimated_fare']:.2f}.",
        related_id=booking_id,
    )
    # Notify online available approved drivers
    for d in db.drivers.find({
        "is_online": True,
        "availability_status": "Available",
        "verification_status": "Approved",
    }):
        create_notification(
            d["user_id"],
            "new_ride_request",
            f"New Ride Request ({booking_id})",
            f"{pickup} → {destination} ({breakdown['distance_km']} km · Est. ₹{breakdown['estimated_fare']:.2f})",
            related_id=booking_id,
            severity="info",
        )
    log_audit(g.user_id, g.current_user["email"], "passenger", "create_booking", "booking", booking_id, {"estimated_fare": breakdown["estimated_fare"]})
    return jsonify(serialize_doc(doc)), 201


@booking_bp.get("")
@login_required
def list_bookings():
    db = get_db()
    status = (request.args.get("status") or "").strip()
    query = {}
    viewer_driver_id = None
    if g.user_role == "passenger":
        psg = db.passengers.find_one({"user_id": g.user_id})
        if not psg:
            return jsonify([])
        query["passenger_id"] = psg["passenger_id"]
    elif g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv:
            return jsonify([])
        viewer_driver_id = drv["driver_id"]
        query["driver_id"] = viewer_driver_id
    if status:
        query["status"] = status

    items = list(db.bookings.find(query).sort("created_at", -1))
    return jsonify([_safe_booking_for_role(b, g.user_role, viewer_driver_id) for b in items])


@booking_bp.get("/<booking_id>")
@login_required
def get_booking(booking_id):
    db = get_db()
    b = db.bookings.find_one({"booking_id": booking_id})
    if not b:
        return jsonify({"error": "Booking not found."}), 404

    viewer_driver_id = None
    if g.user_role == "passenger":
        psg = db.passengers.find_one({"user_id": g.user_id})
        if not psg or b["passenger_id"] != psg["passenger_id"]:
            return jsonify({"error": "Access denied."}), 403
    elif g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        viewer_driver_id = drv["driver_id"] if drv else None
        if not drv or (b.get("driver_id") != viewer_driver_id and b.get("status") != "Requested"):
            return jsonify({"error": "Access denied."}), 403

    out = _safe_booking_for_role(b, g.user_role, viewer_driver_id)
    # Include live driver location ONLY if driver enabled sharing
    if b.get("driver_id") and b.get("status") in ("Accepted", "Driver Arriving", "Ride Started"):
        drv_doc = db.drivers.find_one({"driver_id": b["driver_id"]})
        if drv_doc and drv_doc.get("location_sharing_enabled") and drv_doc.get("current_location"):
            out["driver_location_sharing"] = True
            out["driver_location"] = drv_doc["current_location"]
        else:
            out["driver_location_sharing"] = False
            out["driver_location"] = None
    return jsonify(out)


@booking_bp.post("/<booking_id>/accept")
@roles_required("driver")
def accept_booking(booking_id):
    """Atomic find_one_and_update prevents two drivers from accepting the same ride."""
    db = get_db()
    drv = db.drivers.find_one({"user_id": g.user_id})
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    if drv.get("verification_status") != "Approved":
        return jsonify({"error": "Your driver account must be approved by Traffic Police before accepting rides."}), 403

    veh = db.vehicles.find_one({"driver_id": drv["driver_id"], "verification_status": "Approved"})
    if not veh:
        veh = db.vehicles.find_one({"driver_id": drv["driver_id"]})
    if not veh:
        return jsonify({"error": "Please register a vehicle before accepting rides."}), 400

    now = utc_now_iso()
    updated = db.bookings.find_one_and_update(
        {
            "booking_id": booking_id,
            "status": "Requested",
            "driver_id": None,
        },
        {
            "$set": {
                "driver_id": drv["driver_id"],
                "driver_user_id": drv["user_id"],
                "driver_name": drv["name"],
                "driver_phone": drv["phone"],
                "vehicle_id": veh["vehicle_id"],
                "vehicle_registration": veh["registration_number"],
                "vehicle_model": veh.get("model"),
                "status": "Accepted",
                "accepted_at": now,
                "eta_minutes": 6,
                "driver_location_sharing": bool(drv.get("location_sharing_enabled")),
                "driver_location": drv.get("current_location") if drv.get("location_sharing_enabled") else None,
                "updated_at": now,
            },
            "$push": {
                "status_history": {
                    "status": "Accepted",
                    "by": drv["email"],
                    "note": f"Accepted by {drv['name']} ({veh['registration_number']})",
                    "at": now,
                }
            },
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        existing = db.bookings.find_one({"booking_id": booking_id})
        if not existing:
            return jsonify({"error": "Booking not found."}), 404
        return jsonify({
            "error": "This booking is no longer available (already accepted by another driver or cancelled)."
        }), 409

    db.drivers.update_one(
        {"_id": drv["_id"]},
        {"$set": {"is_online": True, "availability_status": "Busy", "updated_at": now}},
    )
    create_notification(
        updated["passenger_user_id"],
        "booking_accepted",
        f"Driver Assigned ({booking_id})",
        f"{drv['name']} ({veh['registration_number']}) accepted your ride.",
        related_id=booking_id,
        severity="success",
    )
    create_notification(
        g.user_id,
        "booking_accepted",
        f"Ride Accepted ({booking_id})",
        f"Assigned passenger: {updated['passenger_name']}. Pickup: {updated['pickup']}.",
        related_id=booking_id,
        severity="success",
    )
    log_audit(g.user_id, g.current_user["email"], "driver", "accept_booking", "booking", booking_id, {"driver_id": drv["driver_id"]})
    return jsonify(serialize_doc(updated))


@booking_bp.post("/<booking_id>/reject")
@roles_required("driver")
def reject_booking(booking_id):
    db = get_db()
    drv = db.drivers.find_one({"user_id": g.user_id})
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    b = db.bookings.find_one({"booking_id": booking_id})
    if not b:
        return jsonify({"error": "Booking not found."}), 404
    if b.get("status") != "Requested":
        return jsonify({"error": "Only pending requested rides can be declined."}), 400
    db.bookings.update_one(
        {"_id": b["_id"]},
        {"$addToSet": {"rejected_by": drv["driver_id"]}, "$set": {"updated_at": utc_now_iso()}},
    )
    return jsonify({"message": "Ride request declined."})


@booking_bp.put("/<booking_id>/status")
@login_required
def update_booking_status(booking_id):
    db = get_db()
    b = db.bookings.find_one({"booking_id": booking_id})
    if not b:
        return jsonify({"error": "Booking not found."}), 404

    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or "").strip()
    note = (data.get("note") or "").strip()
    now = utc_now_iso()

    if new_status == "Cancelled":
        reason = (data.get("reason") or note or "Cancelled by user").strip()
        if b["status"] in ("Completed", "Cancelled"):
            return jsonify({"error": f"Cannot cancel a ride that is already {b['status']}."}), 400
        if g.user_role == "passenger":
            psg = db.passengers.find_one({"user_id": g.user_id})
            if not psg or b["passenger_id"] != psg["passenger_id"]:
                return jsonify({"error": "Access denied."}), 403
        elif g.user_role == "driver":
            drv = db.drivers.find_one({"user_id": g.user_id})
            if not drv or b.get("driver_id") != drv["driver_id"]:
                return jsonify({"error": "Access denied."}), 403
            if len(reason) < 3:
                return jsonify({"error": "Please provide a reason for cancelling this ride."}), 400
        # Free up driver if one was assigned
        if b.get("driver_id"):
            db.drivers.update_one(
                {"driver_id": b["driver_id"]},
                {"$set": {"availability_status": "Available", "updated_at": now}},
            )
        db.bookings.update_one(
            {"_id": b["_id"]},
            {
                "$set": {
                    "status": "Cancelled",
                    "cancellation_reason": reason,
                    "cancelled_by_role": g.user_role,
                    "cancelled_at": now,
                    "updated_at": now,
                },
                "$push": {
                    "status_history": {
                        "status": "Cancelled",
                        "by": g.current_user["email"],
                        "note": reason,
                        "at": now,
                    }
                },
            },
        )
        if b.get("driver_user_id") and g.user_role != "driver":
            create_notification(
                b["driver_user_id"],
                "booking_cancelled",
                f"Ride Cancelled ({booking_id})",
                f"Cancelled by {g.user_role}. Reason: {reason}",
                related_id=booking_id,
                severity="warning",
            )
        if b.get("passenger_user_id") and g.user_role != "passenger":
            create_notification(
                b["passenger_user_id"],
                "booking_cancelled",
                f"Ride Cancelled ({booking_id})",
                f"Cancelled by {g.user_role}. Reason: {reason}",
                related_id=booking_id,
                severity="warning",
            )
        log_audit(g.user_id, g.current_user["email"], g.user_role, "cancel_booking", "booking", booking_id, {"reason": reason})
        return jsonify(serialize_doc(db.bookings.find_one({"_id": b["_id"]})))

    # Non-cancellation status progression is strictly for the assigned driver (or police/admin)
    if g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv or b.get("driver_id") != drv["driver_id"]:
            return jsonify({"error": "Only the assigned driver can update this ride."}), 403
    elif g.user_role not in ("police", "admin"):
        return jsonify({"error": "Access denied."}), 403

    allowed_next = VALID_TRANSITIONS.get(b["status"], set())
    if new_status not in allowed_next:
        return jsonify({
            "error": f"Invalid status transition from '{b['status']}' to '{new_status}'."
        }), 400

    updates = {"status": new_status, "updated_at": now}
    if new_status == "Driver Arriving":
        eta = parse_float(data.get("eta_minutes"), 3)
        updates["eta_minutes"] = max(1, int(eta or 3))
    elif new_status == "Ride Started":
        updates["started_at"] = now
        updates["eta_minutes"] = b.get("duration_min", 10)
    elif new_status == "Completed":
        final_fare = parse_float(data.get("final_fare"), b["estimated_fare"])
        if final_fare is None or final_fare < 0 or final_fare > 50000:
            return jsonify({"error": "Final fare must be a valid non-negative amount."}), 400
        final_fare = round(final_fare, 2)
        updates["final_fare"] = final_fare
        updates["completed_at"] = now
        updates["eta_minutes"] = 0
        anomaly = compute_fare_anomaly(b.get("estimated_fare"), final_fare)
        updates["fare_anomaly"] = anomaly
        if anomaly["is_flagged"]:
            updates["investigation_status"] = "Flagged for Review"
            notify_police_users(
                "fare_anomaly",
                f"Fare Difference Flagged ({booking_id})",
                anomaly["reason"],
                related_id=booking_id,
                severity="warning",
            )
        if b.get("driver_id"):
            db.drivers.update_one(
                {"driver_id": b["driver_id"]},
                {"$set": {"availability_status": "Available", "updated_at": now}},
            )

    db.bookings.update_one(
        {"_id": b["_id"]},
        {
            "$set": updates,
            "$push": {
                "status_history": {
                    "status": new_status,
                    "by": g.current_user["email"],
                    "note": note or f"Status updated to {new_status}",
                    "at": now,
                }
            },
        },
    )
    msg_map = {
        "Driver Arriving": f"Driver {b.get('driver_name')} is on the way to your pickup point.",
        "Ride Started": "Your auto-rickshaw journey has started.",
        "Completed": f"Ride completed! Final recorded fare: ₹{updates.get('final_fare', b['estimated_fare']):.2f}. Please rate your ride.",
    }
    create_notification(
        b["passenger_user_id"],
        "booking_status",
        f"Ride {new_status} ({booking_id})",
        msg_map.get(new_status, f"Booking status changed to {new_status}."),
        related_id=booking_id,
        severity="success" if new_status == "Completed" else "info",
    )
    log_audit(g.user_id, g.current_user["email"], g.user_role, "update_booking_status", "booking", booking_id, {"status": new_status})
    return jsonify(serialize_doc(db.bookings.find_one({"_id": b["_id"]})))
