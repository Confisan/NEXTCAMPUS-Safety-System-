"""SQLite database layer for SafeLink · Campus Out (BITM)."""

import os
import sqlite3
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "safelink.db")

INITIAL_STUDENTS = [
    ("STU001", "Sanjana B", "23ECE056", "ECE", "5th Sem", "3rd Year", "PICO-001", "+91 98450 11201", "+91 94480 21201", "Hosteller"),
    ("STU002", "Aarav Kulkarni", "23CSE014", "CSE", "5th Sem", "3rd Year", "PICO-002", "+91 98450 11202", "+91 94480 21202", "Hosteller"),
    ("STU003", "Divya Patil", "23EEE029", "EEE", "5th Sem", "3rd Year", "PICO-003", "+91 98450 11203", "+91 94480 21203", "Day Scholar"),
    ("STU004", "Rohan Deshmukh", "23MECH041", "MECH", "5th Sem", "3rd Year", "PICO-004", "+91 98450 11204", "+91 94480 21204", "Hosteller"),
    ("STU005", "Keerthana R", "23ECE019", "ECE", "5th Sem", "3rd Year", "PICO-005", "+91 98450 11205", "+91 94480 21205", "Hosteller"),
    ("STU006", "Nikhil Gowda", "23CSE072", "CSE", "5th Sem", "3rd Year", "PICO-006", "+91 98450 11206", "+91 94480 21206", "Day Scholar"),
    ("STU007", "Sneha Reddy", "23CIVIL008", "CIVIL", "5th Sem", "3rd Year", "PICO-007", "+91 98450 11207", "+91 94480 21207", "Hosteller"),
    ("STU008", "Vikram Joshi", "23EEE052", "EEE", "5th Sem", "3rd Year", "PICO-008", "+91 98450 11208", "+91 94480 21208", "Hosteller"),
    ("STU009", "Ananya Sharma", "23CSE033", "CSE", "5th Sem", "3rd Year", "PICO-009", "+91 98450 11209", "+91 94480 21209", "Hosteller"),
    ("STU010", "Karthik Nair", "23MECH017", "MECH", "5th Sem", "3rd Year", "PICO-010", "+91 98450 11210", "+91 94480 21210", "Day Scholar"),
    ("STU011", "Nidhi", "23CSE045", "CSE", "5th Sem", "3rd Year", "PICO-011", "+91 98450 11211", "+91 94480 21211", "Hosteller"),
    ("STU012", "Ameena", "23ECE062", "ECE", "5th Sem", "3rd Year", "PICO-012", "+91 98450 11212", "+91 94480 21212", "Hosteller"),
    ("STU013", "Shoain", "23EEE038", "EEE", "5th Sem", "3rd Year", "PICO-013", "+91 98450 11213", "+91 94480 21213", "Day Scholar"),
    ("STU014", "Owais", "23CSE081", "CSE", "5th Sem", "3rd Year", "PICO-014", "+91 98450 11214", "+91 94480 21214", "Hosteller"),
    ("STU015", "Yusuf", "23MECH054", "MECH", "5th Sem", "3rd Year", "PICO-015", "+91 98450 11215", "+91 94480 21215", "Day Scholar"),
    ("STU016", "Vishnu", "23ECE074", "ECE", "5th Sem", "3rd Year", "PICO-016", "+91 98450 11216", "+91 94480 21216", "Hosteller"),
    ("STU017", "Sohail", "23CIVIL021", "CIVIL", "5th Sem", "3rd Year", "PICO-017", "+91 98450 11217", "+91 94480 21217", "Hosteller"),
]


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS config (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS students (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                roll TEXT UNIQUE NOT NULL,
                dept TEXT NOT NULL,
                sem TEXT NOT NULL DEFAULT '5th Sem',
                year TEXT NOT NULL DEFAULT '3rd Year',
                pico TEXT NOT NULL,
                phone TEXT NOT NULL,
                parent_phone TEXT NOT NULL DEFAULT '',
                residency TEXT NOT NULL,
                room_info TEXT NOT NULL DEFAULT 'Block A · Room 101 · Bed 1'
            );

            CREATE TABLE IF NOT EXISTS sos_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id TEXT NOT NULL,
                building_id TEXT,
                building_name TEXT,
                lat REAL,
                lon REAL,
                has_gps INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'ACTIVE',
                duplicates INTEGER NOT NULL DEFAULT 0,
                rssi TEXT,
                snr TEXT,
                simulated INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS campus_out (
                id TEXT PRIMARY KEY,
                student_id TEXT NOT NULL,
                token TEXT UNIQUE,
                reason TEXT,
                destination TEXT,
                out_time TEXT,
                in_time TEXT,
                status TEXT NOT NULL DEFAULT 'PENDING',
                warden_remarks TEXT,
                created_at TEXT NOT NULL
            );
            """
        )

        # Seed real BITM campus centre (from Google Maps @15.1667929,76.8502669)
        conn.execute(
            "INSERT OR IGNORE INTO config (key, value) VALUES ('centre_lat', '15.166793')"
        )
        conn.execute(
            "INSERT OR IGNORE INTO config (key, value) VALUES ('centre_lon', '76.850267')"
        )
        # Upgrade old placeholders if present
        conn.execute(
            "UPDATE config SET value = '15.166793' WHERE key = 'centre_lat' AND value IN ('15.1397', '15.168415')"
        )
        conn.execute(
            "UPDATE config SET value = '76.850267' WHERE key = 'centre_lon' AND value IN ('76.9187', '76.850446')"
        )

        # Migrate existing students table if sem/year/parent_phone columns are missing
        cols = {r[1] for r in conn.execute("PRAGMA table_info(students)").fetchall()}
        if "sem" not in cols:
            conn.execute("ALTER TABLE students ADD COLUMN sem TEXT NOT NULL DEFAULT '5th Sem'")
        if "year" not in cols:
            conn.execute("ALTER TABLE students ADD COLUMN year TEXT NOT NULL DEFAULT '3rd Year'")
        if "parent_phone" not in cols:
            conn.execute("ALTER TABLE students ADD COLUMN parent_phone TEXT NOT NULL DEFAULT ''")
        if "room_info" not in cols:
            conn.execute("ALTER TABLE students ADD COLUMN room_info TEXT NOT NULL DEFAULT 'Block A · Room 101 · Bed 1'")

        # Seed / sync initial students
        conn.executemany(
            """INSERT OR IGNORE INTO students
               (id, name, roll, dept, sem, year, pico, phone, parent_phone, residency, room_info)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Block A · Room 101 · Bed 1')""",
            INITIAL_STUDENTS,
        )
        # Backfill parent_phone for existing rows if blank
        for row in INITIAL_STUDENTS:
            conn.execute(
                "UPDATE students SET sem=?, year=?, parent_phone=? WHERE id=? AND parent_phone=''",
                (row[4], row[5], row[8], row[0]),
            )

        # Seed initial Campus Out checkout entries if empty
        co_count = conn.execute("SELECT COUNT(*) FROM campus_out").fetchone()[0]
        if co_count == 0:
            now = datetime.now()
            t_out = (now - timedelta(minutes=35)).strftime("%Y-%m-%d %H:%M")
            t_now = now.strftime("%Y-%m-%d %H:%M")
            conn.executemany(
                """
                INSERT INTO campus_out
                (id, student_id, token, reason, destination, out_time, in_time, status, warden_remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        "CO-101",
                        "STU001",
                        "CO-7F4A9B",
                        "Medical Checkup",
                        "VIMS Hospital, Ballari",
                        None,
                        None,
                        "APPROVED",
                        "Approved by Warden",
                        t_now,
                    ),
                    (
                        "CO-102",
                        "STU002",
                        "CO-3D8E21",
                        "Project Components",
                        "SP Circle Electronics Market",
                        t_out,
                        None,
                        "OUT",
                        "Parent informed",
                        t_now,
                    ),
                    (
                        "CO-103",
                        "STU005",
                        None,
                        "Home Visit (Weekend)",
                        "Hosapete",
                        None,
                        None,
                        "PENDING",
                        "",
                        t_now,
                    ),
                ],
            )
        conn.commit()
