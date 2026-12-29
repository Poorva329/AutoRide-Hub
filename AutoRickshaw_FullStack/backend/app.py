import os
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge
from config import Config
from database import init_db, get_db_status, DatabaseUnavailableError

from routes.auth import auth_bp
from routes.passenger import passenger_bp
from routes.driver import driver_bp
from routes.vehicle import vehicle_bp
from routes.booking import booking_bp
from routes.payment import payment_bp
from routes.complaint import complaint_bp
from routes.feedback import feedback_bp
from routes.notification import notification_bp
from routes.police import police_bp
from routes.uploads import uploads_bp


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
        allow_headers=["Content-Type", "Authorization"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    if not app.config.get("TESTING"):
        connected = init_db()
        if not connected:
            status = get_db_status()
            print("================================================================")
            print("[ERROR] MongoDB connection NOT established (no fallback active).")
            print(f"Reason: {status['error']}")
            if status.get("hint"):
                print(f"Hint:   {status['hint']}")
            print("================================================================")
        if app.config.get("SECRET_KEY_IS_EPHEMERAL"):
            print("[WARN] SECRET_KEY is not set in .env; using ephemeral key for this process.")

    for bp in (
        auth_bp,
        passenger_bp,
        driver_bp,
        vehicle_bp,
        booking_bp,
        payment_bp,
        complaint_bp,
        feedback_bp,
        notification_bp,
        police_bp,
        uploads_bp,
    ):
        app.register_blueprint(bp)

    @app.get("/api/health")
    def health():
        db_status = get_db_status()
        http_code = 200 if db_status["connected"] else 503
        return jsonify({
            "status": "ok" if db_status["connected"] else "database_error",
            "app": "AutoRide Hub API",
            "database": db_status,
        }), http_code

    @app.errorhandler(DatabaseUnavailableError)
    def handle_db_unavailable(err):
        status = get_db_status()
        return jsonify({
            "error": "Database connection unavailable. Please configure MongoDB Atlas in backend/.env.",
            "details": str(err),
            "hint": status.get("hint"),
            "database": status,
        }), 503

    @app.errorhandler(RequestEntityTooLarge)
    def handle_file_too_large(_err):
        return jsonify({"error": f"Uploaded file exceeds maximum allowed size ({app.config['MAX_UPLOAD_MB']} MB)."}), 413

    @app.errorhandler(HTTPException)
    def handle_http_exception(err):
        return jsonify({"error": err.description or err.name}), err.code

    @app.errorhandler(Exception)
    def handle_unexpected_error(err):
        app.logger.exception("Unhandled exception: %s", err)
        return jsonify({"error": "An unexpected server error occurred."}), 500

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=Config.PORT, debug=Config.DEBUG)
