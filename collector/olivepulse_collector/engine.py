"""The collector itself: one worker per device (capture, catch-up, re-reads), an uploader and a heartbeat."""

import logging
import queue
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone

from . import VERSION
from .api import ApiError
from .devices import DeviceError, make_device

log = logging.getLogger("collector")

HEARTBEAT_SECONDS = 60
STATUS_EVERY_SECONDS = 300  # device status, and a full catch-up read in case live capture missed a scan
CATCH_UP_OVERLAP = timedelta(minutes=10)
RECOVERY_OVERLAP = timedelta(minutes=5)
DEFAULT_SETTINGS = {"batchSeconds": 60, "maxWaitSeconds": 120, "maxRecords": 100, "repeatMinutes": 2}


def _iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds") if dt else None


def parse_instant(value):
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


class DeviceWorker(threading.Thread):
    """Keeps one device connected: reads what was missed, captures live scans, runs re-reads, checks its status."""

    def __init__(self, collector, spec, device):
        super().__init__(name=f"device-{spec['deviceCode']}", daemon=True)
        self.collector = collector
        self.spec = spec
        self.code = spec["deviceCode"]
        self.device = device
        self.jobs = queue.Queue()
        self.stopping = threading.Event()
        self.connected = False
        self.error = None
        self.retained = None
        self.clock_offset = None
        self.last_scan_at = None
        self.recovering = False

    # ----- helpers -----
    def to_local(self, instant):
        """A server instant (UTC) as device clock time."""
        return parse_instant(instant).astimezone(self.collector.config.tz).replace(tzinfo=None)

    def keep(self, scans):
        """Scans from before the device's go-live are never sent (row 85)."""
        go_live = self.spec.get("goLiveAt")
        if not go_live:
            return list(scans)
        start = self.to_local(go_live)
        return [s for s in scans if s.time >= start]

    def take(self, scans):
        kept = self.keep(scans)
        added, skipped = self.collector.store.add_scans(kept)
        if kept:
            newest = max(s.time for s in kept)
            self.collector.store.set_last_seen(self.code, newest)
            if added:
                self.last_scan_at = datetime.now(timezone.utc)
        return added, skipped + (len(scans) - len(kept))

    # ----- the work -----
    def refresh_status(self):
        info = self.device.info()
        self.retained = info.get("retained")
        clock = info.get("clock")
        if clock is not None:
            now_local = datetime.now(self.collector.config.tz).replace(tzinfo=None)
            self.clock_offset = int((clock.replace(tzinfo=None) - now_local).total_seconds())

    def catch_up(self):
        """Reads what the device stored since the last scan we saw (minus an overlap): restarts lose nothing."""
        last = self.collector.store.last_seen(self.code)
        logs = self.device.read_logs()
        if last:
            logs = [s for s in logs if s.time >= last - CATCH_UP_OVERLAP]
        added, _ = self.take(logs)
        if added:
            self.collector.note("info", f"{self.code}: {added} scan(s) read from the device log.")

    def recover(self, job):
        api = self.collector.api
        try:
            api.start_recovery(job["id"])
        except ApiError as exc:
            if exc.status in (404, 409):
                return  # cancelled, or another run already took it
            self.collector.note("warning", f"{self.code}: re-read #{job['id']} could not start ({exc.message}).")
            self.collector.forget_job(job["id"])
            return
        self.recovering = True
        self.collector.note("info", f"{self.code}: re-reading {job['fromAt']} to {job['toAt']} (#{job['id']}).")
        try:
            start = self.to_local(job["fromAt"]) - RECOVERY_OVERLAP
            end = self.to_local(job["toAt"]) + RECOVERY_OVERLAP
            logs = [s for s in self.device.read_logs() if start <= s.time <= end]
            added, skipped = self.take(logs)
            result = {"scanned": len(logs), "sent": added, "skipped": skipped, "mode": "full-read"}
            api.finish_recovery(job["id"], "DONE", result)
            self.collector.note("info", f"{self.code}: re-read #{job['id']} done: {len(logs)} read, {added} new.")
        except DeviceError as exc:
            self._finish_failed(job, str(exc))
            raise
        except ApiError as exc:
            self.collector.note("warning", f"{self.code}: re-read #{job['id']} result not sent ({exc.message}).")
        finally:
            self.recovering = False

    def _finish_failed(self, job, message):
        try:
            self.collector.api.finish_recovery(job["id"], "FAILED", {"error": message[:500]})
        except ApiError:
            pass

    def run_jobs(self):
        while not self.jobs.empty() and not self.stopping.is_set():
            self.recover(self.jobs.get())

    def run(self):
        wait = 5
        while not self.stopping.is_set():
            try:
                self.device.connect()
                self.connected, self.error, wait = True, None, 5
                self.collector.note("info", f"{self.code}: connected.")
                self.refresh_status()
                self.catch_up()
                while not self.stopping.is_set():
                    self.run_jobs()
                    due = time.monotonic() + STATUS_EVERY_SECONDS

                    def leave_live():
                        return self.stopping.is_set() or not self.jobs.empty() or time.monotonic() >= due

                    # Never break out of the loop: the driver ends the live session cleanly once leave_live() is true.
                    for scan in self.device.live(leave_live):
                        if scan is not None:
                            self.take([scan])
                    if time.monotonic() >= due:
                        self.refresh_status()
                        self.catch_up()
            except DeviceError as exc:
                if self.connected or self.error != str(exc):
                    self.collector.note("warning", f"{self.code}: {exc}")
                self.connected, self.error = False, str(exc)
            except Exception as exc:  # never let one device stop the collector
                self.connected, self.error = False, f"Unexpected error: {exc}"
                log.exception("Device worker %s failed", self.code)
            finally:
                self.device.disconnect()
            self.stopping.wait(wait)
            wait = min(wait * 2, 120)

    def stop(self):
        self.stopping.set()

    def report(self):
        entry = {"deviceCode": self.code, "connected": self.connected}
        if not self.connected and self.error:
            entry["error"] = self.error[:500]
        if self.retained is not None:
            entry["retainedCount"] = int(self.retained)
        if self.clock_offset is not None:
            entry["clockOffsetSeconds"] = int(self.clock_offset)
        return entry


class Collector:
    def __init__(self, config, store, api, device_factory=make_device):
        self.config = config
        self.store = store
        self.api = api
        self.device_factory = device_factory
        self.settings = dict(DEFAULT_SETTINGS)
        self.workers = {}
        self.events = deque(maxlen=50)
        self.started = time.monotonic()
        self.started_at = datetime.now(timezone.utc)
        self.last_upload_at = None
        self.last_heartbeat_at = None
        self.server_error = None
        self.error_count = 0
        self.stopping = threading.Event()
        self._jobs_seen = set()
        self._lock = threading.Lock()
        self._threads = []

    # ----- log -----
    def note(self, level, message):
        getattr(log, level)(message)
        self.events.appendleft({"at": datetime.now(timezone.utc), "level": level, "message": message})
        if level in ("warning", "error"):
            self.error_count += 1

    def forget_job(self, job_id):
        with self._lock:
            self._jobs_seen.discard(job_id)

    # ----- devices -----
    def sync_devices(self, specs):
        """The server is the source of truth for the device list (code, IP, port, go-live)."""
        wanted = {s["deviceCode"]: s for s in specs}
        with self._lock:
            for code, worker in list(self.workers.items()):
                spec = wanted.get(code)
                changed = spec and (spec.get("ipAddress"), spec.get("port")) != (
                    worker.spec.get("ipAddress"),
                    worker.spec.get("port"),
                )
                if not spec or changed:
                    worker.stop()
                    del self.workers[code]
                    self.note("info", f"{code}: {'settings changed, reconnecting' if spec else 'removed by the server'}.")
                elif spec:
                    worker.spec = spec  # go-live may have changed
            for code, spec in wanted.items():
                if code not in self.workers:
                    worker = DeviceWorker(self, spec, self.device_factory(self.config, spec))
                    self.workers[code] = worker
                    worker.start()

    # ----- heartbeat -----
    def heartbeat_body(self):
        counts = self.store.counts()
        with self._lock:
            workers = list(self.workers.values())
        return {
            "version": VERSION,
            "uptimeSeconds": int(time.monotonic() - self.started),
            "queue": {"pending": counts["pending"], "failed": counts["failed"]},
            "lastUploadAt": _iso(self.last_upload_at),
            "recovering": any(w.recovering for w in workers),
            "errorCount": self.error_count,
            "devices": [w.report() for w in workers],
        }

    def heartbeat_once(self):
        data = self.api.heartbeat(self.heartbeat_body())
        self.last_heartbeat_at = datetime.now(timezone.utc)
        self.server_error = None
        self.settings.update({k: v for k, v in (data.get("settings") or {}).items() if k in DEFAULT_SETTINGS})
        self.sync_devices(data.get("devices") or [])
        for job in data.get("recoveryRequests") or []:
            with self._lock:
                if job["id"] in self._jobs_seen:
                    continue
                self._jobs_seen.add(job["id"])
                worker = self.workers.get(job["deviceCode"])
            if worker:
                worker.jobs.put(job)
        return data

    # ----- upload -----
    def upload_once(self):
        """Sends one batch of queued scans; returns how many records were in it."""
        rows = self.store.pending(int(self.settings["maxRecords"]))
        if not rows:
            return 0
        records = []
        for r in rows:
            record = {
                "observationKey": r["observation_key"],
                "deviceCode": r["device_code"],
                "deviceEventKey": r["event_key"],
                "deviceUserId": r["device_user_id"],
                "deviceTime": r["device_time"],
            }
            if r["punch_code"] is not None:
                record["punchCode"] = r["punch_code"][:10]
            if r["verify_mode"] is not None:
                record["verifyMode"] = r["verify_mode"][:10]
            records.append(record)
        data = self.api.punches(f"b-{uuid.uuid4().hex}", records)
        self.store.apply_results(data.get("results") or [])
        self.last_upload_at = datetime.now(timezone.utc)
        self.server_error = None
        totals = data.get("totals") or {}
        self.note("info", f"Sent {len(records)} scan(s): " + ", ".join(f"{k} {v}" for k, v in totals.items() if k != "records") + ".")
        return len(records)

    # ----- loops -----
    def _heartbeat_loop(self):
        while not self.stopping.is_set():
            try:
                self.heartbeat_once()
                wait = HEARTBEAT_SECONDS
            except ApiError as exc:
                self._server_problem("Heartbeat", exc)
                wait = 30
            except Exception as exc:
                log.exception("Heartbeat failed")
                self.server_error = str(exc)
                wait = 30
            self.stopping.wait(wait)

    def _upload_loop(self):
        failures = 0
        last_cleanup = 0
        while not self.stopping.is_set():
            try:
                sent = self.upload_once()
                failures = 0
                if time.monotonic() - last_cleanup > 3600:
                    self.store.cleanup()
                    last_cleanup = time.monotonic()
                if sent >= int(self.settings["maxRecords"]):
                    continue  # more waiting: send the next batch now
                wait = int(self.settings["batchSeconds"])
            except ApiError as exc:
                failures += 1
                self._server_problem("Upload", exc)
                wait = min(300, 15 * 2 ** (failures - 1))  # 15 s, 30 s, 1 min, 2 min, then every 5 min
            except Exception as exc:
                failures += 1
                log.exception("Upload failed")
                self.server_error = str(exc)
                wait = 60
            self.stopping.wait(wait)

    def _server_problem(self, what, exc):
        if exc.status == 401:
            message = f"{what}: the server refused the collector key (wrong or revoked). Check OLIVEPULSE_COLLECTOR_KEY."
        else:
            message = f"{what} failed: {exc.message}"
        if message != self.server_error:
            self.note("warning", message)
        self.server_error = message

    def start(self):
        for target, name in ((self._heartbeat_loop, "heartbeat"), (self._upload_loop, "upload")):
            thread = threading.Thread(target=target, name=name, daemon=True)
            thread.start()
            self._threads.append(thread)

    def stop(self):
        self.stopping.set()
        with self._lock:
            for worker in self.workers.values():
                worker.stop()

    # ----- status page -----
    def snapshot(self):
        with self._lock:
            workers = list(self.workers.values())
        return {
            "version": VERSION,
            "startedAt": _iso(self.started_at),
            "server": self.config.server_url,
            "driver": self.config.device_driver,
            "lastHeartbeatAt": _iso(self.last_heartbeat_at),
            "lastUploadAt": _iso(self.last_upload_at),
            "serverError": self.server_error,
            "queue": self.store.counts(),
            "settings": dict(self.settings),
            "devices": [
                {
                    "code": w.code,
                    "address": f"{w.spec.get('ipAddress')}:{w.spec.get('port')}",
                    "connected": w.connected,
                    "error": w.error,
                    "retained": w.retained,
                    "clockOffsetSeconds": w.clock_offset,
                    "lastScanAt": _iso(w.last_scan_at),
                    "recovering": w.recovering,
                }
                for w in workers
            ],
            "failed": self.store.recent_failed(),
            "events": [{**e, "at": _iso(e["at"])} for e in self.events],
        }
