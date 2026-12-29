from flask import Blueprint, jsonify, g
from database import get_db
from utils.security import login_required, serialize_doc

notification_bp = Blueprint("notification", __name__, url_prefix="/api/notifications")


@notification_bp.get("")
@login_required
def list_notifications():
    db = get_db()
    items = list(db.notifications.find({"user_id": g.user_id}).sort("created_at", -1).limit(60))
    unread = sum(1 for x in items if not x.get("is_read"))
    return jsonify({"unread_count": unread, "items": serialize_doc(items)})


@notification_bp.put("/<notification_id>/read")
@login_required
def mark_read(notification_id):
    db = get_db()
    res = db.notifications.update_one(
        {"notification_id": notification_id, "user_id": g.user_id},
        {"$set": {"is_read": True}},
    )
    if res.matched_count == 0:
        return jsonify({"error": "Notification not found."}), 404
    return jsonify({"message": "Marked as read."})


@notification_bp.put("/read-all")
@login_required
def mark_all_read():
    db = get_db()
    db.notifications.update_many({"user_id": g.user_id, "is_read": False}, {"$set": {"is_read": True}})
    return jsonify({"message": "All notifications marked as read."})
