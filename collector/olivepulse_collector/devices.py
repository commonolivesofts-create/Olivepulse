"""Device drivers. `ZkDevice` talks to real eSSL / ZKTeco devices (pyzk, port 4370); `SimDevice` makes fake scans
for testing without hardware. Both offer the same small interface used by the device worker."""

import random
import threading
import time
from datetime import datetime, timedelta

from .store import Scan


class DeviceError(Exception):
    pass


class ZkDevice:
    def __init__(self, code, ip, port, password=0, timeout=10, tz=None):
        self.code, self.ip, self.port = code, ip, port
        self.password, self.timeout, self.tz = password, timeout, tz
        self._conn = None

    def connect(self):
        from zk import ZK  # imported here so the simulator and the tests run without the library loaded

        try:
            self._conn = ZK(
                self.ip, port=self.port, timeout=self.timeout, password=self.password, ommit_ping=True
            ).connect()
        except Exception as exc:
            self._conn = None
            raise DeviceError(f"Cannot connect to {self.ip}:{self.port}: {exc}") from exc

    def disconnect(self):
        if self._conn is not None:
            try:
                self._conn.disconnect()
            except Exception:
                pass
            self._conn = None

    def _scan(self, record):
        return Scan(
            device_code=self.code,
            user_id=str(record.user_id).strip(),
            time=record.timestamp.replace(microsecond=0, tzinfo=None),
            punch=None if record.punch is None else str(record.punch),
            verify=None if record.status is None else str(record.status),
        )

    def read_logs(self):
        """Every attendance log stored on the device."""
        try:
            return [self._scan(r) for r in (self._conn.get_attendance() or []) if str(r.user_id).strip()]
        except Exception as exc:
            raise DeviceError(f"Reading the logs failed: {exc}") from exc

    def info(self):
        """Logs stored on the device and its clock (naive device time)."""
        try:
            self._conn.read_sizes()
            return {"retained": int(self._conn.records), "clock": self._conn.get_time()}
        except Exception as exc:
            raise DeviceError(f"Reading the device status failed: {exc}") from exc

    def live(self, should_stop):
        """Scans as they happen. Yields None every few seconds so the caller can check for other work."""
        try:
            for record in self._conn.live_capture(new_timeout=5):
                if should_stop():
                    self._conn.end_live_capture = True
                if record is None:
                    yield None
                elif str(record.user_id).strip():
                    yield self._scan(record)
        except Exception as exc:
            raise DeviceError(f"Live capture stopped: {exc}") from exc


class SimDevice:
    """A pretend device: a scan for a random test user every `interval` seconds (roughly), kept in its own log.
    All simulated devices of one collector share a log per device code, so restarts and re-reads find old scans."""

    _logs = {}
    _guard = threading.Lock()

    def __init__(self, code, users, interval, tz=None, clock_offset_seconds=0, fail=False):
        self.code, self.users, self.interval, self.tz = code, users, interval, tz
        self.clock_offset_seconds = clock_offset_seconds
        self.fail = fail
        self.connected = False
        with SimDevice._guard:
            SimDevice._logs.setdefault(code, [])

    @property
    def log(self):
        return SimDevice._logs[self.code]

    def now(self):
        local = datetime.now(self.tz).replace(tzinfo=None, microsecond=0) if self.tz else datetime.now()
        return local + timedelta(seconds=self.clock_offset_seconds)

    def connect(self):
        if self.fail:
            raise DeviceError("Simulated device is switched off.")
        self.connected = True

    def disconnect(self):
        self.connected = False

    def add(self, user_id, when):
        scan = Scan(self.code, str(user_id), when.replace(microsecond=0), punch="0", verify="1")
        with SimDevice._guard:
            self.log.append(scan)
        return scan

    def read_logs(self):
        if not self.connected:
            raise DeviceError("Not connected.")
        with SimDevice._guard:
            return list(self.log)

    def info(self):
        return {"retained": len(self.log), "clock": self.now()}

    def live(self, should_stop):
        next_at = time.monotonic() + random.uniform(0.5, 1.5) * self.interval
        while not should_stop():
            if self.fail:
                raise DeviceError("Simulated device went offline.")
            if time.monotonic() >= next_at:
                next_at = time.monotonic() + random.uniform(0.5, 1.5) * self.interval
                yield self.add(random.choice(self.users), self.now())
            else:
                time.sleep(0.2)
                yield None


def make_device(config, spec):
    """Builds the driver for one device the server listed in the heartbeat answer."""
    if config.device_driver == "sim":
        return SimDevice(spec["deviceCode"], config.sim_users, config.sim_interval, tz=config.tz)
    return ZkDevice(
        spec["deviceCode"],
        spec.get("ipAddress"),
        int(spec.get("port") or 4370),
        password=config.device_password,
        timeout=config.device_timeout,
        tz=config.tz,
    )
