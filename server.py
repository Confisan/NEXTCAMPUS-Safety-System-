"""Flask Full-Stack Backend for SafeLink · Campus Out (BITM)."""

import os
import random
import secrets
from datetime import datetime
from flask import Flask, jsonify, request, send_from_directory, session
from db import get_conn, init_db

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__, static_folder=BASE_DIR, static_url_path="")
app.secret_key = os.environ.get("NEXTCAMPUS_SECRET", "nextcampus-bitm-admin-secret-2026")
ADMIN_EMAIL = "nextcampus@gmail.com"
ADMIN_PASSWORD = "12345"
PENDING_HUB_CMDS = []

CAMPUS_BUILDINGS = [
    {"id": "main", "name": "Main Block", "x": 360, "y": 310, "w": 150, "h": 72},
    {"id": "library", "name": "Central Library", "x": 220, "y": 210, "w": 115, "h": 72},
    {"id": "cblock", "name": "C Block (ECE/CSE)", "x": 380, "y": 195, "w": 135, "h": 78},
    {"id": "eblock", "name": "E Block (EEE/Mech)", "x": 565, "y": 245, "w": 145, "h": 76},
    {"id": "audi", "name": "Auditorium", "x": 565, "y": 135, "w": 130, "h": 74},
    {"id": "hostel-n", "name": "Boys Hostel", "x": 160, "y": 55, "w": 165, "h": 64},
    {"id": "hostel-s", "name": "Girls Hostel", "x": 550, "y": 55, "w": 165, "h": 64},
    {"id": "cafeteria", "name": "Cafeteria", "x": 365, "y": 95, "w": 96, "h": 56},
    {"id": "health", "name": "Health Centre", "x": 745, "y": 255, "w": 92, "h": 60},
]


def now_str():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def now_short():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def mint_token():
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "CO-" + "".join(secrets.choice(alphabet) for _ in range(6))


def get_centre(conn):
    rows = conn.execute("SELECT key, value FROM config WHERE key IN ('centre_lat', 'centre_lon')").fetchall()
    cfg = {r["key"]: float(r["value"]) for r in rows}
    return {"lat": cfg.get("centre_lat", 15.166793), "lon": cfg.get("centre_lon", 76.850267)}


def building_to_latlon(b, centre):
    cx = b["x"] + b["w"] / 2
    cy = b["y"] + b["h"] / 2
    d_lat = ((240 - cy) / 400.0) * 0.0028
    d_lon = ((cx - 460) / 700.0) * 0.0036
    return round(centre["lat"] + d_lat, 6), round(centre["lon"] + d_lon, 6)


def fetch_state():
    with get_conn() as conn:
        centre = get_centre(conn)
        students = [dict(r) for r in conn.execute("SELECT * FROM students ORDER BY id").fetchall()]
        active_row = conn.execute(
            """
            SELECT a.*, s.name AS student_name, s.roll, s.dept, s.sem, s.year, s.pico, s.phone, s.parent_phone, s.residency, s.room_info
            FROM sos_alerts a
            JOIN students s ON s.id = a.student_id
            WHERE a.status IN ('ACTIVE', 'ACK')
            ORDER BY a.id DESC LIMIT 1
            """
        ).fetchone()
        history = [
            dict(r)
            for r in conn.execute(
                """
                SELECT a.*, s.name AS student_name, s.roll, s.pico
                FROM sos_alerts a
                JOIN students s ON s.id = a.student_id
                ORDER BY a.id DESC LIMIT 12
                """
            ).fetchall()
        ]
        passes = [
            dict(r)
            for r in conn.execute(
                """
                SELECT c.*, s.name AS student_name, s.roll, s.dept, s.phone, s.pico
                FROM campus_out c
                JOIN students s ON s.id = c.student_id
                ORDER BY c.created_at DESC, c.id DESC
                """
            ).fetchall()
        ]
    return {
        "centre": centre,
        "students": students,
        "active_sos": dict(active_row) if active_row else None,
        "sos_history": history,
        "campus_out": passes,
    }


@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/api/state", methods=["GET"])
def api_state():
    return jsonify(fetch_state())


@app.route("/api/config/centre", methods=["POST"])
def api_set_centre():
    data = request.get_json(force=True) or {}
    try:
        lat = float(data["lat"])
        lon = float(data["lon"])
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Invalid lat/lon"}), 400

    with get_conn() as conn:
        conn.execute("INSERT OR REPLACE INTO config (key, value) VALUES ('centre_lat', ?)", (str(lat),))
        conn.execute("INSERT OR REPLACE INTO config (key, value) VALUES ('centre_lon', ?)", (str(lon),))
        conn.commit()
    return jsonify({"centre": {"lat": lat, "lon": lon}, "state": fetch_state()})


@app.route("/api/students", methods=["POST"])
def api_add_student():
    d = request.get_json(force=True) or {}
    name = (d.get("name") or "").strip()
    roll = (d.get("roll") or "").strip().upper()
    dept = (d.get("dept") or "ECE").strip().upper()
    sem = (d.get("sem") or "5th Sem").strip()
    year = (d.get("year") or "3rd Year").strip()
    pico = (d.get("pico") or "").strip().upper()
    phone = (d.get("phone") or "").strip()
    parent_phone = (d.get("parent_phone") or "").strip()
    residency = (d.get("residency") or "Hosteller").strip()
    if not name or not roll:
        return jsonify({"error": "Name and Roll Number are required"}), 400

    with get_conn() as conn:
        if conn.execute("SELECT 1 FROM students WHERE UPPER(roll) = ?", (roll,)).fetchone():
            return jsonify({"error": f'Duplicate roll number "{roll}" is blocked.'}), 409
        count = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
        stu_id = f"STU{count + 1:03d}"
        while conn.execute("SELECT 1 FROM students WHERE id = ?", (stu_id,)).fetchone():
            count += 1
            stu_id = f"STU{count + 1:03d}"
        if not pico:
            pico = f"PICO-{count + 1:03d}"
        conn.execute(
            """INSERT INTO students
               (id, name, roll, dept, sem, year, pico, phone, parent_phone, residency)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (stu_id, name, roll, dept, sem, year, pico, phone, parent_phone, residency),
        )
        conn.commit()
    return jsonify({"id": stu_id, "state": fetch_state()}), 201


@app.route("/api/students/<stu_id>", methods=["PUT"])
def api_edit_student(stu_id):
    d = request.get_json(force=True) or {}
    name = (d.get("name") or "").strip()
    roll = (d.get("roll") or "").strip().upper()
    dept = (d.get("dept") or "ECE").strip().upper()
    sem = (d.get("sem") or "5th Sem").strip()
    year = (d.get("year") or "3rd Year").strip()
    pico = (d.get("pico") or "").strip().upper()
    phone = (d.get("phone") or "").strip()
    parent_phone = (d.get("parent_phone") or "").strip()
    residency = (d.get("residency") or "Hosteller").strip()
    if not name or not roll:
        return jsonify({"error": "Name and Roll Number are required"}), 400

    with get_conn() as conn:
        if conn.execute(
            "SELECT 1 FROM students WHERE UPPER(roll) = ? AND id != ?", (roll, stu_id)
        ).fetchone():
            return jsonify({"error": f'Duplicate roll number "{roll}" is blocked.'}), 409
        conn.execute(
            """UPDATE students
               SET name=?, roll=?, dept=?, sem=?, year=?, pico=?, phone=?, parent_phone=?, residency=?
               WHERE id=?""",
            (name, roll, dept, sem, year, pico, phone, parent_phone, residency, stu_id),
        )
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/students/<stu_id>/room", methods=["POST"])
def api_update_room(stu_id):
    d = request.get_json(force=True) or {}
    room_info = (d.get("room_info") or "").strip()
    if not room_info:
        return jsonify({"error": "Room & Bed info is required"}), 400
    with get_conn() as conn:
        conn.execute("UPDATE students SET room_info = ? WHERE id = ?", (room_info, stu_id))
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/sos/simulate", methods=["POST"])
def api_sos_simulate():
    d = request.get_json(silent=True) or {}
    with_gps = bool(d.get("with_gps", True))
    double_press = bool(d.get("double_press", False))
    pico_override = (d.get("pico") or "").strip().upper()
    ts = now_str()

    with get_conn() as conn:
        centre = get_centre(conn)
        if pico_override:
            stu = conn.execute("SELECT * FROM students WHERE UPPER(pico) = ?", (pico_override,)).fetchone()
            stu = dict(stu) if stu else None
        else:
            students = [dict(r) for r in conn.execute("SELECT * FROM students").fetchall()]
            stu = random.choice(students)

        if not stu:
            return jsonify({"error": "Student not found"}), 404

        existing = conn.execute(
            "SELECT * FROM sos_alerts WHERE student_id = ? AND status IN ('ACTIVE', 'ACK') ORDER BY id DESC LIMIT 1",
            (stu["id"],),
        ).fetchone()

        # Double press = cancel false alarm!
        if double_press or (existing and existing["status"] == "ACTIVE" and pico_override):
            if existing:
                conn.execute(
                    "UPDATE sos_alerts SET status = 'CANCELLED', updated_at = ? WHERE id = ?",
                    (ts, existing["id"]),
                )
                conn.commit()
                return jsonify({"cancelled": True, "student_name": stu["name"], "state": fetch_state()})
            return jsonify({"cancelled": False, "message": "No active SOS to cancel", "state": fetch_state()})

        if existing:
            conn.execute(
                "UPDATE sos_alerts SET duplicates = duplicates + 1, updated_at = ? WHERE id = ?",
                (ts, existing["id"]),
            )
            conn.commit()
            return jsonify({"duplicate": True, "state": fetch_state()})

        b = random.choice(CAMPUS_BUILDINGS)
        lat, lon = building_to_latlon(b, centre) if with_gps else (None, None)
        rssi = f"-{72 + random.randint(0, 24)} dBm"
        snr = f"+{4 + random.random() * 6:.1f} dB"

        conn.execute(
            """
            INSERT INTO sos_alerts
            (student_id, building_id, building_name, lat, lon, has_gps, status, duplicates, rssi, snr, simulated, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, 1, ?, ?)
            """,
            (stu["id"], b["id"], b["name"], lat, lon, 1 if with_gps else 0, rssi, snr, ts, ts),
        )
        conn.commit()
    return jsonify({"duplicate": False, "cancelled": False, "state": fetch_state()}), 201


@app.route("/api/sos/ingest", methods=["POST"])
def api_sos_ingest():
    """Real hardware endpoint for Raspberry Pi Pico Control Hub JSON / CSV packets."""
    d = request.get_json(force=True) or {}
    evt = (d.get("evt") or "sos").strip().lower()
    node_id = (d.get("pico") or d.get("id") or "").strip().upper()
    ts = now_str()

    with get_conn() as conn:
        stu = conn.execute(
            "SELECT * FROM students WHERE UPPER(pico) = ? OR UPPER(id) = ? OR UPPER(roll) = ?",
            (node_id, node_id, node_id),
        ).fetchone()
        if not stu:
            return jsonify({"error": f"Unknown Node/Pico ID: {node_id}"}), 404

        existing = conn.execute(
            "SELECT * FROM sos_alerts WHERE student_id = ? AND status IN ('ACTIVE', 'ACK') ORDER BY id DESC LIMIT 1",
            (stu["id"],),
        ).fetchone()

        # Physical ACK button pressed on Control Hub (GP6) -> mark ACK on dashboard
        if evt == "ack_pressed":
            if existing and existing["status"] == "ACTIVE":
                conn.execute(
                    "UPDATE sos_alerts SET status = 'ACK', updated_at = ? WHERE id = ?",
                    (ts, existing["id"]),
                )
                conn.commit()
            return jsonify({"acked": True, "state": fetch_state()})

        fix_val = d.get("fix")
        has_gps = bool(d.get("has_gps", False)) or (fix_val in (1, 2, "1", "2"))
        lat = float(d["lat"]) if has_gps and d.get("lat") is not None else None
        lon = float(d["lon"]) if has_gps and d.get("lon") is not None else None
        rssi = f"{d['rssi']} dBm" if isinstance(d.get("rssi"), (int, float)) else str(d.get("rssi", "-80 dBm"))
        snr = f"+{d['snr']} dB" if isinstance(d.get("snr"), (int, float)) else str(d.get("snr", "+5.0 dB"))
        press_count = int(d.get("press_count", 1))
        action = (d.get("action") or "").strip().upper()
        source = "Live GPS Fix" if fix_val == 1 else ("Last Known GPS" if fix_val == 2 else str(d.get("source") or "LoRa Hardware"))

        if press_count >= 2 or action == "CANCEL":
            if existing:
                conn.execute(
                    "UPDATE sos_alerts SET status = 'CANCELLED', updated_at = ? WHERE id = ?",
                    (ts, existing["id"]),
                )
                conn.commit()
            return jsonify({"cancelled": True, "student_name": stu["name"], "state": fetch_state()})

        if existing:
            conn.execute(
                "UPDATE sos_alerts SET duplicates = duplicates + 1, updated_at = ? WHERE id = ?",
                (ts, existing["id"]),
            )
            conn.commit()
            return jsonify({"duplicate": True, "state": fetch_state()})

        conn.execute(
            """
            INSERT INTO sos_alerts
            (student_id, building_id, building_name, lat, lon, has_gps, status, duplicates, rssi, snr, simulated, created_at, updated_at)
            VALUES (?, 'gps', ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, 0, ?, ?)
            """,
            (stu["id"], source, lat, lon, 1 if has_gps else 0, rssi, snr, ts, ts),
        )
        conn.commit()
    return jsonify({"duplicate": False, "cancelled": False, "state": fetch_state()}), 201


@app.route("/api/hub/commands", methods=["GET"])
def api_hub_commands():
    """Serial bridge polls this to send 'ACK' to the Control Hub over USB."""
    cmds = list(PENDING_HUB_CMDS)
    PENDING_HUB_CMDS.clear()
    return jsonify({"cmds": cmds})


@app.route("/api/sos/<int:alert_id>/ack", methods=["POST"])
def api_sos_ack(alert_id):
    with get_conn() as conn:
        conn.execute(
            "UPDATE sos_alerts SET status = 'ACK', updated_at = ? WHERE id = ? AND status = 'ACTIVE'",
            (now_str(), alert_id),
        )
        conn.commit()
    PENDING_HUB_CMDS.append("ACK")
    return jsonify({"state": fetch_state()})


@app.route("/api/sos/<int:alert_id>/resolve", methods=["POST"])
def api_sos_resolve(alert_id):
    with get_conn() as conn:
        conn.execute(
            "UPDATE sos_alerts SET status = 'RESOLVED', updated_at = ? WHERE id = ?",
            (now_str(), alert_id),
        )
        conn.commit()
    return jsonify({"state": fetch_state()})


# ----------------- Campus Out (Single-Screen Checkout & Scanner) -----------------

@app.route("/api/student/checkout-create", methods=["POST"])
def api_student_checkout_create():
    """Student enters reason on /student -> auto-records time & generates unique QR pass."""
    d = request.get_json(force=True) or {}
    student_id = (d.get("student_id") or "").strip()
    reason = (d.get("reason") or "").strip()
    if not student_id or not reason:
        return jsonify({"error": "Student and reason are required"}), 400

    with get_conn() as conn:
        stu = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
        if not stu:
            return jsonify({"error": "Student not found"}), 404
        cnt = conn.execute("SELECT COUNT(*) FROM campus_out").fetchone()[0] + 101
        pass_id = f"CO-{cnt}"
        while conn.execute("SELECT 1 FROM campus_out WHERE id = ?", (pass_id,)).fetchone():
            cnt += 1
            pass_id = f"CO-{cnt}"
        token = mint_token()
        created = now_short()
        qr_payload = f"NEXTCAMPUS:CO:{pass_id}:{stu['roll']}"
        conn.execute(
            """
            INSERT INTO campus_out
            (id, student_id, token, reason, destination, out_time, in_time, status, warden_remarks, created_at)
            VALUES (?, ?, ?, ?, ?, NULL, NULL, 'PENDING_GATE', 'Awaiting Guard Scan', ?)
            """,
            (pass_id, stu["id"], token, reason, reason, created),
        )
        conn.commit()
    return jsonify({"id": pass_id, "qr_payload": qr_payload, "created_at": created, "state": fetch_state()}), 201


@app.route("/api/checkout/lookup", methods=["POST"])
def api_checkout_lookup():
    """Guard scans NEXTCAMPUS:CO:<PASS_ID>:<USN> or USN -> returns student + pending pass."""
    d = request.get_json(force=True) or {}
    raw = (d.get("query") or "").strip().upper()
    pass_id = None
    usn = raw
    if raw.startswith("NEXTCAMPUS:CO:") or raw.startswith("NEXTCAMPUS:ID:"):
        parts = raw.split(":")
        pass_id = parts[2] if raw.startswith("NEXTCAMPUS:CO:") and len(parts) > 2 else None
        usn = parts[3] if len(parts) > 3 else (parts[2] if len(parts) > 2 else "")
    elif raw.startswith("NEXTCAMPUS:USN:"):
        usn = raw.replace("NEXTCAMPUS:USN:", "", 1).strip()

    if not usn and not pass_id:
        return jsonify({"error": "Empty QR / USN"}), 400

    with get_conn() as conn:
        stu = None
        pending_pass = None
        if pass_id:
            row = conn.execute("SELECT * FROM campus_out WHERE UPPER(id) = ?", (pass_id,)).fetchone()
            if row:
                pending_pass = dict(row)
                stu = conn.execute("SELECT * FROM students WHERE id = ?", (row["student_id"],)).fetchone()
        if not stu and usn:
            stu = conn.execute(
                "SELECT * FROM students WHERE UPPER(roll) = ? OR UPPER(id) = ?", (usn, usn)
            ).fetchone()
        if not stu:
            return jsonify({"error": f'No student found for "{raw}"'}), 404
        if not pending_pass:
            row = conn.execute(
                "SELECT * FROM campus_out WHERE student_id = ? AND status = 'PENDING_GATE' ORDER BY created_at DESC LIMIT 1",
                (stu["id"],),
            ).fetchone()
            pending_pass = dict(row) if row else None
        return jsonify({"student": dict(stu), "pass": pending_pass})


@app.route("/api/guard/grant", methods=["POST"])
def api_guard_grant():
    """Guard clicks Grant Permission -> marks student OUT with automatic Out Time."""
    d = request.get_json(force=True) or {}
    pass_id = (d.get("pass_id") or "").strip()
    student_id = (d.get("student_id") or "").strip()
    reason = (d.get("reason") or "Campus Out").strip()
    out_time = now_short()

    with get_conn() as conn:
        if pass_id:
            conn.execute(
                "UPDATE campus_out SET status = 'OUT', out_time = ?, warden_remarks = 'Granted by Guard' WHERE id = ?",
                (out_time, pass_id),
            )
        elif student_id:
            cnt = conn.execute("SELECT COUNT(*) FROM campus_out").fetchone()[0] + 101
            new_id = f"CO-{cnt}"
            while conn.execute("SELECT 1 FROM campus_out WHERE id = ?", (new_id,)).fetchone():
                cnt += 1
                new_id = f"CO-{cnt}"
            conn.execute(
                """
                INSERT INTO campus_out
                (id, student_id, token, reason, destination, out_time, in_time, status, warden_remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, NULL, 'OUT', 'Granted by Guard', ?)
                """,
                (new_id, student_id, mint_token(), reason, reason, out_time, out_time),
            )
        else:
            return jsonify({"error": "pass_id or student_id required"}), 400
        conn.commit()
    return jsonify({"out_time": out_time, "state": fetch_state()})


@app.route("/api/checkout/scan-out", methods=["POST"])
def api_checkout_scan_out():
    """Scan student USN QR + enter reason -> automatically records Out Time & marks OUT."""
    d = request.get_json(force=True) or {}
    raw = (d.get("query") or "").strip().upper()
    if raw.startswith("NEXTCAMPUS:USN:"):
        raw = raw.replace("NEXTCAMPUS:USN:", "", 1).strip()
    reason = (d.get("reason") or "").strip()
    if not raw or not reason:
        return jsonify({"error": "Student USN QR and Reason are required"}), 400

    with get_conn() as conn:
        stu = conn.execute(
            "SELECT * FROM students WHERE UPPER(roll) = ? OR UPPER(id) = ?", (raw, raw)
        ).fetchone()
        if not stu:
            return jsonify({"error": f'Student not found for "{raw}"'}), 404

        cnt = conn.execute("SELECT COUNT(*) FROM campus_out").fetchone()[0] + 101
        pass_id = f"CO-{cnt}"
        while conn.execute("SELECT 1 FROM campus_out WHERE id = ?", (pass_id,)).fetchone():
            cnt += 1
            pass_id = f"CO-{cnt}"
        token = mint_token()
        out_time = now_short()
        conn.execute(
            """
            INSERT INTO campus_out
            (id, student_id, token, reason, destination, out_time, in_time, status, warden_remarks, created_at)
            VALUES (?, ?, ?, ?, ?, ?, NULL, 'OUT', 'Gate QR Verified', ?)
            """,
            (pass_id, stu["id"], token, reason, reason, out_time, out_time),
        )
        conn.commit()
    return jsonify({"id": pass_id, "out_time": out_time, "state": fetch_state()}), 201


@app.route("/api/guard/deny", methods=["POST"])
def api_guard_deny():
    """Guard clicks Deny -> logs REJECTED checkout attempt."""
    d = request.get_json(force=True) or {}
    student_id = (d.get("student_id") or "").strip()
    reason = (d.get("reason") or "Denied at Gate").strip()
    ts = now_short()
    if not student_id:
        return jsonify({"error": "student_id required"}), 400
    with get_conn() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM campus_out").fetchone()[0] + 101
        new_id = f"CO-{cnt}"
        while conn.execute("SELECT 1 FROM campus_out WHERE id = ?", (new_id,)).fetchone():
            cnt += 1
            new_id = f"CO-{cnt}"
        conn.execute(
            """
            INSERT INTO campus_out
            (id, student_id, token, reason, destination, out_time, in_time, status, warden_remarks, created_at)
            VALUES (?, ?, ?, ?, ?, NULL, NULL, 'REJECTED', 'Denied by Guard/Admin', ?)
            """,
            (new_id, student_id, mint_token(), reason, reason, ts),
        )
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/campus-out/request", methods=["POST"])
def api_co_request():
    d = request.get_json(force=True) or {}
    student_id = (d.get("student_id") or "").strip()
    reason = (d.get("reason") or "").strip()
    destination = (d.get("destination") or "").strip()
    auto_approve = bool(d.get("auto_approve", False))
    if not student_id or not reason:
        return jsonify({"error": "Student and reason are required"}), 400

    with get_conn() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM campus_out").fetchone()[0] + 101
        pass_id = f"CO-{cnt}"
        while conn.execute("SELECT 1 FROM campus_out WHERE id = ?", (pass_id,)).fetchone():
            cnt += 1
            pass_id = f"CO-{cnt}"
        status = "APPROVED" if auto_approve else "PENDING"
        token = mint_token() if auto_approve else None
        remarks = "Approved by Warden" if auto_approve else ""
        conn.execute(
            """
            INSERT INTO campus_out
            (id, student_id, token, reason, destination, out_time, in_time, status, warden_remarks, created_at)
            VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
            """,
            (pass_id, student_id, token, reason, destination, status, remarks, now_short()),
        )
        conn.commit()
    return jsonify({"id": pass_id, "token": token, "state": fetch_state()}), 201


@app.route("/api/campus-out/<pass_id>/approve", methods=["POST"])
def api_co_approve(pass_id):
    d = request.get_json(silent=True) or {}
    remarks = (d.get("remarks") or "Approved by Warden").strip()
    token = mint_token()
    with get_conn() as conn:
        conn.execute(
            "UPDATE campus_out SET status = 'APPROVED', token = ?, warden_remarks = ? WHERE id = ?",
            (token, remarks, pass_id),
        )
        conn.commit()
    return jsonify({"token": token, "state": fetch_state()})


@app.route("/api/campus-out/<pass_id>/reject", methods=["POST"])
def api_co_reject(pass_id):
    d = request.get_json(silent=True) or {}
    remarks = (d.get("remarks") or "Rejected by Warden").strip()
    with get_conn() as conn:
        conn.execute(
            "UPDATE campus_out SET status = 'REJECTED', warden_remarks = ? WHERE id = ?",
            (remarks, pass_id),
        )
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/campus-out/scan", methods=["POST"])
def api_co_scan():
    """Warden/Gate scanner lookup by token (CO-XXXXXX), student ID (STU001), or roll number."""
    d = request.get_json(force=True) or {}
    q = (d.get("query") or "").strip().upper()
    if not q:
        return jsonify({"result": "INVALID", "message": "Empty scan query"}), 400

    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT c.*, s.name AS student_name, s.roll, s.dept, s.phone, s.pico
            FROM campus_out c
            JOIN students s ON s.id = c.student_id
            WHERE UPPER(COALESCE(c.token, '')) = ?
               OR UPPER(s.id) = ?
               OR UPPER(s.roll) = ?
            ORDER BY CASE c.status
                WHEN 'APPROVED' THEN 1
                WHEN 'OUT' THEN 2
                WHEN 'PENDING' THEN 3
                ELSE 4 END, c.created_at DESC
            LIMIT 1
            """,
            (q, q, q),
        ).fetchone()
        if not row:
            # Check if student exists even without a pass
            stu = conn.execute(
                "SELECT * FROM students WHERE UPPER(id) = ? OR UPPER(roll) = ?", (q, q)
            ).fetchone()
            if stu:
                return jsonify(
                    {
                        "result": "NO_PASS",
                        "message": f"{stu['name']} ({stu['roll']}) has no active pass. Create & approve one first.",
                        "student": dict(stu),
                    }
                )
            return jsonify({"result": "INVALID", "message": f'No student or pass found for "{q}".'})

        pass_obj = dict(row)
        return jsonify({"result": pass_obj["status"], "pass": pass_obj})


@app.route("/api/campus-out/<pass_id>/checkout", methods=["POST"])
def api_co_checkout(pass_id):
    """After warden scans an APPROVED student, record reason, destination, out_time, and optional in_time (or None)."""
    d = request.get_json(force=True) or {}
    reason = (d.get("reason") or "").strip()
    destination = (d.get("destination") or "").strip()
    out_time = (d.get("out_time") or now_short()).strip()
    raw_in = d.get("in_time")
    in_time = raw_in.strip() if isinstance(raw_in, str) and raw_in.strip() and raw_in.strip().lower() != "none" else None

    if not reason or not destination:
        return jsonify({"error": "Reason and destination are required to go out."}), 400

    with get_conn() as conn:
        row = conn.execute("SELECT status FROM campus_out WHERE id = ?", (pass_id,)).fetchone()
        if not row:
            return jsonify({"error": "Pass not found"}), 404
        if row["status"] != "APPROVED":
            return jsonify({"error": f"Pass cannot check out (current status: {row['status']})"}), 400

        conn.execute(
            """
            UPDATE campus_out
            SET reason = ?, destination = ?, out_time = ?, in_time = ?, status = 'OUT'
            WHERE id = ?
            """,
            (reason, destination, out_time, in_time, pass_id),
        )
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/campus-out/<pass_id>/return", methods=["POST"])
def api_co_return(pass_id):
    d = request.get_json(silent=True) or {}
    in_time = (d.get("in_time") or now_short()).strip()
    with get_conn() as conn:
        conn.execute(
            "UPDATE campus_out SET in_time = ?, status = 'RETURNED' WHERE id = ? AND status = 'OUT'",
            (in_time, pass_id),
        )
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/campus-out/<pass_id>/expire", methods=["POST"])
def api_co_expire(pass_id):
    with get_conn() as conn:
        conn.execute("UPDATE campus_out SET status = 'EXPIRED' WHERE id = ?", (pass_id,))
        conn.commit()
    return jsonify({"state": fetch_state()})


@app.route("/api/auth/me", methods=["GET"])
def api_auth_me():
    return jsonify({
        "authenticated": bool(session.get("admin_auth")),
        "email": session.get("admin_email") or "",
    })


@app.route("/api/login", methods=["POST"])
def api_login():
    d = request.get_json(force=True) or {}
    email = (d.get("email") or d.get("username") or "").strip().lower()
    password = d.get("password") or ""
    if email == ADMIN_EMAIL and password == ADMIN_PASSWORD:
        session["admin_auth"] = True
        session["admin_email"] = ADMIN_EMAIL
        return jsonify({"ok": True, "email": ADMIN_EMAIL})
    return jsonify({"error": "Invalid Gmail or password."}), 401


@app.route("/api/logout", methods=["POST"])
def api_logout():
    session.clear()
    return jsonify({"ok": True})


if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=5000, debug=False)
