import os
from flask import Blueprint, send_from_directory, jsonify, current_app, g
from database import get_db
from utils.security import login_required

uploads_bp = Blueprint("uploads", __name__, url_prefix="/api/uploads")


@uploads_bp.get("/<subfolder>/<filename>")
@login_required
def serve_upload(subfolder, filename):
    if ".." in subfolder or ".." in filename or "/" in filename or "\\" in filename:
        return jsonify({"error": "Invalid file path."}), 400
    rel = f"{subfolder}/{filename}"
    role = g.user_role
    db = get_db()

    # Police/admin can inspect all verification and complaint evidence files
    if role not in ("police", "admin"):
        if subfolder == "licenses":
            drv = db.drivers.find_one({"user_id": g.user_id, "license_doc_path": rel})
            if not drv:
                return jsonify({"error": "Access denied."}), 403
        elif subfolder == "vehicles":
            drv = db.drivers.find_one({"user_id": g.user_id})
            allowed = False
            if drv:
                for v in db.vehicles.find({"driver_id": drv["driver_id"]}):
                    if rel in (v.get("documents") or {}).values():
                        allowed = True
                        break
            if not allowed:
                return jsonify({"error": "Access denied."}), 403
        elif subfolder == "complaints":
            psg = db.passengers.find_one({"user_id": g.user_id})
            if not psg or not db.complaints.find_one({"passenger_id": psg["passenger_id"], "evidence_path": rel}):
                return jsonify({"error": "Access denied."}), 403

    folder = os.path.join(current_app.config["UPLOAD_FOLDER"], subfolder)
    full = os.path.join(folder, filename)
    if not os.path.isfile(full):
        return jsonify({"error": "File not found."}), 404
    return send_from_directory(folder, filename)
