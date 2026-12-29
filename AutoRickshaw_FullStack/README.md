# AutoRide Hub — Auto-Rickshaw & Passenger Management System

A complete full-stack web application built for the **PS-06 College Hackathon**, connecting **Passengers**, **Auto-Rickshaw Drivers**, and **Traffic Police / Administrators** through a unified **React + Vite** frontend, **Python Flask** REST API, and **MongoDB Atlas** database.

---

## Key Features

### 1. Landing Page & Role-Based Authentication
- Responsive landing page with project overview, workflow steps, feature highlights, live MongoDB API status pill, and three dedicated portal entry points.
- Secure **PBKDF2-SHA256** password hashing (Werkzeug) and signed expiring tokens (`itsdangerous`) with server-side `token_version` revocation on logout or account deactivation.
- **Public registration** for Passengers and Auto Drivers.
- **Restricted login only** for Traffic Police / Admin (provisioned by an authorised admin or via `seed.py`).
- Strict portal isolation preventing cross-portal access or unauthorised API calls.

### 2. Passenger Portal (`/passenger`)
- **Profile & Security**: Edit profile, optional profile photo upload, password change, booking history.
- **Map-Based Auto Booking**: Interactive **Leaflet + OpenStreetMap** route map, browser GPS pickup button, OSRM routing with automatic Haversine fallback, available verified driver count, and unique Booking ID (`BK-YYYY-XXXXXX`).
- **Transparent Demo Fares**: Server-calculated fare breakdown using admin-configurable base rate, per-km rate, and optional night multiplier — clearly labelled as demonstration rates.
- **Simulated Prepaid Payments**: Demo UPI / Card / Wallet checkout, simulate Success or Failed transactions, printable receipts, and payment history (`demo_mode: true`).
- **Booking Tracking**: Stepper timeline (`Requested → Accepted → Driver Arriving → Ride Started → Completed / Cancelled`), cancellation with reason, and live GPS marker shown **only** when the driver enables location sharing.
- **Grievance Redressal**: All 7 required categories, optional Booking ID link, optional image evidence upload, live status & official Traffic Police response viewer.
- **Feedback & Ratings**: 5-star ratings restricted exclusively to completed unrated bookings; updates driver average ratings.

### 3. Auto Driver Portal (`/driver`)
- **Registration & Verification**: Unique Driver ID (`DRV-YYYY-XXXXXX`), profile photo and licence document upload, Pending / Approved / Rejected status & history. (No external govt. verification claimed.)
- **Vehicle Registration & Compliance**: Register/edit auto-rickshaws, document uploads, and automated **Permit, Insurance, Fitness & PUC expiry warnings** (clearly labelled as warnings requiring authorised review).
- **Availability & GPS Sharing**: Online/Offline toggle, Available/Busy status, optional GPS sharing toggle and manual GPS push.
- **Atomic Ride Request Management**: Pending requests mask passenger phone numbers until accepted. MongoDB atomic `find_one_and_update` guarantees two drivers can **never** accept the same booking.
- **Ride History & Status Control**: Advance rides through `Driver Arriving → Ride Started → Completed` (recording final fare) or cancel with mandatory reason.
- **Earnings Dashboard**: Recharts daily/monthly charts clearly distinguishing **Estimated Earnings** from **Collected Demo Payments**.
- **Notifications**: In-app alerts for new requests, cancellations, complaints, verification decisions, and daily document expiry reminders.

### 4. Traffic Police / Admin Portal (`/police`)
- **Command Dashboard**: Real-time MongoDB KPI cards + **5 interactive Recharts charts** (Daily Bookings, Monthly Bookings, Complaint Categories, Driver Verification Status, Ride Status Distribution).
- **Driver Verification Queue**: Search by name/ID/licence, inspect uploaded documents via authenticated endpoints, Approve or Reject with mandatory reason, full verification history.
- **Vehicle Verification Queue**: Search registration numbers, inspect uploaded docs and expiry warnings, Approve or Reject.
- **Ride Monitoring**: Search, date range & status filters, detail modal with cancellation details and optional shared GPS map.
- **Fare Monitoring & Overcharging Review**: Compare estimated vs recorded final fares, automatically flag unusual differences for **manual investigation only** (never automated accusations), record officer remarks.
- **Complaint Management**: Search, filter by category/status, inspect photo evidence, assign & update status with official passenger-visible responses.
- **Reports & Analytics Exports**: Preview and download **CSV** or **PDF** for Drivers, Vehicles, Rides, Complaints, Fare Monitoring, and Monthly Statistics.
- **Admin Management**: Manage user accounts (activate/deactivate), create authorised Police/Admin accounts (`admin` role only), configure demonstration fare rates, and review **Audit Logs**.

---

## Technology Stack

| Layer | Technologies |
|-------|-------------|
| Frontend | React 18, Vite 6, React Router DOM, Leaflet + OpenStreetMap, Recharts, Lucide Icons |
| Backend | Python Flask 3.1, Flask-CORS, Werkzeug, itsdangerous, fpdf2, Pillow |
| Database | MongoDB Atlas via PyMongo (11 indexed collections; **no silent memory fallback**) |

---

## Folder Structure

```text
AutoRickshaw_FullStack/
├── backend/
│   ├── app.py                # Flask app factory, CORS, health & error handlers
│   ├── config.py             # Env loader + credential-safe MongoDB URI diagnostics
│   ├── database.py           # Strict MongoDB Atlas connector, 11 collections & indexes
│   ├── seed.py               # Idempotent demo account & sample data seeding CLI
│   ├── requirements.txt
│   ├── .env.example          # Placeholder environment config
│   ├── routes/               # auth, passenger, driver, vehicle, booking, payment,
│   │                         # complaint, feedback, notification, police, uploads
│   ├── services/             # common (routing, fares, expiry, audit), reports (CSV/PDF)
│   ├── utils/                # ids, security (hashing, tokens, RBAC, safe uploads)
│   ├── tests/test_api.py     # Automated end-to-end API test suite
│   └── uploads/              # Protected user/document uploads (gitignored)
└── frontend/
    ├── index.html
    ├── vite.config.js
    ├── package.json
    ├── .env.example
    └── src/
        ├── main.jsx
        ├── App.jsx           # Router & role-based ProtectedRoute guards
        ├── api.js            # Auth-aware REST client & file downloader
        ├── style.css         # Navy/Teal responsive design system
        ├── context/AuthContext.jsx
        ├── components/       # PortalLayout, MapWidget, NotificationsPanel, UI, ChangePasswordCard
        └── pages/
            ├── LandingPage.jsx
            ├── AuthPages.jsx
            ├── passenger/PassengerPortal.jsx
            ├── driver/DriverPortal.jsx
            └── police/PolicePortal.jsx
```

---

## MongoDB Atlas Collections (11)
1. `users` (unique `email`)
2. `passengers` (unique `user_id`, `passenger_id`)
3. `drivers` (unique `user_id`, `driver_id`, `license_number`)
4. `vehicles` (unique `vehicle_id`, `registration_number`)
5. `bookings` (unique `booking_id`)
6. `payments` (unique `payment_ref`)
7. `complaints` (unique `complaint_id`)
8. `feedback` (unique `feedback_id`, `booking_id`)
9. `notifications` (unique `notification_id`)
10. `fare_settings` (singleton `key: "default"`)
11. `audit_logs` (unique `audit_id`)

---

## Setup & Installation (Windows PowerShell)

### 1. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env` and set your **MongoDB Atlas** connection string:

```env
MONGO_URI=mongodb+srv://YOUR_USER:URL_ENCODED_PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority
DB_NAME=autorickshaw_hub
SECRET_KEY=replace-with-a-long-random-secret
```

> **Important MongoDB URI tips:**
> - Remove any `<` or `>` placeholder brackets around your password.
> - URL-encode special characters in your password (e.g., replace `@` with `%40`, `:` with `%3A`).
> - Ensure your current IP address is allowlisted in **MongoDB Atlas → Network Access**.
> - Never commit `.env` to GitHub.
> - The backend accepts both `MONGO_URI` and `MONGODB_URI`.

### 2. Backend Setup & Run
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python seed.py          # Optional: seeds demo accounts & sample records
python app.py
```
Backend runs on `http://127.0.0.1:5000` (health check: `http://127.0.0.1:5000/api/health`).

### 3. Frontend Setup & Run
In a second terminal:
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
Open `http://localhost:5173`.

---

## Demo Account Creation

Run `python seed.py` inside `backend/` after MongoDB Atlas is connected.  
- If you set `DEMO_ADMIN_PASSWORD`, `DEMO_POLICE_PASSWORD`, `DEMO_PASSENGER_PASSWORD`, `DEMO_DRIVER_PASSWORD` in `backend/.env`, `seed.py` uses them.
- Otherwise, `seed.py` generates strong random demo passwords and prints them once in your terminal (no insecure hardcoded passwords in source code).

Default seeded emails:
- **Admin**: `admin@autoride.local`
- **Traffic Police**: `police@autoride.local`
- **Passenger**: `passenger@autoride.local`
- **Driver (Approved)**: `driver@autoride.local`
- **Driver (Pending Review)**: `driver.pending@autoride.local`

---

## Automated Testing

Run the end-to-end backend test suite (uses isolated `mongomock` strictly inside `tests/` — production code never falls back to memory):
```powershell
cd backend
.\venv\Scripts\python.exe tests\test_api.py
```

Build the frontend for production verification:
```powershell
cd frontend
npm.cmd run build
```

---

## Important Disclaimers
- **Demo Fare Rates**: Base/per-km rates and night multiplier are configurable by Traffic Police/Admin for demonstration only — not officially approved government fares.
- **Simulated Payments**: Prepaid transactions are simulated (`demo_mode: true`) without charging real money.
- **Verification**: Driver licence and vehicle reviews are performed manually by authorised Traffic Police portal users; no external government database verification is claimed.
- **Legacy starter files**: `backend/db.js` and `backend/package.json` from the original folder were preserved untouched and are not used by the Flask backend.
