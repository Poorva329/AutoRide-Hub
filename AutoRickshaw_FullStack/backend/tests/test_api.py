import io
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
import mongomock
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app
from database import set_test_db, clear_db
from utils.security import hash_password


def make_png_bytes():
    buf = io.BytesIO()
    img = Image.new("RGB", (20, 20), color=(26, 154, 155))
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf


class AutoRideHubApiTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.mock_client = mongomock.MongoClient()
        self.db = self.mock_client["autoride_test_db"]
        clear_db()
        set_test_db(self.db)
        self.app = create_app({
            "TESTING": True,
            "SECRET_KEY": "test-secret-key-not-for-prod",
            "UPLOAD_FOLDER": self.tmpdir.name,
            "ENABLE_EXTERNAL_ROUTING": False,
        })
        self.client = self.app.test_client()

        # Seed admin & police officer directly in test DB
        now = datetime.now(timezone.utc).isoformat()
        self.admin_email = "admin@test.local"
        self.admin_pw = "AdminPass#123"
        self.db.users.insert_one({
            "email": self.admin_email, "phone": "9000000001", "name": "Test Admin",
            "role": "admin", "password_hash": hash_password(self.admin_pw),
            "is_active": True, "token_version": 1, "created_at": now, "updated_at": now,
        })
        self.police_email = "police@test.local"
        self.police_pw = "PolicePass#123"
        self.db.users.insert_one({
            "email": self.police_email, "phone": "9000000002", "name": "Test Officer",
            "role": "police", "password_hash": hash_password(self.police_pw),
            "is_active": True, "token_version": 1, "created_at": now, "updated_at": now,
        })

    def tearDown(self):
        clear_db()
        self.tmpdir.cleanup()

    def auth_header(self, token):
        return {"Authorization": f"Bearer {token}"}

    def login(self, email, password, portal=None):
        payload = {"email": email, "password": password}
        if portal:
            payload["portal"] = portal
        return self.client.post("/api/auth/login", json=payload)

    def test_disconnected_db_returns_503_no_memory_fallback(self):
        clear_db()
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 503)
        self.assertFalse(res.get_json()["database"]["connected"])
        res2 = self.client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"})
        self.assertEqual(res2.status_code, 503)

    def test_full_end_to_end_flow(self):
        # 1. Health OK
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.get_json()["database"]["connected"])

        # 2. Register passenger + duplicate rejection
        r_psg = self.client.post("/api/auth/register/passenger", json={
            "name": "Priya Verma", "phone": "9812345678", "email": "priya@test.local", "password": "Password123!"
        })
        self.assertEqual(r_psg.status_code, 201)
        psg_token = r_psg.get_json()["token"]
        self.assertNotIn("password_hash", r_psg.get_json()["user"])

        dup = self.client.post("/api/auth/register/passenger", json={
            "name": "Dup", "phone": "9812345678", "email": "priya@test.local", "password": "Password123!"
        })
        self.assertEqual(dup.status_code, 409)

        # 3. Cross-portal login blocked
        bad_portal = self.login("priya@test.local", "Password123!", portal="police")
        self.assertEqual(bad_portal.status_code, 403)
        bad_pw = self.login("priya@test.local", "wrong", portal="passenger")
        self.assertEqual(bad_pw.status_code, 401)

        # 4. Register two drivers (with licence PNG on driver 1)
        r_d1 = self.client.post("/api/auth/register/driver", data={
            "name": "Ramesh Driver", "phone": "9822220001", "email": "ramesh@test.local",
            "address": "12 Gandhi Nagar, City", "license_number": "DL-01-2020-00111",
            "password": "Password123!",
            "license_document": (make_png_bytes(), "license.png"),
        }, content_type="multipart/form-data")
        self.assertEqual(r_d1.status_code, 201)
        d1_token = r_d1.get_json()["token"]
        d1_id = r_d1.get_json()["profile"]["driver_id"]
        lic_url = r_d1.get_json()["profile"]["license_doc_url"]
        self.assertIsNotNone(lic_url)

        r_d2 = self.client.post("/api/auth/register/driver", json={
            "name": "Vikram Driver", "phone": "9822220002", "email": "vikram@test.local",
            "address": "44 Station Road, City", "license_number": "DL-01-2021-00222",
            "password": "Password123!",
        })
        self.assertEqual(r_d2.status_code, 201)
        d2_token = r_d2.get_json()["token"]
        d2_id = r_d2.get_json()["profile"]["driver_id"]

        # 5. RBAC: passenger cannot view driver's licence document or police dashboard
        self.assertEqual(self.client.get(lic_url, headers=self.auth_header(psg_token)).status_code, 403)
        self.assertEqual(self.client.get("/api/police/dashboard", headers=self.auth_header(psg_token)).status_code, 403)
        self.assertEqual(self.client.get("/api/police/dashboard", headers=self.auth_header(d1_token)).status_code, 403)
        # Driver 1 can view own licence document
        self.assertEqual(self.client.get(lic_url, headers=self.auth_header(d1_token)).status_code, 200)

        # 6. Register vehicles (driver 1 has expiring soon insurance)
        soon = (datetime.now(timezone.utc) + timedelta(days=10)).date().isoformat()
        later = (datetime.now(timezone.utc) + timedelta(days=180)).date().isoformat()
        v1 = self.client.post("/api/vehicles", json={
            "registration_number": "KA-01-AA-1111", "model": "Bajaj RE",
            "vehicle_type": "Auto-Rickshaw", "permit_details": "P-100",
            "permit_expiry": later, "insurance_expiry": soon,
            "fitness_expiry": later, "pollution_expiry": later,
        }, headers=self.auth_header(d1_token))
        self.assertEqual(v1.status_code, 201)
        self.assertTrue(v1.get_json()["has_expiry_warning"])
        v1_id = v1.get_json()["vehicle_id"]

        v2 = self.client.post("/api/vehicles", json={
            "registration_number": "KA-01-BB-2222", "model": "TVS King",
            "permit_expiry": later, "insurance_expiry": later,
        }, headers=self.auth_header(d2_token))
        self.assertEqual(v2.status_code, 201)
        v2_id = v2.get_json()["vehicle_id"]

        # Duplicate vehicle rejected
        vdup = self.client.post("/api/vehicles", json={
            "registration_number": "KA-01-AA-1111", "model": "Dup",
            "permit_expiry": later, "insurance_expiry": later,
        }, headers=self.auth_header(d2_token))
        self.assertEqual(vdup.status_code, 409)

        # 7. Police login & verification
        pol_token = self.login(self.police_email, self.police_pw, portal="police").get_json()["token"]
        self.assertEqual(self.client.get(lic_url, headers=self.auth_header(pol_token)).status_code, 200)

        # Unapproved driver cannot accept rides yet
        bk_est = self.client.post("/api/bookings/estimate", json={
            "pickup_coords": {"lat": 12.9716, "lng": 77.5946},
            "drop_coords": {"lat": 12.9352, "lng": 77.6245},
            "is_night": False,
        }, headers=self.auth_header(psg_token))
        self.assertEqual(bk_est.status_code, 200)
        self.assertTrue(bk_est.get_json()["is_demo_rate"])

        bk = self.client.post("/api/bookings", json={
            "pickup": "MG Road", "destination": "Koramangala",
            "pickup_coords": {"lat": 12.9716, "lng": 77.5946},
            "drop_coords": {"lat": 12.9352, "lng": 77.6245},
            "is_night": False,
        }, headers=self.auth_header(psg_token))
        self.assertEqual(bk.status_code, 201)
        bk_id = bk.get_json()["booking_id"]
        est_fare = bk.get_json()["estimated_fare"]

        # Unapproved accept fails 403
        self.assertEqual(self.client.post(f"/api/bookings/{bk_id}/accept", headers=self.auth_header(d1_token)).status_code, 403)

        # Approve both drivers & vehicles
        for did in (d1_id, d2_id):
            res = self.client.put(f"/api/police/drivers/{did}/verify", json={"status": "Approved", "note": "OK"}, headers=self.auth_header(pol_token))
            self.assertEqual(res.status_code, 200)
        for vid in (v1_id, v2_id):
            res = self.client.put(f"/api/police/vehicles/{vid}/verify", json={"status": "Approved", "note": "OK"}, headers=self.auth_header(pol_token))
            self.assertEqual(res.status_code, 200)

        # 8. Driver sees masked passenger phone before accepting
        reqs = self.client.get("/api/driver/requests", headers=self.auth_header(d1_token)).get_json()
        self.assertEqual(reqs[0]["passenger_phone"], "Hidden until accepted")

        # 9. Toggle driver online + location sharing
        av = self.client.put("/api/driver/availability", json={
            "is_online": True, "availability_status": "Available",
            "location_sharing_enabled": True, "lat": 12.972, "lng": 77.595,
        }, headers=self.auth_header(d1_token))
        self.assertEqual(av.status_code, 200)

        # 10. Atomic double-accept guard!
        acc1 = self.client.post(f"/api/bookings/{bk_id}/accept", headers=self.auth_header(d1_token))
        self.assertEqual(acc1.status_code, 200)
        self.assertEqual(acc1.get_json()["passenger_phone"], "9812345678")
        acc2 = self.client.post(f"/api/bookings/{bk_id}/accept", headers=self.auth_header(d2_token))
        self.assertEqual(acc2.status_code, 409)

        # Feedback before completion blocked
        fb_early = self.client.post("/api/feedback", json={"booking_id": bk_id, "rating": 5}, headers=self.auth_header(psg_token))
        self.assertEqual(fb_early.status_code, 400)

        # 11. Progress booking statuses & record anomalous final fare to trigger flag
        self.assertEqual(self.client.put(f"/api/bookings/{bk_id}/status", json={"status": "Driver Arriving"}, headers=self.auth_header(d1_token)).status_code, 200)
        self.assertEqual(self.client.put(f"/api/bookings/{bk_id}/status", json={"status": "Ride Started"}, headers=self.auth_header(d1_token)).status_code, 200)
        comp = self.client.put(f"/api/bookings/{bk_id}/status", json={"status": "Completed", "final_fare": est_fare + 80}, headers=self.auth_header(d1_token))
        self.assertEqual(comp.status_code, 200)
        self.assertTrue(comp.get_json()["fare_anomaly"]["is_flagged"])

        # 12. Demo prepaid payments (Failed -> Success -> duplicate blocked)
        p_fail = self.client.post("/api/payments/demo-pay", json={"booking_id": bk_id, "outcome": "Failed", "method": "Demo UPI"}, headers=self.auth_header(psg_token))
        self.assertEqual(p_fail.status_code, 201)
        p_ok = self.client.post("/api/payments/demo-pay", json={"booking_id": bk_id, "outcome": "Success", "method": "Demo Card"}, headers=self.auth_header(psg_token))
        self.assertEqual(p_ok.status_code, 201)
        pref = p_ok.get_json()["payment_ref"]
        self.assertTrue(p_ok.get_json()["demo_mode"])
        self.assertEqual(self.client.get(f"/api/payments/{pref}/receipt", headers=self.auth_header(psg_token)).status_code, 200)
        self.assertEqual(self.client.post("/api/payments/demo-pay", json={"booking_id": bk_id, "outcome": "Success"}, headers=self.auth_header(psg_token)).status_code, 409)

        # 13. Feedback after completion works and updates driver rating
        fb = self.client.post("/api/feedback", json={"booking_id": bk_id, "rating": 4, "comment": "Good ride"}, headers=self.auth_header(psg_token))
        self.assertEqual(fb.status_code, 201)
        self.assertEqual(self.client.get("/api/driver/profile", headers=self.auth_header(d1_token)).get_json()["rating_avg"], 4.0)

        # 14. Complaint submission with evidence PNG + Police resolution
        cmp_res = self.client.post("/api/complaints", data={
            "booking_id": bk_id, "category": "Overcharging",
            "description": "Driver charged extra INR 80 above the initial estimate.",
            "evidence": (make_png_bytes(), "meter.png"),
        }, content_type="multipart/form-data", headers=self.auth_header(psg_token))
        self.assertEqual(cmp_res.status_code, 201)
        cmp_id = cmp_res.get_json()["complaint_id"]
        upd_cmp = self.client.put(f"/api/complaints/{cmp_id}", json={
            "status": "Resolved", "official_response": "Verified detour; warning issued.", "resolution_details": "Closed after review."
        }, headers=self.auth_header(pol_token))
        self.assertEqual(upd_cmp.status_code, 200)
        self.assertEqual(upd_cmp.get_json()["status"], "Resolved")

        # 15. Police dashboard, fare monitoring, reports (CSV & PDF)
        dash = self.client.get("/api/police/dashboard", headers=self.auth_header(pol_token)).get_json()
        self.assertEqual(dash["stats"]["total_bookings"], 1)
        self.assertEqual(dash["stats"]["resolved_complaints"], 1)
        self.assertEqual(dash["stats"]["flagged_fares"], 1)

        fm = self.client.get("/api/police/fare-monitoring?flagged=true", headers=self.auth_header(pol_token)).get_json()
        self.assertEqual(len(fm["records"]), 1)

        for rtype in ("drivers", "vehicles", "rides", "complaints", "fare_monitoring", "monthly_stats"):
            csv_r = self.client.get(f"/api/police/reports/{rtype}?format=csv", headers=self.auth_header(pol_token))
            self.assertEqual(csv_r.status_code, 200)
            self.assertIn("text/csv", csv_r.content_type)
            pdf_r = self.client.get(f"/api/police/reports/{rtype}?format=pdf", headers=self.auth_header(pol_token))
            self.assertEqual(pdf_r.status_code, 200)
            self.assertTrue(pdf_r.data.startswith(b"%PDF"))

        # 16. Driver earnings dashboard
        earn = self.client.get("/api/driver/earnings", headers=self.auth_header(d1_token)).get_json()
        self.assertEqual(earn["summary"]["total_completed_rides"], 1)
        self.assertEqual(earn["summary"]["total_collected_payments"], est_fare + 80)

        # 17. Admin officer creation & fare settings update & audit logs
        self.assertEqual(self.client.post("/api/police/admin/officers", json={
            "name": "Unauthorized Officer", "email": "u@test.local", "phone": "9000000099", "password": "Password123!"
        }, headers=self.auth_header(pol_token)).status_code, 403)
        adm_token = self.login(self.admin_email, self.admin_pw, portal="police").get_json()["token"]
        off = self.client.post("/api/police/admin/officers", json={
            "name": "New Officer", "email": "off2@test.local", "phone": "9000000099", "role": "police", "password": "Password123!"
        }, headers=self.auth_header(adm_token))
        self.assertEqual(off.status_code, 201)

        fs = self.client.put("/api/police/admin/fare-settings", json={"base_fare": 40, "per_km_rate": 18}, headers=self.auth_header(adm_token))
        self.assertEqual(fs.status_code, 200)
        self.assertEqual(fs.get_json()["base_fare"], 40.0)

        # 18. Logout invalidates token
        self.assertEqual(self.client.post("/api/auth/logout", headers=self.auth_header(psg_token)).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.auth_header(psg_token)).status_code, 401)

        # 19. Persistence across new Flask app instance sharing same DB
        app2 = create_app({"TESTING": True, "SECRET_KEY": "test-secret-key-not-for-prod", "UPLOAD_FOLDER": self.tmpdir.name})
        c2 = app2.test_client()
        adm2 = c2.post("/api/auth/login", json={"email": self.admin_email, "password": self.admin_pw}).get_json()["token"]
        logs = c2.get("/api/police/admin/audit-logs", headers=self.auth_header(adm2))
        self.assertEqual(logs.status_code, 200)
        self.assertGreater(len(logs.get_json()), 5)
        self.assertEqual(c2.get("/api/police/dashboard", headers=self.auth_header(adm2)).get_json()["stats"]["total_bookings"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
