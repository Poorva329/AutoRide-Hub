from flask import Blueprint, request, jsonify, g
from database import get_db
from utils.ids import generate_id, utc_now_iso
from utils.security import login_required, roles_required, serialize_doc
from services.common import log_audit, create_notification

payment_bp = Blueprint("payment", __name__, url_prefix="/api/payments")


@payment_bp.get("")
@login_required
def list_payments():
    db = get_db()
    if g.user_role == "passenger":
        psg = db.passengers.find_one({"user_id": g.user_id})
        if not psg:
            return jsonify([])
        items = list(db.payments.find({"passenger_id": psg["passenger_id"]}).sort("created_at", -1))
    elif g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv:
            return jsonify([])
        items = list(db.payments.find({"driver_id": drv["driver_id"]}).sort("created_at", -1))
    else:
        items = list(db.payments.find().sort("created_at", -1))
    return jsonify(serialize_doc(items))


@payment_bp.post("/demo-pay")
@roles_required("passenger")
def demo_pay():
    """Simulated prepaid demo payment. Clearly marked as demo mode (no real money processed)."""
    db = get_db()
    psg = db.passengers.find_one({"user_id": g.user_id})
    if not psg:
        return jsonify({"error": "Passenger profile not found."}), 404

    data = request.get_json(silent=True) or {}
    booking_id = (data.get("booking_id") or "").strip()
    outcome = (data.get("outcome") or "Success").strip().capitalize()
    method = (data.get("method") or "Demo UPI").strip()

    if outcome not in ("Success", "Failed"):
        return jsonify({"error": "Simulated outcome must be 'Success' or 'Failed'."}), 400
    if method not in ("Demo UPI", "Demo Card", "Demo Wallet"):
        method = "Demo UPI"

    booking = db.bookings.find_one({"booking_id": booking_id, "passenger_id": psg["passenger_id"]})
    if not booking:
        return jsonify({"error": "Booking not found."}), 404
    if booking.get("status") == "Cancelled":
        return jsonify({"error": "Cannot pay for a cancelled booking."}), 400

    existing_success = db.payments.find_one({"booking_id": booking_id, "status": "Success"})
    if existing_success:
        return jsonify({"error": "A successful demo payment already exists for this booking.", "payment": serialize_doc(existing_success)}), 409

    amount = float(booking.get("final_fare") if booking.get("final_fare") is not None else booking.get("estimated_fare", 0))
    now = utc_now_iso()
    payment_ref = generate_id("PAY")
    payment_doc = {
        "payment_ref": payment_ref,
        "booking_id": booking_id,
        "passenger_id": psg["passenger_id"],
        "passenger_name": psg["name"],
        "driver_id": booking.get("driver_id"),
        "driver_name": booking.get("driver_name"),
        "amount": round(amount, 2),
        "currency": "INR",
        "method": method,
        "status": outcome,
        "demo_mode": True,
        "demo_notice": "Simulated prepaid transaction for hackathon demonstration only. No real payment gateway charged.",
        "failure_reason": "Simulated bank decline / timeout (demo mode)" if outcome == "Failed" else None,
        "receipt_number": f"RCPT-{payment_ref}" if outcome == "Success" else None,
        "pickup": booking.get("pickup"),
        "destination": booking.get("destination"),
        "created_at": now,
        "updated_at": now,
    }
    db.payments.insert_one(payment_doc)

    if outcome == "Success":
        db.bookings.update_one(
            {"_id": booking["_id"]},
            {"$set": {"payment_status": "Paid (Demo)", "payment_ref": payment_ref, "updated_at": now}},
        )
        create_notification(
            g.user_id,
            "payment_success",
            f"Demo Payment Confirmed ({payment_ref})",
            f"Simulated payment of ₹{amount:.2f} recorded for booking {booking_id}.",
            related_id=payment_ref,
            severity="success",
        )
        if booking.get("driver_user_id"):
            create_notification(
                booking["driver_user_id"],
                "payment_received",
                f"Prepaid Demo Payment ({booking_id})",
                f"Passenger completed simulated prepaid payment of ₹{amount:.2f}.",
                related_id=payment_ref,
                severity="success",
            )
    else:
        db.bookings.update_one(
            {"_id": booking["_id"]},
            {"$set": {"payment_status": "Failed (Demo)", "payment_ref": payment_ref, "updated_at": now}},
        )
        create_notification(
            g.user_id,
            "payment_failed",
            f"Demo Payment Failed ({payment_ref})",
            f"Simulated transaction failed for booking {booking_id}. You may retry.",
            related_id=payment_ref,
            severity="danger",
        )

    log_audit(g.user_id, g.current_user["email"], "passenger", "demo_payment", "payment", payment_ref, {"outcome": outcome, "amount": amount})
    return jsonify(serialize_doc(payment_doc)), 201


@payment_bp.get("/<payment_ref>/receipt")
@login_required
def get_receipt(payment_ref):
    db = get_db()
    p = db.payments.find_one({"payment_ref": payment_ref})
    if not p:
        return jsonify({"error": "Payment record not found."}), 404
    if g.user_role == "passenger":
        psg = db.passengers.find_one({"user_id": g.user_id})
        if not psg or p["passenger_id"] != psg["passenger_id"]:
            return jsonify({"error": "Access denied."}), 403
    elif g.user_role == "driver":
        drv = db.drivers.find_one({"user_id": g.user_id})
        if not drv or p.get("driver_id") != drv["driver_id"]:
            return jsonify({"error": "Access denied."}), 403
    return jsonify(serialize_doc(p))
