"""The local queue (SQLite): every scan is saved here before it is sent, so nothing is lost while offline."""

import hashlib
import re
import sqlite3
import threading
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

ALLOWED = re.compile(r"^[A-Za-z0-9_.:-]+$")
KEEP_SENT_DAYS = 30


@dataclass(frozen=True)
class Scan:
    """One scan as the device recorded it. `time` is the device clock time (naive, device time zone)."""

    device_code: str
    user_id: str
    time: datetime
    punch: str | None = None
    verify: str | None = None

    @property
    def stamp(self):
        return self.time.strftime("%Y%m%d%H%M%S")

    @property
    def device_time(self):
        return self.time.strftime("%Y-%m-%d %H:%M:%S")


def _safe_key(raw, prefix, limit=64):
    if len(raw) <= limit and ALLOWED.match(raw):
        return raw
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:40]
    return f"{prefix[:20]}-{digest}"


def observation_key(scan):
    """Stable key for the same scan, so reading it again (restart, recovery) never makes a second record."""
    return _safe_key(f"{scan.device_code}-{scan.user_id}-{scan.stamp}", scan.device_code)


def event_key(scan):
    return _safe_key(f"{scan.user_id}-{scan.stamp}", "ev")


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, path):
        self._lock = threading.Lock()
        self._db = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.executescript(
            """
            CREATE TABLE IF NOT EXISTS punches (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              observation_key TEXT NOT NULL UNIQUE,
              event_key TEXT NOT NULL,
              device_code TEXT NOT NULL,
              device_user_id TEXT NOT NULL,
              device_time TEXT NOT NULL,
              punch_code TEXT,
              verify_mode TEXT,
              status TEXT NOT NULL DEFAULT 'PENDING',
              attempts INTEGER NOT NULL DEFAULT 0,
              result TEXT,
              reason TEXT,
              created_at TEXT NOT NULL,
              sent_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_punches_status ON punches(status, id);
            CREATE TABLE IF NOT EXISTS device_state (
              device_code TEXT PRIMARY KEY,
              last_seen_time TEXT
            );
            """
        )

    def close(self):
        with self._lock:
            self._db.close()

    def add_scans(self, scans):
        """Queue scans; returns (added, skipped). A scan already in the queue is skipped."""
        added = 0
        with self._lock:
            self._db.execute("BEGIN")
            try:
                for scan in scans:
                    cur = self._db.execute(
                        """INSERT OR IGNORE INTO punches
                           (observation_key, event_key, device_code, device_user_id, device_time,
                            punch_code, verify_mode, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                        (
                            observation_key(scan),
                            event_key(scan),
                            scan.device_code,
                            scan.user_id,
                            scan.device_time,
                            scan.punch,
                            scan.verify,
                            _now(),
                        ),
                    )
                    added += cur.rowcount
                self._db.execute("COMMIT")
            except Exception:
                self._db.execute("ROLLBACK")
                raise
        return added, len(scans) - added

    def pending(self, limit):
        with self._lock:
            rows = self._db.execute(
                "SELECT * FROM punches WHERE status = 'PENDING' ORDER BY id LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]

    def apply_results(self, results):
        """Server answers per record: ACCEPTED / ALREADY_STORED are done, INVALID is kept as failed, RETRY waits."""
        with self._lock:
            self._db.execute("BEGIN")
            for r in results:
                status = r.get("status")
                key = r.get("observationKey")
                if status in ("ACCEPTED", "ALREADY_STORED"):
                    self._db.execute(
                        "UPDATE punches SET status='SENT', result=?, reason=NULL, sent_at=?, attempts=attempts+1"
                        " WHERE observation_key=?",
                        (r.get("result") or status, _now(), key),
                    )
                elif status == "INVALID":
                    self._db.execute(
                        "UPDATE punches SET status='FAILED', reason=?, attempts=attempts+1 WHERE observation_key=?",
                        (r.get("reason"), key),
                    )
                else:
                    self._db.execute(
                        "UPDATE punches SET reason=?, attempts=attempts+1 WHERE observation_key=?",
                        (r.get("reason") or "Retry later.", key),
                    )
            self._db.execute("COMMIT")

    def counts(self):
        with self._lock:
            rows = self._db.execute("SELECT status, COUNT(*) AS n FROM punches GROUP BY status").fetchall()
        found = {r["status"]: r["n"] for r in rows}
        return {"pending": found.get("PENDING", 0), "sent": found.get("SENT", 0), "failed": found.get("FAILED", 0)}

    def recent_failed(self, limit=10):
        with self._lock:
            rows = self._db.execute(
                "SELECT device_code, device_user_id, device_time, reason FROM punches"
                " WHERE status='FAILED' ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]

    def last_seen(self, device_code):
        with self._lock:
            row = self._db.execute(
                "SELECT last_seen_time FROM device_state WHERE device_code=?", (device_code,)
            ).fetchone()
        return datetime.fromisoformat(row["last_seen_time"]) if row and row["last_seen_time"] else None

    def set_last_seen(self, device_code, time):
        current = self.last_seen(device_code)
        if current and current >= time:
            return
        with self._lock:
            self._db.execute(
                "INSERT INTO device_state(device_code, last_seen_time) VALUES (?, ?)"
                " ON CONFLICT(device_code) DO UPDATE SET last_seen_time=excluded.last_seen_time",
                (device_code, time.isoformat(sep=" ")),
            )

    def cleanup(self):
        """Forget scans the server confirmed more than 30 days ago (the server keeps them for good)."""
        cutoff = (datetime.now(timezone.utc) - timedelta(days=KEEP_SENT_DAYS)).isoformat(timespec="seconds")
        with self._lock:
            self._db.execute("DELETE FROM punches WHERE status='SENT' AND sent_at < ?", (cutoff,))
