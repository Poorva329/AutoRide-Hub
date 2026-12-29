from flask import Blueprint, request, jsonify, g
from pymongo.errors import DuplicateKeyError
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import (
    login_required,
    roles_required,
    save_uploaded_file,
    safe_upload_url,
    ALLOWED_DOC_EXT,
)
from services.common import log_audit, enrich_vehicle, notify_police_users

vehicle_bp = Blueprint("vehicle", __name__, url_prefix="/api/vehicles")


def _attach_doc_urls(v: dict) -> dict:
    v["document_urls"] = {
        k: safe_upload_url(path) for k, path in (v.get("documents") or {}).items()
    }
    return v


def _extract_payload():
    if request.content_type and "multipart/form-data" in request.content_type:
        return request.form.to_dict()
    return request.get_json(silent=True) or {}


@vehicle_bp.get("")
@login_required
def list_vehicles():
    db = get_db()
    if g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv:
            return jsonify([])
        items = list(db.vehicles.find({"driver_id": drv["driver_id"]}).sort("created_at", -1))
    elif g.user_role in ("police", "admin"):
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
    else:
        return jsonify({"error": "Access denied."}), 403
    return jsonify([_attach_doc_urls(enrich_vehicle(v)) for v in items])


@vehicle_bp.post("")
@roles_required("driver")
def register_vehicle():
    db = get_db()
    drv = db.drivers.find_one({"user_id": g.user_id})
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    data = _extract_payload()
    reg_no = (data.get("registration_number") or "").strip().upper()
    model = (data.get("model") or "").strip()
    vtype = (data.get("vehicle_type") or "Auto-Rickshaw").strip()
    permit_details = (data.get("permit_details") or "").strip()
    permit_expiry = (data.get("permit_expiry") or "").strip()
    insurance_expiry = (data.get("insurance_expiry") or "").strip()
    fitness_expiry = (data.get("fitness_expiry") or "").strip()
    pollution_expiry = (data.get("pollution_expiry") or "").strip()

    if len(reg_no) < 5:
        return jsonify({"error": "Please enter a valid vehicle registration number."}), 400
    if len(model) < 2:
        return jsonify({"error": "Please enter the vehicle model."}), 400
    if not permit_expiry or not insurance_expiry:
        return jsonify({"error": "Permit expiry and insurance expiry dates are required."}), 400

    if db.vehicles.find_one({"registration_number": reg_no}):
        return jsonify({"error": f"Vehicle {reg_no} is already registered."}), 409

    documents = {}
    doc_fields = ("rc_document", "permit_document", "insurance_document", "fitness_document", "pollution_document")
    if request.files:
        for field in doc_fields:
            fs = request.files.get(field)
            if fs and fs.filename:
                path, err = save_uploaded_file(fs, "vehicles", ALLOWED_DOC_EXT)
                if err:
                    return jsonify({"error": f"{field}: {err}"}), 400
                documents[field] = path

    now = utc_now_iso()
    doc = {
        "vehicle_id": generate_id("VEH"),
        "driver_id": drv["driver_id"],
        "driver_user_id": drv["user_id"],
        "driver_name": drv["name"],
        "registration_number": reg_no,
        "model": model,
        "vehicle_type": vtype,
        "permit_details": permit_details,
        "permit_expiry": permit_expiry,
        "insurance_expiry": insurance_expiry,
        "fitness_expiry": fitness_expiry,
        "pollution_expiry": pollution_expiry,
        "documents": documents,
        "verification_status": "Pending",
        "verification_note": "Submitted for authorised review. Expiry dates checked automatically as warnings.",
        "verification_history": [
            {"status": "Pending", "note": "Vehicle submitted", "by": drv["email"], "at": now}
        ],
        "created_at": now,
        "updated_at": now,
    }
    try:
        db.vehicles.insert_one(doc)
    except DuplicateKeyError:
        return jsonify({"error": f"Vehicle {reg_no} is already registered."}), 409

    notify_police_users(
        "vehicle_verification",
        "New Vehicle Pending Review",
        f"{drv['name']} submitted vehicle {reg_no} ({model}) for verification.",
        related_id=doc["vehicle_id"],
        severity="warning",
    )
    log_audit(g.user_id, g.current_user["email"], "driver", "register_vehicle", "vehicle", doc["vehicle_id"], {"registration_number": reg_no})
    return jsonify(_attach_doc_urls(enrich_vehicle(doc))), 201


@vehicle_bp.put("/<vehicle_id>")
@roles_required("driver")
def update_vehicle(vehicle_id):
    db = get_db()
    drv = db.drivers.find_one({"user_id": g.user_id})
    if not drv:
        return jsonify({"error": "Driver profile not found."}), 404
    veh = db.vehicles.find_one({"vehicle_id": vehicle_id, "driver_id": drv["driver_id"]})
    if not veh:
        return jsonify({"error": "Vehicle not found or not owned by you."}), 404

    data = _extract_payload()
    updates = {}
    for field in ("model", "vehicle_type", "permit_details", "permit_expiry", "insurance_expiry", "fitness_expiry", "pollution_expiry"):
        if field in data and data[field] is not None:
            updates[field] = str(data[field]).strip()

    documents = dict(veh.get("documents") or {})
    if request.files:
        for field in ("rc_document", "permit_document", "insurance_document", "fitness_document", "pollution_document"):
            fs = request.files.get(field)
            if fs and fs.filename:
                path, err = save_uploaded_file(fs, "vehicles", ALLOWED_DOC_EXT)
                if err:
                    return jsonify({"error": f"{field}: {err}"}), 400
                documents[field] = path
        updates["documents"] = documents

    if not updates:
        return jsonify({"error": "No valid fields to update."}), 400

    now = utc_now_iso()
    updates["updated_at"] = now
    # Reset to Pending if key compliance documents or expiry dates changed after rejection/approval
    sensitive_changed = any(k in updates for k in ("permit_expiry", "insurance_expiry", "fitness_expiry", "pollution_expiry", "documents"))
    if sensitive_changed and veh.get("verification_status") in ("Approved", "Rejected"):
        updates["verification_status"] = "Pending"
        updates["verification_note"] = "Updated vehicle records awaiting re-verification."
        history = list(veh.get("verification_history") or [])
        history.append({"status": "Pending", "note": "Re-submitted after document/expiry update", "by": drv["email"], "at": now})
        updates["verification_history"] = history

    db.vehicles.update_one({"_id": veh["_id"]}, {"$set": updates})
    log_audit(g.user_id, g.current_user["email"], "driver", "update_vehicle", "vehicle", vehicle_id)
    updated = db.vehicles.find_one({"_id": veh["_id"]})
    return jsonify(_attach_doc_urls(enrich_vehicle(updated)))
