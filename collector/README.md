# OlivePulse biometric collector (Stage 9D)

A small Windows program that runs on **one PC per site**. It reads the eSSL / ZKTeco attendance devices on the local
network and sends the scans to OlivePulse. The server never connects to a device: the collector only makes outgoing
calls, authenticated with its collector key.

## What it does

| Part | How |
|---|---|
| Reading the devices | `pyzk` over the ZKTeco protocol (TCP port 4370). Live capture of new scans; every 5 minutes a full read of the device log in case anything was missed. |
| Local queue | Every scan is saved first in `data/queue.sqlite3`. While the server or the internet is down, nothing is lost. The same scan is never queued twice. |
| Upload | Every 60 seconds (at most 120), up to 100 scans per batch, to `/api/v1/collector/v1/punches`. On failure it retries after 15 s, 30 s, 1 min, 2 min, then every 5 min. The server recognises scans it already has. |
| Heartbeat | Every minute to `/collector/v1/heartbeat`: whether each device is reachable, its clock difference, logs stored on it, and the queue size. The answer carries the device list (code, IP, port, go-live) and the upload settings, so devices are managed on the server only. |
| Re-reads | Requests queued on **Attendance > Biometric health** come with the heartbeat. The collector reads that period again (plus 5 minutes either side) and reports read / new / skipped. |
| After a restart | It reads everything from the last scan it saw (minus 10 minutes), so a power cut leaves no gap. Scans before a device's go-live are never sent. |
| Status page | `http://localhost:8765`, reachable from this PC only. Shows devices, the queue, refused scans and recent activity. |
| Background running | A scheduled task as SYSTEM: it starts with the PC without anyone logging in, and restarts within a minute if it stops. |

Device clocks are read as **Asia/Kolkata** time (`DEVICE_TIMEZONE`), the same way the server reads them.

## Install on a site PC

Needs Python 3.12 (`python --version`). In PowerShell, from the `collector` folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

Open `collector\.env` and fill in `OLIVEPULSE_SERVER_URL` and `OLIVEPULSE_COLLECTOR_KEY`. The key is shown once when
the collector is created on **Attendance > Biometric devices**. Then check the setup:

```powershell
.\.venv\Scripts\python.exe -m olivepulse_collector check
```

Run it in the window while you try it out (stop it with Ctrl C):

```powershell
.\.venv\Scripts\python.exe -m olivepulse_collector
```

To run it in the background for good, open PowerShell **as administrator**:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-service.ps1     # install and start
powershell -ExecutionPolicy Bypass -File scripts\uninstall-service.ps1   # remove (the queue is kept)
```

The log is in `data\collector.log`.

## Trying it without a device

Set `DEVICE_DRIVER=sim` in `.env`. Each device the server lists becomes a pretend device that makes a scan for
one of `SIM_USERS` about every `SIM_INTERVAL` seconds.

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

They need no network and no device: they use a fake server and the simulated device.
