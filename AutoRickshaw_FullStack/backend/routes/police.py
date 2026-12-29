from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from flask import Blueprint, request, jsonify, Response, g
from bson import ObjectId
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import (
    roles_required,
    serialize_doc,
    sanitize_user,
    safe_upload_url,
    hash_password,
    validate_email,
    validate_phone,
    validate_password,
    normalize_email,
    normalize_phone,
    parse_float,
)
from services.common import (
    log_audit,
    create_notification,
    enrich_vehicle,
    get_fare_settings,
    compute_fare_anomaly,
)
from services.reports import generate_csv_bytes, generate_pdf_bytes

police_bp = Blueprint("police", __name__, url_prefix="/api/police")


def _driver_with_urls(d: dict) -> dict:
    out = serialize_doc(d)
    out["photo_url"] = safe_upload_url(out.get("photo_path"))
    out["license_doc_url"] = safe_upload_url(out.get("license_doc_path"))
    return out


def _vehicle_with_urls(v: dict) -> dict:
    out = enrich_vehicle(v)
    out["document_urls"] = {
        k: safe_upload_url(path) for k, path in (out.get("documents") or {}).items()
    }
    return out


@police_bp.get("/dashboard")
@roles_required("police", "admin")
def dashboard():
    db = get_db()
    bookings = list(db.bookings.find())
    drivers = list(db.drivers.find())
    vehicles = list(db.vehicles.find())
    complaints = list(db.complaints.find())
    passengers_count = db.passengers.count_documents({})

    stats = {
        "total_passengers": passengers_count,
        "total_drivers": len(drivers),
        "total_vehicles": len(vehicles),
        "total_bookings": len(bookings),
        "pending_bookings": sum(1 for b in bookings if b.get("status") == "Requested"),
        "active_rides": sum(1 for b in bookings if b.get("status") in ("Accepted", "Driver Arriving", "Ride Started")),
        "completed_rides": sum(1 for b in bookings if b.get("status") == "Completed"),
        "cancelled_rides": sum(1 for b in bookings if b.get("status") == "Cancelled"),
        "open_complaints": sum(1 for c in complaints if c.get("status") in ("Open", "Under Review")),
        "resolved_complaints": sum(1 for c in complaints if c.get("status") == "Resolved"),
        "pending_driver_verifications": sum(1 for d in drivers if d.get("verification_status") == "Pending"),
        "pending_vehicle_verifications": sum(1 for v in vehicles if v.get("verification_status") == "Pending"),
        "flagged_fares": sum(1 for b in bookings if (b.get("fare_anomaly") or {}).get("is_flagged")),
        "expiry_warnings": sum(1 for v in vehicles if enrich_vehicle(v).get("has_expiry_warning")),
        "unread_notifications": db.notifications.count_documents({"user_id": g.user_id, "is_read": False}),
    }

    # Daily bookings (last 14 days)
    today = datetime.now(timezone.utc).date()
    daily_counter = defaultdict(int)
    monthly_counter = defaultdict(int)
    for b in bookings:
        ts = str(b.get("created_at") or "")
        if len(ts) >= 10:
            daily_counter[ts[:10]] += 1
        if len(ts) >= 7:
            monthly_counter[ts[:7]] += 1

    daily_bookings = []
    for i in range(13, -1, -1):
        day_str = (today - timedelta(days=i)).isoformat()
        daily_bookings.append({"date": day_str[5:], "full_date": day_str, "bookings": daily_counter.get(day_str, 0)})

    # Monthly bookings (last 6 months or all present)
    month_keys = sorted(monthly_counter.keys())[-6:]
    monthly_bookings = [{"month": mk, "bookings": monthly_counter[mk]} for mk in month_keys]

    # Complaint categories
    cat_counter = Counter(c.get("category", "Other complaints") for c in complaints)
    complaint_categories = [{"name": k, "value": v} for k, v in cat_counter.most_common()]

    # Driver verification distribution
    drv_ver_counter = Counter(d.get("verification_status", "Pending") for d in drivers)
    driver_verification = [
        {"name": s, "value": drv_ver_counter.get(s, 0)}
        for s in ("Approved", "Pending", "Rejected")
    ]

    # Ride status distribution
    ride_status_counter = Counter(b.get("status", "Requested") for b in bookings)
    ride_statuses = [
        {"name": s, "value": ride_status_counter.get(s, 0)}
        for s in ("Requested", "Accepted", "Driver Arriving", "Ride Started", "Completed", "Cancelled")
    ]

    recent_bookings = sorted(bookings, key=lambda x: x.get("created_at", ""), reverse=True)[:6]
    recent_complaints = sorted(complaints, key=lambda x: x.get("created_at", ""), reverse=True)[:5]

    return jsonify({
        "stats": stats,
        "charts": {
            "daily_bookings": daily_bookings,
            "monthly_bookings": monthly_bookings,
            "complaint_categories": complaint_categories,
            "driver_verification": driver_verification,
            "ride_statuses": ride_statuses,
        },
        "recent_bookings": serialize_doc(recent_bookings),
        "recent_complaints": serialize_doc(recent_complaints),
    })


@police_bp.get("/drivers")
@roles_required("police", "admin")
def list_drivers():
    db = get_db()
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    query = {}
    if status:
        query["verification_status"] = status
    if q:
        query["$or"] = [
            {"name": {"$regex": q, "$options": "i"}},
            {"driver_id": {"$regex": q, "$options": "i"}},
            {"license_number": {"$regex": q, "$options": "i"}},
            {"phone": {"$regex": q, "$options": "i"}},
        ]
    items = list(db.drivers.find(query).sort("created_at", -1))
    return jsonify([_driver_with_urls(d) for d in items])


@police_bp.put("/drivers/<driver_id>/verify")
@roles_required("police", "admin")
def verify_driver(driver_id):
    db = get_db()
    drv = db.drivers.find_one({"driver_id": driver_id})
    if not drv:
        return jsonify({"error": "Driver not found."}), 404
    data = request.get_json(silent=True) or {}
    decision = (data.get("status") or "").strip()
    reason = (data.get("note") or data.get("reason") or "").strip()
    if decision not in ("Approved", "Rejected", "Pending"):
        return jsonify({"error": "Status must be 'Approved', 'Rejected', or 'Pending'."}), 400
    if decision == "Rejected" and len(reason) < 3:
        return jsonify({"error": "Please provide a reason for rejecting this driver registration."}), 400

    now = utc_now_iso()
    note_text = reason or f"Marked as {decision} by authorised officer."
    db.drivers.update_one(
        {"_id": drv["_id"]},
        {
            "$set": {
                "verification_status": decision,
                "verification_note": note_text,
                "verified_by": g.current_user["email"],
                "verified_at": now,
                "updated_at": now,
            },
            "$push": {
                "verification_history": {
                    "status": decision,
                    "note": note_text,
                    "by": g.current_user["email"],
                    "at": now,
                }
            },
        },
    )
    create_notification(
        drv["user_id"],
        "driver_verification",
        f"Verification {decision}",
        f"Traffic Police reviewed your driver registration ({driver_id}): {decision}. {note_text}",
        related_id=driver_id,
        severity="success" if decision == "Approved" else ("danger" if decision == "Rejected" else "info"),
    )
    log_audit(g.user_id, g.current_user["email"], g.user_role, "verify_driver", "driver", driver_id, {"status": decision, "note": note_text})
    return jsonify(_driver_with_urls(db.drivers.find_one({"_id": drv["_id"]})))


@police_bp.get("/vehicles")
@roles_required("police", "admin")
def list_vehicles():
    db = get_db()
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    query = {}
    if status:
        query["verification_status"] = status
    if q:
        query["$or"] = [
            {"registration_number": {"$regex": q, "$options": "i"}},
            {"driver_name": {"$regex": q, "$options": "i"}},
            {"driver_id": {"$regex": q, "$options": "i"}},
            {"vehicle_id": {"$regex": q, "$options": "i"}},
        ]
    items = list(db.vehicles.find(query).sort("created_at", -1))
    return jsonify([_vehicle_with_urls(v) for v in items])


@police_bp.put("/vehicles/<vehicle_id>/verify")
@roles_required("police", "admin")
def verify_vehicle(vehicle_id):
    db = get_db()
    veh = db.vehicles.find_one({"vehicle_id": vehicle_id})
    if not veh:
        return jsonify({"error": "Vehicle not found."}), 404
    data = request.get_json(silent=True) or {}
    decision = (data.get("status") or "").strip()
    reason = (data.get("note") or data.get("reason") or "").strip()
    if decision not in ("Approved", "Rejected", "Pending"):
        return jsonify({"error": "Status must be 'Approved', 'Rejected', or 'Pending'."}), 400
    if decision == "Rejected" and len(reason) < 3:
        return jsonify({"error": "Please provide a reason for rejecting this vehicle submission."}), 400

    now = utc_now_iso()
    note_text = reason or f"Vehicle marked {decision} after authorised review."
    db.vehicles.update_one(
        {"_id": veh["_id"]},
        {
            "$set": {
                "verification_status": decision,
                "verification_note": note_text,
                "verified_by": g.current_user["email"],
                "verified_at": now,
                "updated_at": now,
            },
            "$push": {
                "verification_history": {
                    "status": decision,
                    "note": note_text,
                    "by": g.current_user["email"],
                    "at": now,
                }
            },
        },
    )
    if veh.get("driver_user_id"):
        create_notification(
            veh["driver_user_id"],
            "vehicle_verification",
            f"Vehicle {decision} ({veh['registration_number']})",
            f"Status: {decision}. {note_text}",
            related_id=vehicle_id,
            severity="success" if decision == "Approved" else ("danger" if decision == "Rejected" else "info"),
        )
    log_audit(g.user_id, g.current_user["email"], g.user_role, "verify_vehicle", "vehicle", vehicle_id, {"status": decision, "note": note_text})
    return jsonify(_vehicle_with_urls(db.vehicles.find_one({"_id": veh["_id"]})))


@police_bp.get("/rides")
@roles_required("police", "admin")
def monitor_rides():
    db = get_db()
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    date_from = (request.args.get("date_from") or "").strip()
    date_to = (request.args.get("date_to") or "").strip()

    query = {}
    if status:
        query["status"] = status
    if date_from or date_to:
        date_q = {}
        if date_from:
            date_q["$gte"] = f"{date_from}T00:00:00"
        if date_to:
            date_q["$lte"] = f"{date_to}T23:59:59"
        query["created_at"] = date_q
    if q:
        query["$or"] = [
            {"booking_id": {"$regex": q, "$options": "i"}},
            {"passenger_name": {"$regex": q, "$options": "i"}},
            {"driver_name": {"$regex": q, "$options": "i"}},
            {"vehicle_registration": {"$regex": q, "$options": "i"}},
            {"pickup": {"$regex": q, "$options": "i"}},
            {"destination": {"$regex": q, "$options": "i"}},
        ]
    rides = list(db.bookings.find(query).sort("created_at", -1))
    out = []
    for r in rides:
        d = serialize_doc(r)
        if r.get("driver_id") and r.get("status") in ("Accepted", "Driver Arriving", "Ride Started"):
            drv = db.drivers.find_one({"driver_id": r["driver_id"]}, {"location_sharing_enabled": 1, "current_location": 1})
            if drv and drv.get("location_sharing_enabled") and drv.get("current_location"):
                d["driver_location_sharing"] = True
                d["driver_location"] = drv["current_location"]
        out.append(d)
    return jsonify(out)


@police_bp.get("/fare-monitoring")
@roles_required("police", "admin")
def fare_monitoring():
    db = get_db()
    settings = get_fare_settings()
    only_flagged = request.args.get("flagged", "").lower() in ("1", "true", "yes")
    rides = list(db.bookings.find({"status": {"$in": ["Completed", "Ride Started", "Accepted", "Driver Arriving"]}}).sort("created_at", -1))
    overcharge_complaints = list(db.complaints.find({"category": "Overcharging"}).sort("created_at", -1))
    cmp_by_booking = defaultdict(list)
    for c in overcharge_complaints:
        if c.get("booking_id"):
            cmp_by_booking[c["booking_id"]].append(serialize_doc(c))

    records = []
    for r in rides:
        est = float(r.get("estimated_fare", 0))
        fin = r.get("final_fare")
        anomaly = r.get("fare_anomaly") or compute_fare_anomaly(est, fin, settings=settings)
        linked_cmp = cmp_by_booking.get(r["booking_id"], [])
        is_flagged = bool(anomaly.get("is_flagged")) or r.get("investigation_status") == "Flagged for Review" or bool(linked_cmp)
        if only_flagged and not is_flagged:
            continue
        records.append({
            "booking_id": r["booking_id"],
            "passenger_name": r.get("passenger_name"),
            "driver_name": r.get("driver_name"),
            "driver_id": r.get("driver_id"),
            "vehicle_registration": r.get("vehicle_registration"),
            "pickup": r.get("pickup"),
            "destination": r.get("destination"),
            "distance_km": r.get("distance_km"),
            "estimated_fare": est,
            "final_fare": fin,
            "difference": anomaly.get("difference", 0.0),
            "difference_percent": anomaly.get("difference_percent", 0.0),
            "is_flagged": is_flagged,
            "anomaly_reason": anomaly.get("reason"),
            "investigation_status": r.get("investigation_status", "None"),
            "investigation_remarks": r.get("investigation_remarks", ""),
            "linked_overcharge_complaints": len(linked_cmp),
            "status": r.get("status"),
            "created_at": r.get("created_at"),
        })
    return jsonify({
        "records": records,
        "overcharge_complaints": serialize_doc(overcharge_complaints),
        "thresholds": {
            "fare_anomaly_percent": settings.get("fare_anomaly_percent", 25.0),
            "fare_anomaly_flat": settings.get("fare_anomaly_flat", 30.0),
            "disclaimer": "Unusual fare differences are marked for manual investigation only — never automated penalties.",
        },
    })


@police_bp.put("/fare-monitoring/<booking_id>/flag")
@roles_required("police", "admin")
def flag_fare_investigation(booking_id):
    db = get_db()
    b = db.bookings.find_one({"booking_id": booking_id})
    if not b:
        return jsonify({"error": "Booking not found."}), 404
    data = request.get_json(silent=True) or {}
    inv_status = (data.get("investigation_status") or "Flagged for Review").strip()
    if inv_status not in ("None", "Flagged for Review", "Under Investigation", "Cleared", "Action Recorded"):
        return jsonify({"error": "Invalid investigation status."}), 400
    remarks = str(data.get("remarks") or "").strip()
    now = utc_now_iso()
    db.bookings.update_one(
        {"_id": b["_id"]},
        {
            "$set": {
                "investigation_status": inv_status,
                "investigation_remarks": remarks,
                "fare_anomaly.is_flagged": inv_status in ("Flagged for Review", "Under Investigation"),
                "updated_at": now,
            }
        },
    )
    log_audit(g.user_id, g.current_user["email"], g.user_role, "fare_investigation", "booking", booking_id, {"investigation_status": inv_status, "remarks": remarks})
    return jsonify(serialize_doc(db.bookings.find_one({"_id": b["_id"]})))


def _build_report_dataset(report_type: str):
    db = get_db()
    if report_type == "drivers":
        items = list(db.drivers.find().sort("created_at", -1))
        headers = ["Driver ID", "Name", "Phone", "Email", "Licence No", "Verification", "Online", "Rating"]
        rows = [
            [
                d.get("driver_id"), d.get("name"), d.get("phone"), d.get("email"),
                d.get("license_number"), d.get("verification_status"),
                "Yes" if d.get("is_online") else "No",
                f"{d.get('rating_avg', 0):.1f} ({d.get('rating_count', 0)})",
            ]
            for d in items
        ]
        summary = [f"Total Drivers: {len(items)}", f"Approved: {sum(1 for d in items if d.get('verification_status') == 'Approved')}  |  Pending: {sum(1 for d in items if d.get('verification_status') == 'Pending')}"]
        return "Driver Registration Report", "Registered auto-rickshaw drivers and review statuses", headers, rows, summary

    if report_type == "vehicles":
        items = [enrich_vehicle(v) for v in db.vehicles.find().sort("created_at", -1)]
        headers = ["Vehicle ID", "Reg No", "Model", "Driver", "Permit Exp", "Insurance Exp", "Verification", "Expiry Alert"]
        rows = [
            [
                v.get("vehicle_id"), v.get("registration_number"), v.get("model"), v.get("driver_name"),
                v.get("permit_expiry"), v.get("insurance_expiry"), v.get("verification_status"),
                "Warning" if v.get("has_expiry_warning") else "Clear",
            ]
            for v in items
        ]
        summary = [f"Total Vehicles: {len(items)}", f"Expiry Warnings: {sum(1 for v in items if v.get('has_expiry_warning'))} (Requires authorised review)"]
        return "Vehicle Registration Report", "Digital vehicle compliance and document expiry overview", headers, rows, summary

    if report_type == "rides":
        items = list(db.bookings.find().sort("created_at", -1))
        headers = ["Booking ID", "Passenger", "Driver", "Vehicle", "Pickup", "Destination", "Est Fare", "Final Fare", "Status"]
        rows = [
            [
                b.get("booking_id"), b.get("passenger_name"), b.get("driver_name") or "-",
                b.get("vehicle_registration") or "-", b.get("pickup"), b.get("destination"),
                f"INR {b.get('estimated_fare', 0):.2f}",
                f"INR {b['final_fare']:.2f}" if b.get("final_fare") is not None else "-",
                b.get("status"),
            ]
            for b in items
        ]
        summary = [f"Total Bookings: {len(items)}", f"Completed: {sum(1 for b in items if b.get('status') == 'Completed')}  |  Cancelled: {sum(1 for b in items if b.get('status') == 'Cancelled')}"]
        return "Ride Monitoring Report", "Complete ride activity across AutoRide Hub", headers, rows, summary

    if report_type == "complaints":
        items = list(db.complaints.find().sort("created_at", -1))
        headers = ["Complaint ID", "Booking", "Passenger", "Category", "Status", "Assigned To", "Date"]
        rows = [
            [
                c.get("complaint_id"), c.get("booking_id") or "-", c.get("passenger_name"),
                c.get("category"), c.get("status"), c.get("assigned_to") or "-",
                str(c.get("created_at", ""))[:10],
            ]
            for c in items
        ]
        summary = [f"Total Complaints: {len(items)}", f"Open/Review: {sum(1 for c in items if c.get('status') in ('Open', 'Under Review'))}  |  Resolved: {sum(1 for c in items if c.get('status') == 'Resolved')}"]
        return "Complaint & Grievance Report", "Passenger complaints and Traffic Police redressal log", headers, rows, summary

    if report_type == "fare_monitoring":
        items = list(db.bookings.find({"status": "Completed"}).sort("created_at", -1))
        headers = ["Booking ID", "Driver", "Vehicle", "Est Fare", "Final Fare", "Diff", "Investigation"]
        rows = []
        flagged_count = 0
        for b in items:
            est = float(b.get("estimated_fare", 0))
            fin = float(b.get("final_fare") if b.get("final_fare") is not None else est)
            diff = round(fin - est, 2)
            anom = b.get("fare_anomaly") or compute_fare_anomaly(est, fin)
            if anom.get("is_flagged"):
                flagged_count += 1
            rows.append([
                b.get("booking_id"), b.get("driver_name") or "-", b.get("vehicle_registration") or "-",
                f"INR {est:.2f}", f"INR {fin:.2f}", f"{diff:+.2f}",
                b.get("investigation_status") or ("Flagged" if anom.get("is_flagged") else "None"),
            ])
        summary = [f"Completed Rides Reviewed: {len(items)}", f"Flagged for Manual Review: {flagged_count} (Demo fare comparison only)"]
        return "Fare Monitoring Report", "Estimated vs recorded final fares (demonstration rates)", headers, rows, summary

    if report_type == "monthly_stats":
        bookings = list(db.bookings.find())
        complaints = list(db.complaints.find())
        months = sorted({str(b.get("created_at", ""))[:7] for b in bookings if b.get("created_at")} | {str(c.get("created_at", ""))[:7] for c in complaints if c.get("created_at")})
        headers = ["Month", "Total Rides", "Completed", "Cancelled", "Complaints", "Est Revenue (INR)"]
        rows = []
        for m in months:
            mb = [b for b in bookings if str(b.get("created_at", "")).startswith(m)]
            mc = [c for c in complaints if str(c.get("created_at", "")).startswith(m)]
            rev = sum(float(b.get("final_fare") if b.get("final_fare") is not None else b.get("estimated_fare", 0)) for b in mb if b.get("status") == "Completed")
            rows.append([
                m, len(mb),
                sum(1 for b in mb if b.get("status") == "Completed"),
                sum(1 for b in mb if b.get("status") == "Cancelled"),
                len(mc), f"{rev:.2f}",
            ])
        summary = [f"Months Covered: {len(months)}"]
        return "Monthly Statistics Report", "Aggregated ride, grievance, and estimated demo fare metrics", headers, rows, summary

    return None


@police_bp.get("/reports/<report_type>")
@roles_required("police", "admin")
def get_report(report_type):
    dataset = _build_report_dataset(report_type)
    if not dataset:
        return jsonify({"error": "Unknown report type."}), 404
    title, subtitle, headers, rows, summary = dataset
    fmt = (request.args.get("format") or "json").strip().lower()

    log_audit(g.user_id, g.current_user["email"], g.user_role, "export_report", "report", report_type, {"format": fmt})

    if fmt == "csv":
        data = generate_csv_bytes(headers, rows)
        return Response(
            data,
            mimetype="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="autoride_{report_type}.csv"'},
        )
    if fmt == "pdf":
        data = generate_pdf_bytes(title, subtitle, headers, rows, summary_lines=summary)
        return Response(
            data,
            mimetype="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="autoride_{report_type}.pdf"'},
        )
    return jsonify({"title": title, "subtitle": subtitle, "headers": headers, "rows": rows, "summary": summary})


# --- Admin Management ---

@police_bp.get("/admin/users")
@roles_required("police", "admin")
def list_users():
    db = get_db()
    role = (request.args.get("role") or "").strip()
    q = (request.args.get("q") or "").strip()
    query = {}
    if role:
        query["role"] = role
    if q:
        query["$or"] = [
            {"name": {"$regex": q, "$options": "i"}},
            {"email": {"$regex": q, "$options": "i"}},
            {"phone": {"$regex": q, "$options": "i"}},
        ]
    users = list(db.users.find(query).sort("created_at", -1))
    return jsonify([sanitize_user(u) for u in users])


@police_bp.put("/admin/users/<user_id>/status")
@roles_required("admin", "police")
def toggle_user_status(user_id):
    db = get_db()
    try:
        oid = ObjectId(user_id)
    except Exception:
        return jsonify({"error": "Invalid user ID."}), 400
    target = db.users.find_one({"_id": oid})
    if not target:
        return jsonify({"error": "User not found."}), 404
    if str(target["_id"]) == g.user_id:
        return jsonify({"error": "You cannot deactivate your own account."}), 400
    if target["role"] in ("admin", "police") and g.user_role != "admin":
        return jsonify({"error": "Only administrators can modify police or admin accounts."}), 403

    data = request.get_json(silent=True) or {}
    is_active = bool(data.get("is_active"))
    updates = {"is_active": is_active, "updated_at": utc_now_iso()}
    inc = {"token_version": 1} if not is_active else {}
    update_doc = {"$set": updates}
    if inc:
        update_doc["$inc"] = inc
    db.users.update_one({"_id": oid}, update_doc)
    log_audit(g.user_id, g.current_user["email"], g.user_role, "toggle_user_status", "user", user_id, {"is_active": is_active, "target_role": target["role"]})
    return jsonify(sanitize_user(db.users.find_one({"_id": oid})))


@police_bp.post("/admin/officers")
@roles_required("admin")
def create_officer_account():
    db = get_db()
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = normalize_email(data.get("email"))
    phone = normalize_phone(data.get("phone"))
    role = (data.get("role") or "police").strip().lower()
    password = data.get("password") or ""
    department = (data.get("department") or "Traffic Police").strip()
    designation = (data.get("designation") or "Monitoring Officer").strip()

    if role not in ("police", "admin"):
        return jsonify({"error": "Role must be 'police' or 'admin'."}), 400
    if len(name) < 2:
        return jsonify({"error": "Please enter the officer's full name."}), 400
    if not validate_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if not validate_phone(phone):
        return jsonify({"error": "Please enter a valid mobile number."}), 400
    pw_err = validate_password(password)
    if pw_err:
        return jsonify({"error": pw_err}), 400
    if db.users.find_one({"email": email}):
        return jsonify({"error": "An account with this email already exists."}), 409

    now = utc_now_iso()
    doc = {
        "name": name,
        "email": email,
        "phone": phone,
        "role": role,
        "badge_id": generate_id("POL" if role == "police" else "ADM"),
        "department": department,
        "designation": designation,
        "password_hash": hash_password(password),
        "is_active": True,
        "token_version": 1,
        "created_by": g.current_user["email"],
        "created_at": now,
        "updated_at": now,
    }
    res = db.users.insert_one(doc)
    doc["_id"] = res.inserted_id
    log_audit(g.user_id, g.current_user["email"], g.user_role, "create_officer", "user", str(res.inserted_id), {"role": role, "email": email})
    return jsonify(sanitize_user(doc)), 201


@police_bp.get("/admin/fare-settings")
@roles_required("police", "admin")
def get_admin_fare_settings():
    return jsonify(serialize_doc(get_fare_settings()))


@police_bp.put("/admin/fare-settings")
@roles_required("police", "admin")
def update_fare_settings():
    db = get_db()
    data = request.get_json(silent=True) or {}
    updates = {}
    numeric_fields = (
        ("base_fare", 0, 500),
        ("per_km_rate", 1, 200),
        ("minimum_fare", 0, 500),
        ("night_multiplier", 1.0, 3.0),
        ("fare_anomaly_percent", 5, 200),
        ("fare_anomaly_flat", 5, 500),
        ("auto_expiry_warning_days", 1, 180),
    )
    for field, lo, hi in numeric_fields:
        if field in data:
            val = parse_float(data[field])
            if val is None or not (lo <= val <= hi):
                return jsonify({"error": f"{field} must be between {lo} and {hi}."}), 400
            updates[field] = int(val) if field == "auto_expiry_warning_days" else round(val, 2)

    if "demo_disclaimer" in data and str(data["demo_disclaimer"]).strip():
        updates["demo_disclaimer"] = str(data["demo_disclaimer"]).strip()

    if not updates:
        return jsonify({"error": "No valid settings provided."}), 400

    updates["updated_at"] = utc_now_iso()
    updates["updated_by"] = g.current_user["email"]
    db.fare_settings.update_one({"key": "default"}, {"$set": updates}, upsert=True)
    log_audit(g.user_id, g.current_user["email"], g.user_role, "update_fare_settings", "fare_settings", "default", updates)
    return jsonify(serialize_doc(get_fare_settings()))


@police_bp.get("/admin/audit-logs")
@roles_required("police", "admin")
def get_audit_logs():
    db = get_db()
    limit = min(200, max(10, int(request.args.get("limit", 100))))
    items = list(db.audit_logs.find().sort("created_at", -1).limit(limit))
    return jsonify(serialize_doc(items))
