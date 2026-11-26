"""Start the collector:  python -m olivepulse_collector          (runs until stopped)
Check the setup once:     python -m olivepulse_collector check    (server and devices, then exits)"""

import logging
import signal
import sys
import threading
from logging.handlers import RotatingFileHandler

from . import VERSION
from .api import Api, ApiError
from .config import ConfigError, load_config
from .devices import DeviceError, make_device
from .engine import Collector
from .status import serve_in_background
from .store import Store


def setup_logging(data_dir):
    handlers = [RotatingFileHandler(data_dir / "collector.log", maxBytes=2_000_000, backupCount=5, encoding="utf-8")]
    if sys.stdout is not None:  # pythonw (background task) has no console
        handlers.append(logging.StreamHandler(sys.stdout))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", handlers=handlers)
    logging.getLogger("httpx").setLevel(logging.WARNING)


def check(config):
    api = Api(config.server_url, config.collector_key)
    print(f"Server {config.server_url} ...")
    try:
        data = api.heartbeat(
            {"version": VERSION, "uptimeSeconds": 0, "queue": {"pending": 0, "failed": 0}, "devices": []}
        )
    except ApiError as exc:
        print(f"  NOT OK: {exc.message}")
        return 1
    print(f"  OK. Devices for this collector: {len(data['devices'])}")
    failures = 0
    for spec in data["devices"]:
        device = make_device(config, spec)
        print(f"Device {spec['deviceCode']} at {spec.get('ipAddress')}:{spec.get('port')} ...")
        try:
            device.connect()
            info = device.info()
            print(f"  OK. Logs on the device: {info['retained']}, device clock: {info['clock']}")
        except DeviceError as exc:
            failures += 1
            print(f"  NOT OK: {exc}")
        finally:
            device.disconnect()
    return 1 if failures else 0


def main(argv):
    try:
        config = load_config()
    except ConfigError as exc:
        print(f"Setup problem: {exc}", file=sys.stderr)
        return 2
    config.data_dir.mkdir(parents=True, exist_ok=True)
    if argv[:1] == ["check"]:
        return check(config)

    setup_logging(config.data_dir)
    log = logging.getLogger("collector")
    store = Store(config.data_dir / "queue.sqlite3")
    api = Api(config.server_url, config.collector_key)
    collector = Collector(config, store, api)
    stop = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    log.info("OlivePulse collector %s starting (driver %s, server %s).", VERSION, config.device_driver, config.server_url)
    collector.start()
    status = serve_in_background(collector, config.status_port)
    log.info("Status page: http://localhost:%s", config.status_port)
    try:
        while not stop.wait(1):
            pass
    finally:
        log.info("Stopping...")
        collector.stop()
        status.should_exit = True
        api.close()
        store.close()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
