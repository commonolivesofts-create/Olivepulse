"""Collector tests: no network and no device needed (a fake server and the simulated device)."""

import time
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pytest

from olivepulse_collector.api import Api, ApiError
from olivepulse_collector.config import Config
from olivepulse_collector.devices import SimDevice
from olivepulse_collector.engine import Collector, DeviceWorker
from olivepulse_collector.store import Scan, Store, observation_key

TZ = ZoneInfo("Asia/Kolkata")
SPEC = {"deviceCode": "OES-GATE", "ipAddress": "192.168.1.201", "port": 4370, "goLiveAt": "2026-11-01T00:00:00Z"}


def scan(user="101", when="2026-11-02 09:00:00", device="OES-GATE"):
    return Scan(device, user, datetime.fromisoformat(when), punch="0", verify="1")


class FakeApi:
    """Answers like the OlivePulse collector API; records every call."""

    def __init__(self):
        self.calls = []
        self.fail_punches = None
        self.recovery = []

    def heartbeat(self, body):
        self.calls.append(("heartbeat", body))
        jobs, self.recovery = self.recovery, []
        return {
            "settings": {"batchSeconds": 60, "maxWaitSeconds": 120, "maxRecords": 2, "repeatMinutes": 2},
            "devices": [SPEC],
            "recoveryRequests": jobs,
        }

    def punches(self, batch_key, records):
        self.calls.append(("punches", records))
        if self.fail_punches:
            raise self.fail_punches
        results = []
        for r in records:
            if r["deviceUserId"] == "bad":
                results.append({"observationKey": r["observationKey"], "status": "INVALID", "reason": "Nope."})
            else:
                results.append({"observationKey": r["observationKey"], "status": "ACCEPTED", "result": "MAPPED"})
        return {"totals": {"records": len(records)}, "results": results}

    def start_recovery(self, request_id):
        self.calls.append(("start", request_id))
        return {"id": request_id, "status": "IN_PROGRESS"}

    def finish_recovery(self, request_id, status, result):
        self.calls.append(("finish", request_id, status, result))
        return {"id": request_id, "status": status}


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "q.sqlite3")
    yield s
    s.close()


@pytest.fixture
def config(tmp_path):
    return Config(server_url="http://test", collector_key="opc_test", data_dir=Path(tmp_path), device_driver="sim")


@pytest.fixture(autouse=True)
def fresh_sim_logs():
    SimDevice._logs.clear()


def wait_for(check, seconds=5):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return True
        time.sleep(0.05)
    return False


# ---------- queue ----------


def test_the_same_scan_is_queued_once(store):
    assert store.add_scans([scan(), scan(), scan(user="102")]) == (2, 1)
    assert store.add_scans([scan()]) == (0, 1)
    assert store.counts() == {"pending": 2, "sent": 0, "failed": 0}


def test_keys_are_stable_and_safe():
    assert observation_key(scan()) == "OES-GATE-101-20261102090000"
    odd = observation_key(scan(user="a b/ç" * 10))
    assert len(odd) <= 64 and " " not in odd


def test_server_results_update_the_queue(store):
    store.add_scans([scan(), scan(user="102"), scan(user="103")])
    keys = [r["observation_key"] for r in store.pending(10)]
    store.apply_results(
        [
            {"observationKey": keys[0], "status": "ACCEPTED", "result": "MAPPED"},
            {"observationKey": keys[1], "status": "INVALID", "reason": "Future time."},
            {"observationKey": keys[2], "status": "RETRY", "reason": "Busy."},
        ]
    )
    assert store.counts() == {"pending": 1, "sent": 1, "failed": 1}
    assert store.recent_failed()[0]["reason"] == "Future time."


# ---------- upload ----------


def test_uploads_in_batches_of_the_server_size(store, config):
    api = FakeApi()
    collector = Collector(config, store, api)
    collector.settings["maxRecords"] = 2
    store.add_scans([scan(user=u) for u in ("101", "102", "bad")])
    assert collector.upload_once() == 2
    assert collector.upload_once() == 1
    assert collector.upload_once() == 0
    sent = api.calls[0][1][0]
    assert sent == {
        "observationKey": "OES-GATE-101-20261102090000",
        "deviceCode": "OES-GATE",
        "deviceEventKey": "101-20261102090000",
        "deviceUserId": "101",
        "deviceTime": "2026-11-02 09:00:00",
        "punchCode": "0",
        "verifyMode": "1",
    }
    assert store.counts() == {"pending": 0, "sent": 2, "failed": 1}


def test_scans_stay_queued_while_the_server_is_down(store, config):
    api = FakeApi()
    api.fail_punches = ApiError(0, "NETWORK", "down")
    collector = Collector(config, store, api)
    store.add_scans([scan()])
    with pytest.raises(ApiError):
        collector.upload_once()
    assert store.counts()["pending"] == 1
    api.fail_punches = None
    assert collector.upload_once() == 1
    assert store.counts()["sent"] == 1


# ---------- device worker ----------


def test_go_live_filter_and_catch_up_after_a_restart(store, config):
    api = FakeApi()
    collector = Collector(config, store, api)
    device = SimDevice("OES-GATE", ["101"], 3600, tz=TZ)
    device.add("101", datetime(2026, 10, 30, 9))  # before go-live (01 Nov 05:30 India time)
    device.add("101", datetime(2026, 11, 2, 9))
    worker = DeviceWorker(collector, SPEC, device)
    device.connect()
    worker.catch_up()
    assert store.counts()["pending"] == 1
    assert store.last_seen("OES-GATE") == datetime(2026, 11, 2, 9)

    device.add("101", datetime(2026, 11, 3, 9))  # scanned while the collector was off
    worker.catch_up()
    assert store.counts()["pending"] == 2


def test_recovery_reads_the_period_with_overlap_and_reports_counts(store, config):
    api = FakeApi()
    collector = Collector(config, store, api)
    device = SimDevice("OES-GATE", ["101"], 3600, tz=TZ)
    device.connect()
    device.add("101", datetime(2026, 11, 5, 9, 0))
    device.add("102", datetime(2026, 11, 5, 9, 58))  # inside the 5-minute overlap after the end
    device.add("103", datetime(2026, 11, 6, 9, 0))  # outside
    worker = DeviceWorker(collector, SPEC, device)
    store.add_scans([Scan("OES-GATE", "101", datetime(2026, 11, 5, 9, 0))])  # already queued earlier

    # 09:00–09:55 India time = 03:30–04:25 UTC
    worker.recover({"id": 7, "deviceCode": "OES-GATE", "fromAt": "2026-11-05T03:30:00.000Z", "toAt": "2026-11-05T04:25:00.000Z"})
    finish = [c for c in api.calls if c[0] == "finish"][0]
    assert finish == ("finish", 7, "DONE", {"scanned": 2, "sent": 1, "skipped": 1, "mode": "full-read"})


def test_heartbeat_starts_devices_reports_them_and_hands_over_recovery(store, config):
    api = FakeApi()
    collector = Collector(config, store, api)
    collector.heartbeat_once()
    assert api.calls[0][1]["devices"] == []
    worker = collector.workers["OES-GATE"]
    assert wait_for(lambda: worker.connected)
    assert collector.settings["maxRecords"] == 2

    body = collector.heartbeat_body()
    assert body["devices"][0]["deviceCode"] == "OES-GATE"
    assert body["devices"][0]["connected"] is True
    assert body["devices"][0]["clockOffsetSeconds"] == 0

    api.recovery = [{"id": 9, "deviceCode": "OES-GATE", "fromAt": "2026-11-05T03:30:00Z", "toAt": "2026-11-05T04:25:00Z"}]
    collector.heartbeat_once()
    assert wait_for(lambda: any(c[0] == "finish" and c[1] == 9 for c in api.calls))
    collector.stop()


def test_an_unreachable_device_is_reported_with_its_error(store, config):
    api = FakeApi()
    collector = Collector(config, store, api, device_factory=lambda cfg, spec: SimDevice(spec["deviceCode"], ["1"], 60, tz=TZ, fail=True))
    collector.heartbeat_once()
    worker = collector.workers["OES-GATE"]
    assert wait_for(lambda: worker.error is not None)
    report = collector.heartbeat_body()["devices"][0]
    assert report["connected"] is False and "switched off" in report["error"]
    collector.stop()


def test_live_scans_are_queued(store, config):
    api = FakeApi()
    collector = Collector(config, store, api, device_factory=lambda cfg, spec: SimDevice(spec["deviceCode"], ["101"], 0.2, tz=TZ))
    collector.heartbeat_once()
    assert wait_for(lambda: store.counts()["pending"] >= 2)
    collector.stop()


# ---------- api client ----------


def test_api_client_sends_the_key_and_reads_errors():
    def handler(request):
        assert request.headers["authorization"] == "Bearer opc_x"
        if request.url.path.endswith("/heartbeat"):
            return httpx.Response(200, json={"success": True, "data": {"devices": []}})
        return httpx.Response(401, json={"success": False, "error": {"code": "UNAUTHENTICATED", "message": "Bad key."}})

    api = Api("http://srv", "opc_x", transport=httpx.MockTransport(handler))
    assert api.heartbeat({}) == {"devices": []}
    with pytest.raises(ApiError) as err:
        api.punches("b", [])
    assert err.value.status == 401 and err.value.message == "Bad key."
