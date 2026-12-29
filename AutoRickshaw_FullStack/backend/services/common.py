import math
import json
from datetime import datetime, date, timezone
from urllib.request import urlopen, Request
from urllib.error import URLError
from flask import current_app
from database import get_db, DEFAULT_FARE_SETTINGS
from utils.ids import generate_id, utc_now_iso


def get_fare_settings() -> dict:
    db = get_db()
    doc = db.fare_settings.find_one({"key": "default"})
    if not doc:
        doc = dict(DEFAULT_FARE_SETTINGS)
        doc["created_at"] = utc_now_iso()
        doc["updated_at"] = utc_now_iso()
        doc["updated_by"] = "system"
        db.fare_settings.insert_one(doc)
    return doc


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    # Approximate road factor of 1.25 for straight-line fallback
    return round(max(0.5, r * c * 1.25), 2)


def estimate_route(pickup_coords: dict | None, drop_coords: dict | None, fallback_km: float | None = None) -> dict:
    """Use OSRM public routing service if available; gracefully fall back to Haversine."""
    if (
        pickup_coords
        and drop_coords
        and pickup_coords.get("lat") is not None
        and pickup_coords.get("lng") is not None
        and drop_coords.get("lat") is not None
        and drop_coords.get("lng") is not None
    ):
        lat1, lon1 = float(pickup_coords["lat"]), float(pickup_coords["lng"])
        lat2, lon2 = float(drop_coords["lat"]), float(drop_coords["lng"])
        if current_app.config.get("ENABLE_EXTERNAL_ROUTING", True):
            try:
                base = current_app.config.get("OSRM_BASE_URL", "https://router.project-osrm.org")
                url = f"{base}/route/v1/driving/{lon1},{lat1};{lon2},{lat2}?overview=full&geometries=geojson"
                req = Request(url, headers={"User-Agent": "AutoRideHub-Hackathon/1.0"})
                with urlopen(req, timeout=4) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                routes = payload.get("routes") or []
                if routes:
                    r0 = routes[0]
                    dist_km = round(max(0.3, float(r0["distance"]) / 1000.0), 2)
                    dur_min = max(1, round(float(r0["duration"]) / 60.0))
                    coords = [
                        [c[1], c[0]] for c in (r0.get("geometry", {}).get("coordinates") or [])
                    ]
                    return {
                        "distance_km": dist_km,
                        "duration_min": dur_min,
                        "route_source": "osrm",
                        "route_geometry": coords,
                        "notice": None,
                    }
            except (URLError, TimeoutError, ValueError, OSError):
                pass
        dist_km = haversine_km(lat1, lon1, lat2, lon2)
        dur_min = max(2, round(dist_km * 3.2))
        return {
            "distance_km": dist_km,
            "duration_min": dur_min,
            "route_source": "haversine_estimate",
            "route_geometry": [[lat1, lon1], [lat2, lon2]],
            "notice": "External routing service unavailable; using estimated road-adjusted distance.",
        }

    km = round(max(0.5, float(fallback_km or 3.0)), 2)
    return {
        "distance_km": km,
        "duration_min": max(2, round(km * 3.2)),
        "route_source": "manual_distance",
        "route_geometry": [],
        "notice": "Select map pins for automatic routing, or review the manually entered distance.",
    }


def calculate_fare_breakdown(distance_km: float, settings: dict | None = None, is_night: bool = False) -> dict:
    s = settings or get_fare_settings()
    base = float(s.get("base_fare", 30.0))
    rate = float(s.get("per_km_rate", 15.0))
    minimum = float(s.get("minimum_fare", base))
    night_mult = float(s.get("night_multiplier", 1.25))

    km = round(max(0.1, float(distance_km)), 2)
    distance_charge = round(km * rate, 2)
    subtotal = round(max(minimum, base + distance_charge), 2)
    night_surcharge = round(subtotal * (night_mult - 1.0), 2) if is_night else 0.0
    total = round(subtotal + night_surcharge, 2)

    return {
        "distance_km": km,
        "base_fare": base,
        "per_km_rate": rate,
        "minimum_fare": minimum,
        "distance_charge": distance_charge,
        "subtotal": subtotal,
        "is_night_rate": bool(is_night),
        "night_multiplier": night_mult if is_night else 1.0,
        "night_surcharge": night_surcharge,
        "estimated_fare": total,
        "currency": s.get("currency", "INR"),
        "currency_symbol": s.get("currency_symbol", "₹"),
        "is_demo_rate": True,
        "disclaimer": s.get(
            "demo_disclaimer",
            "Demonstration fare rate only — not an officially approved government fare.",
        ),
    }


def log_audit(
    actor_user_id: str | None,
    actor_email: str | None,
    actor_role: str | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    details: dict | None = None,
) -> None:
    try:
        db = get_db()
        db.audit_logs.insert_one({
            "audit_id": generate_id("AUD"),
            "actor_user_id": actor_user_id or "system",
            "actor_email": actor_email or "system",
            "actor_role": actor_role or "system",
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "details": details or {},
            "created_at": utc_now_iso(),
        })
    except Exception:
        pass


def create_notification(
    user_id: str,
    ntype: str,
    title: str,
    message: str,
    related_id: str | None = None,
    severity: str = "info",
) -> dict:
    db = get_db()
    doc = {
        "notification_id": generate_id("NTF"),
        "user_id": str(user_id),
        "type": ntype,
        "title": title,
        "message": message,
        "related_id": related_id,
        "severity": severity,
        "is_read": False,
        "created_at": utc_now_iso(),
    }
    db.notifications.insert_one(doc)
    return doc


def notify_police_users(ntype: str, title: str, message: str, related_id: str | None = None, severity: str = "info") -> None:
    db = get_db()
    for user in db.users.find({"role": {"$in": ["police", "admin"]}, "is_active": True}, {"_id": 1}):
        create_notification(str(user["_id"]), ntype, title, message, related_id=related_id, severity=severity)


def _parse_iso_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")[:10]).date()
    except ValueError:
        return None


def compute_vehicle_expiry_warnings(vehicle: dict, warning_days: int = 30) -> list[dict]:
    today = date.today()
    fields = [
        ("permit_expiry", "Permit"),
        ("insurance_expiry", "Insurance"),
        ("fitness_expiry", "Fitness Certificate"),
        ("pollution_expiry", "Pollution Certificate (PUC)"),
    ]
    warnings = []
    for key, label in fields:
        raw = vehicle.get(key)
        d = _parse_iso_date(raw)
        if not d:
            warnings.append({
                "field": key,
                "label": label,
                "expiry_date": raw or None,
                "status": "missing",
                "days_remaining": None,
                "message": f"{label} expiry date is not recorded.",
            })
            continue
        days_left = (d - today).days
        if days_left < 0:
            warnings.append({
                "field": key,
                "label": label,
                "expiry_date": d.isoformat(),
                "status": "expired",
                "days_remaining": days_left,
                "message": f"{label} expiry warning: passed {abs(days_left)} day(s) ago. Authorised review required.",
            })
        elif days_left <= warning_days:
            warnings.append({
                "field": key,
                "label": label,
                "expiry_date": d.isoformat(),
                "status": "expiring_soon",
                "days_remaining": days_left,
                "message": f"{label} expires in {days_left} day(s) ({d.isoformat()}).",
            })
        else:
            warnings.append({
                "field": key,
                "label": label,
                "expiry_date": d.isoformat(),
                "status": "valid",
                "days_remaining": days_left,
                "message": f"{label} valid until {d.isoformat()}.",
            })
    return warnings


def enrich_vehicle(vehicle: dict, warning_days: int | None = None) -> dict:
    if warning_days is None:
        settings = get_fare_settings()
        warning_days = int(settings.get("auto_expiry_warning_days", 30))
    warnings = compute_vehicle_expiry_warnings(vehicle, warning_days=warning_days)
    has_expired = any(w["status"] == "expired" for w in warnings)
    has_expiring_soon = any(w["status"] == "expiring_soon" for w in warnings)
    has_missing = any(w["status"] == "missing" for w in warnings)
    v = dict(vehicle)
    v["id"] = str(v.pop("_id")) if "_id" in v else v.get("id")
    v["expiry_warnings"] = warnings
    v["has_expiry_warning"] = has_expired or has_expiring_soon
    v["has_expired_document"] = has_expired
    v["has_missing_document"] = has_missing
    v["document_status_note"] = (
        "Expiry warning — requires authorised review (not an automated legal violation)."
        if has_expired
        else ("Upcoming renewal warning." if has_expiring_soon else "No immediate expiry alerts.")
    )
    return v


def sync_driver_expiry_reminders(driver: dict) -> None:
    """Create non-duplicate daily reminder notifications for expiring/expired vehicle docs."""
    db = get_db()
    today_str = date.today().isoformat()
    settings = get_fare_settings()
    warning_days = int(settings.get("auto_expiry_warning_days", 30))
    vehicles = db.vehicles.find({"driver_id": driver["driver_id"]})
    for v in vehicles:
        warnings = compute_vehicle_expiry_warnings(v, warning_days=warning_days)
        for w in warnings:
            if w["status"] in ("expired", "expiring_soon"):
                dedupe_key = f"expiry:{v['vehicle_id']}:{w['field']}:{today_str}"
                exists = db.notifications.find_one({"user_id": driver["user_id"], "related_id": dedupe_key})
                if not exists:
                    create_notification(
                        driver["user_id"],
                        "document_expiry",
                        f"{w['label']} Warning ({v['registration_number']})",
                        w["message"],
                        related_id=dedupe_key,
                        severity="warning" if w["status"] == "expiring_soon" else "danger",
                    )


def compute_fare_anomaly(estimated_fare: float | None, final_fare: float | None, settings: dict | None = None) -> dict:
    if estimated_fare is None or final_fare is None:
        return {"is_flagged": False, "difference": 0.0, "difference_percent": 0.0, "reason": None}
    s = settings or get_fare_settings()
    est = float(estimated_fare)
    fin = float(final_fare)
    diff = round(fin - est, 2)
    pct = round((diff / est) * 100.0, 2) if est > 0 else 0.0
    threshold_pct = float(s.get("fare_anomaly_percent", 25.0))
    threshold_flat = float(s.get("fare_anomaly_flat", 30.0))
    flagged = (diff > threshold_flat and pct > threshold_pct) or (diff < -threshold_flat and abs(pct) > threshold_pct)
    reason = None
    if flagged:
        reason = (
            f"Recorded fare differs from estimate by {diff:+.2f} INR ({pct:+.1f}%). "
            "Marked for manual review only — not an automated accusation."
        )
    return {
        "is_flagged": flagged,
        "difference": diff,
        "difference_percent": pct,
        "reason": reason,
    }
