"""
Idempotent database seeding script for AutoRide Hub hackathon demo.

Usage:
    cd backend
    python seed.py

Reads optional credentials from environment variables (.env):
    DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD
    DEMO_POLICE_EMAIL / DEMO_POLICE_PASSWORD
    DEMO_PASSENGER_EMAIL / DEMO_PASSENGER_PASSWORD
    DEMO_DRIVER_EMAIL / DEMO_DRIVER_PASSWORD

If not provided, generates clear temporary demo passwords and prints them once
so no static production credentials are hardcoded into the application source.
"""
import os
import secrets
from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv
from database import init_db, get_db, get_db_status
from utils.ids import generate_id
from utils.security import hash_password
from services.common import calculate_fare_breakdown, get_fare_settings

load_dotenv()


def _resolve_password(env_key: str) -> tuple[str, bool]:
    val = os.getenv(env_key, "").strip()
    if val and not val.startswith("CHANGE_ME"):
        return val, False
    return f"Demo#{secrets.token_hex(4)}", True


def _ensure_user(db, *, email: str, password: str, name: str, phone: str, role: str, extra: dict | None = None):
    existing = db.users.find_one({"email": email})
    if existing:
        return existing, False
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "email": email,
        "phone": phone,
        "name": name,
        "role": role,
        "password_hash": hash_password(password),
        "is_active": True,
        "token_version": 1,
        "created_at": now,
        "updated_at": now,
    }
    if extra:
        doc.update(extra)
    res = db.users.insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc, True


def seed():
    if not init_db():
        status = get_db_status()
        print("Cannot seed database — MongoDB is not connected.")
        print("Error:", status.get("error"))
        if status.get("hint"):
            print("Hint: ", status.get("hint"))
        return 1

    db = get_db()
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    settings = get_fare_settings()

    admin_email = os.getenv("DEMO_ADMIN_EMAIL", "admin@autoride.local").strip().lower()
    admin_pw, admin_gen = _resolve_password("DEMO_ADMIN_PASSWORD")

    police_email = os.getenv("DEMO_POLICE_EMAIL", "police@autoride.local").strip().lower()
    police_pw, police_gen = _resolve_password("DEMO_POLICE_PASSWORD")

    psg_email = os.getenv("DEMO_PASSENGER_EMAIL", "passenger@autoride.local").strip().lower()
    psg_pw, psg_gen = _resolve_password("DEMO_PASSENGER_PASSWORD")

    drv_email = os.getenv("DEMO_DRIVER_EMAIL", "driver@autoride.local").strip().lower()
    drv_pw, drv_gen = _resolve_password("DEMO_DRIVER_PASSWORD")

    printed = []

    admin_user, created = _ensure_user(
        db, email=admin_email, password=admin_pw, name="Inspector R. Nair (Admin)",
        phone="9800000001", role="admin",
        extra={"badge_id": "ADM-2026-0001", "department": "Traffic Police HQ", "designation": "System Administrator"},
    )
    if created:
        printed.append(("Admin", admin_email, admin_pw, admin_gen))

    police_user, created = _ensure_user(
        db, email=police_email, password=police_pw, name="SI Kavya Menon",
        phone="9800000002", role="police",
        extra={"badge_id": "POL-2026-0102", "department": "City Traffic Control", "designation": "Sub-Inspector"},
    )
    if created:
        printed.append(("Traffic Police", police_email, police_pw, police_gen))

    psg_user, created = _ensure_user(
        db, email=psg_email, password=psg_pw, name="Ananya Sharma",
        phone="9811112233", role="passenger",
    )
    if created:
        printed.append(("Passenger", psg_email, psg_pw, psg_gen))

    drv_user, created = _ensure_user(
        db, email=drv_email, password=drv_pw, name="Rajesh Kumar",
        phone="9822223344", role="driver",
    )
    if created:
        printed.append(("Driver (Approved)", drv_email, drv_pw, drv_gen))

    drv2_pw = f"Demo#{secrets.token_hex(4)}"
    drv2_user, created2 = _ensure_user(
        db, email="driver.pending@autoride.local", password=drv2_pw, name="Suresh Babu",
        phone="9833334455", role="driver",
    )
    if created2:
        printed.append(("Driver (Pending)", "driver.pending@autoride.local", drv2_pw, True))

    # Passenger profile
    psg = db.passengers.find_one({"user_id": str(psg_user["_id"])})
    if not psg:
        psg = {
            "passenger_id": "PSG-2026-DEMO01",
            "user_id": str(psg_user["_id"]),
            "name": psg_user["name"],
            "phone": psg_user["phone"],
            "email": psg_user["email"],
            "address": "MG Road, Bengaluru",
            "photo_path": None,
            "created_at": now,
            "updated_at": now,
        }
        db.passengers.insert_one(psg)

    # Approved Driver profile
    drv = db.drivers.find_one({"user_id": str(drv_user["_id"])})
    if not drv:
        drv = {
            "driver_id": "DRV-2026-DEMO01",
            "user_id": str(drv_user["_id"]),
            "name": drv_user["name"],
            "phone": drv_user["phone"],
            "email": drv_user["email"],
            "address": "Indiranagar 2nd Stage, Bengaluru",
            "license_number": "KA03-2019-0044123",
            "photo_path": None,
            "license_doc_path": None,
            "verification_status": "Approved",
            "verification_note": "Verified manually during demo seed.",
            "verification_history": [
                {"status": "Pending", "note": "Submitted", "by": "self", "at": (now_dt - timedelta(days=10)).isoformat()},
                {"status": "Approved", "note": "Documents reviewed", "by": police_email, "at": (now_dt - timedelta(days=9)).isoformat()},
            ],
            "is_online": True,
            "availability_status": "Available",
            "location_sharing_enabled": True,
            "current_location": {"lat": 12.9716, "lng": 77.5946, "updated_at": now},
            "rating_avg": 4.7,
            "rating_count": 2,
            "created_at": (now_dt - timedelta(days=10)).isoformat(),
            "updated_at": now,
        }
        db.drivers.insert_one(drv)

    # Pending Driver profile
    drv2 = db.drivers.find_one({"user_id": str(drv2_user["_id"])})
    if not drv2:
        drv2 = {
            "driver_id": "DRV-2026-DEMO02",
            "user_id": str(drv2_user["_id"]),
            "name": drv2_user["name"],
            "phone": drv2_user["phone"],
            "email": drv2_user["email"],
            "address": "Jayanagar 4th Block, Bengaluru",
            "license_number": "KA05-2021-0098871",
            "photo_path": None,
            "license_doc_path": None,
            "verification_status": "Pending",
            "verification_note": "Awaiting Traffic Police review.",
            "verification_history": [
                {"status": "Pending", "note": "Submitted", "by": "self", "at": (now_dt - timedelta(days=1)).isoformat()},
            ],
            "is_online": False,
            "availability_status": "Busy",
            "location_sharing_enabled": False,
            "current_location": None,
            "rating_avg": 0.0,
            "rating_count": 0,
            "created_at": (now_dt - timedelta(days=1)).isoformat(),
            "updated_at": now,
        }
        db.drivers.insert_one(drv2)

    # Vehicles
    if not db.vehicles.find_one({"registration_number": "KA-01-AR-4821"}):
        db.vehicles.insert_one({
            "vehicle_id": "VEH-2026-DEMO01",
            "driver_id": drv["driver_id"],
            "driver_user_id": drv["user_id"],
            "driver_name": drv["name"],
            "registration_number": "KA-01-AR-4821",
            "model": "Bajaj RE Compact CNG",
            "vehicle_type": "Auto-Rickshaw (CNG)",
            "permit_details": "City Contract Carriage Permit #CC-44821",
            "permit_expiry": (now_dt + timedelta(days=190)).date().isoformat(),
            "insurance_expiry": (now_dt + timedelta(days=14)).date().isoformat(),  # Expiring soon warning
            "fitness_expiry": (now_dt + timedelta(days=120)).date().isoformat(),
            "pollution_expiry": (now_dt + timedelta(days=80)).date().isoformat(),
            "documents": {},
            "verification_status": "Approved",
            "verification_note": "Approved — note upcoming insurance renewal.",
            "verification_history": [
                {"status": "Approved", "note": "Initial demo approval", "by": police_email, "at": (now_dt - timedelta(days=8)).isoformat()}
            ],
            "created_at": (now_dt - timedelta(days=9)).isoformat(),
            "updated_at": now,
        })

    if not db.vehicles.find_one({"registration_number": "KA-05-AR-9104"}):
        db.vehicles.insert_one({
            "vehicle_id": "VEH-2026-DEMO02",
            "driver_id": drv2["driver_id"],
            "driver_user_id": drv2["user_id"],
            "driver_name": drv2["name"],
            "registration_number": "KA-05-AR-9104",
            "model": "TVS King Deluxe",
            "vehicle_type": "Auto-Rickshaw (Petrol/LPG)",
            "permit_details": "Zone B Permit #ZB-9104",
            "permit_expiry": (now_dt + timedelta(days=240)).date().isoformat(),
            "insurance_expiry": (now_dt - timedelta(days=5)).date().isoformat(),  # Expired warning demo
            "fitness_expiry": (now_dt + timedelta(days=45)).date().isoformat(),
            "pollution_expiry": (now_dt + timedelta(days=18)).date().isoformat(),
            "documents": {},
            "verification_status": "Pending",
            "verification_note": "Pending review — insurance expiry warning flagged.",
            "verification_history": [
                {"status": "Pending", "note": "Submitted for review", "by": drv2["email"], "at": now}
            ],
            "created_at": (now_dt - timedelta(days=1)).isoformat(),
            "updated_at": now,
        })

    # Sample bookings (completed, requested, cancelled, flagged fare anomaly)
    if db.bookings.count_documents({}) == 0:
        b1_bd = calculate_fare_breakdown(4.2, settings=settings)
        b1_ts = (now_dt - timedelta(days=3)).isoformat()
        db.bookings.insert_one({
            "booking_id": "BK-2026-DEMO01",
            "passenger_id": psg["passenger_id"],
            "passenger_user_id": psg["user_id"],
            "passenger_name": psg["name"],
            "passenger_phone": psg["phone"],
            "driver_id": drv["driver_id"],
            "driver_user_id": drv["user_id"],
            "driver_name": drv["name"],
            "driver_phone": drv["phone"],
            "vehicle_id": "VEH-2026-DEMO01",
            "vehicle_registration": "KA-01-AR-4821",
            "vehicle_model": "Bajaj RE Compact CNG",
            "pickup": "MG Road Metro Station",
            "destination": "Indiranagar 100ft Road",
            "pickup_coords": {"lat": 12.9756, "lng": 77.6066},
            "drop_coords": {"lat": 12.9784, "lng": 77.6408},
            "route_source": "haversine_estimate",
            "route_geometry": [[12.9756, 77.6066], [12.9784, 77.6408]],
            "duration_min": 14,
            "distance_km": 4.2,
            "fare_breakdown": b1_bd,
            "estimated_fare": b1_bd["estimated_fare"],
            "final_fare": b1_bd["estimated_fare"],
            "payment_status": "Paid (Demo)",
            "payment_ref": "PAY-2026-DEMO01",
            "status": "Completed",
            "status_history": [
                {"status": "Requested", "by": psg_email, "note": "Requested", "at": b1_ts},
                {"status": "Accepted", "by": drv_email, "note": "Accepted", "at": b1_ts},
                {"status": "Ride Started", "by": drv_email, "note": "Started", "at": b1_ts},
                {"status": "Completed", "by": drv_email, "note": "Completed smoothly", "at": b1_ts},
            ],
            "rejected_by": [],
            "fare_anomaly": {"is_flagged": False, "difference": 0.0, "difference_percent": 0.0, "reason": None},
            "investigation_status": "None",
            "investigation_remarks": "",
            "feedback_submitted": True,
            "passenger_rating": 5,
            "created_at": b1_ts,
            "completed_at": b1_ts,
            "updated_at": b1_ts,
        })
        db.payments.insert_one({
            "payment_ref": "PAY-2026-DEMO01",
            "booking_id": "BK-2026-DEMO01",
            "passenger_id": psg["passenger_id"],
            "passenger_name": psg["name"],
            "driver_id": drv["driver_id"],
            "driver_name": drv["name"],
            "amount": b1_bd["estimated_fare"],
            "currency": "INR",
            "method": "Demo UPI",
            "status": "Success",
            "demo_mode": True,
            "demo_notice": "Simulated prepaid transaction for hackathon demonstration only.",
            "receipt_number": "RCPT-PAY-2026-DEMO01",
            "pickup": "MG Road Metro Station",
            "destination": "Indiranagar 100ft Road",
            "created_at": b1_ts,
            "updated_at": b1_ts,
        })
        db.feedback.insert_one({
            "feedback_id": "FDB-2026-DEMO01",
            "booking_id": "BK-2026-DEMO01",
            "passenger_id": psg["passenger_id"],
            "passenger_name": psg["name"],
            "driver_id": drv["driver_id"],
            "driver_name": drv["name"],
            "rating": 5,
            "comment": "Polite driver, clean CNG auto, transparent fare!",
            "created_at": b1_ts,
        })

        # Second ride with fare difference flagged for manual review
        b2_bd = calculate_fare_breakdown(6.0, settings=settings)
        b2_ts = (now_dt - timedelta(days=1)).isoformat()
        db.bookings.insert_one({
            "booking_id": "BK-2026-DEMO02",
            "passenger_id": psg["passenger_id"],
            "passenger_user_id": psg["user_id"],
            "passenger_name": psg["name"],
            "passenger_phone": psg["phone"],
            "driver_id": drv["driver_id"],
            "driver_user_id": drv["user_id"],
            "driver_name": drv["name"],
            "driver_phone": drv["phone"],
            "vehicle_id": "VEH-2026-DEMO01",
            "vehicle_registration": "KA-01-AR-4821",
            "pickup": "Majestic Bus Stand",
            "destination": "Koramangala Sony Signal",
            "pickup_coords": {"lat": 12.9767, "lng": 77.5713},
            "drop_coords": {"lat": 12.9352, "lng": 77.6245},
            "route_source": "haversine_estimate",
            "route_geometry": [[12.9767, 77.5713], [12.9352, 77.6245]],
            "duration_min": 22,
            "distance_km": 6.0,
            "fare_breakdown": b2_bd,
            "estimated_fare": b2_bd["estimated_fare"],
            "final_fare": round(b2_bd["estimated_fare"] + 65.0, 2),
            "payment_status": "Unpaid",
            "payment_ref": None,
            "status": "Completed",
            "status_history": [
                {"status": "Requested", "by": psg_email, "note": "Requested", "at": b2_ts},
                {"status": "Accepted", "by": drv_email, "note": "Accepted", "at": b2_ts},
                {"status": "Completed", "by": drv_email, "note": "Heavy detour due to roadblock", "at": b2_ts},
            ],
            "rejected_by": [],
            "fare_anomaly": {
                "is_flagged": True,
                "difference": 65.0,
                "difference_percent": round(65.0 / b2_bd["estimated_fare"] * 100, 2),
                "reason": "Recorded fare differs from estimate by +65.00 INR. Marked for manual review only.",
            },
            "investigation_status": "Flagged for Review",
            "investigation_remarks": "Awaiting route verification with traffic camera log.",
            "feedback_submitted": False,
            "created_at": b2_ts,
            "completed_at": b2_ts,
            "updated_at": b2_ts,
        })

        # Open pending ride request
        b3_bd = calculate_fare_breakdown(3.5, settings=settings)
        db.bookings.insert_one({
            "booking_id": "BK-2026-DEMO03",
            "passenger_id": psg["passenger_id"],
            "passenger_user_id": psg["user_id"],
            "passenger_name": psg["name"],
            "passenger_phone": psg["phone"],
            "driver_id": None,
            "driver_user_id": None,
            "driver_name": None,
            "driver_phone": None,
            "vehicle_id": None,
            "vehicle_registration": None,
            "pickup": "Cubbon Park Gate 2",
            "destination": "Brigade Road Junction",
            "pickup_coords": {"lat": 12.9763, "lng": 77.5929},
            "drop_coords": {"lat": 12.9718, "lng": 77.6070},
            "route_source": "haversine_estimate",
            "route_geometry": [[12.9763, 77.5929], [12.9718, 77.6070]],
            "duration_min": 11,
            "distance_km": 3.5,
            "fare_breakdown": b3_bd,
            "estimated_fare": b3_bd["estimated_fare"],
            "final_fare": None,
            "payment_status": "Unpaid",
            "payment_ref": None,
            "status": "Requested",
            "status_history": [{"status": "Requested", "by": psg_email, "note": "Requested", "at": now}],
            "rejected_by": [],
            "fare_anomaly": {"is_flagged": False, "difference": 0.0, "difference_percent": 0.0, "reason": None},
            "investigation_status": "None",
            "investigation_remarks": "",
            "feedback_submitted": False,
            "created_at": now,
            "updated_at": now,
        })

    if db.complaints.count_documents({}) == 0:
        db.complaints.insert_one({
            "complaint_id": "CMP-2026-DEMO01",
            "passenger_id": psg["passenger_id"],
            "passenger_user_id": psg["user_id"],
            "passenger_name": psg["name"],
            "passenger_phone": psg["phone"],
            "passenger_email": psg["email"],
            "booking_id": "BK-2026-DEMO02",
            "driver_id": drv["driver_id"],
            "driver_user_id": drv["user_id"],
            "driver_name": drv["name"],
            "vehicle_registration": "KA-01-AR-4821",
            "category": "Overcharging",
            "description": "Final amount requested was INR 65 above the estimated demo fare after a detour.",
            "evidence_path": None,
            "status": "Under Review",
            "assigned_to": police_email,
            "official_response": "Ticket assigned for route verification. Driver statement requested.",
            "resolution_details": "",
            "status_history": [
                {"status": "Open", "by": psg_email, "note": "Submitted", "at": (now_dt - timedelta(hours=18)).isoformat()},
                {"status": "Under Review", "by": police_email, "note": "Assigned for manual review", "at": (now_dt - timedelta(hours=6)).isoformat()},
            ],
            "created_at": (now_dt - timedelta(hours=18)).isoformat(),
            "updated_at": (now_dt - timedelta(hours=6)).isoformat(),
        })

    db.audit_logs.insert_one({
        "audit_id": generate_id("AUD"),
        "actor_user_id": "system",
        "actor_email": "seed.py",
        "actor_role": "system",
        "action": "seed_demo_data",
        "entity_type": "database",
        "entity_id": db.name,
        "details": {"created_accounts": len(printed)},
        "created_at": now,
    })

    print("AutoRide Hub seed completed successfully.")
    if printed:
        print("\nCreated demo accounts (save these locally; passwords are NOT hardcoded):")
        for role_label, email, pw, generated in printed:
            tag = " [generated]" if generated else " [from .env]"
            print(f"  - {role_label:18s} | {email:30s} | {pw}{tag}")
    else:
        print("All demo accounts already existed; nothing overwritten.")
    return 0


if __name__ == "__main__":
    raise SystemExit(seed())
