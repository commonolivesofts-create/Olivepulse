"""Local status page (only on this PC): http://localhost:8765 — devices, queue, recent problems."""

import html
import threading

import uvicorn
from fastapi import FastAPI
from fastapi.responses import HTMLResponse

STYLE = """
:root { color-scheme: light dark; --bg:#f6f8fb; --fg:#0f172a; --muted:#475569; --line:#d6dde8; --card:#ffffff;
        --ok:#166534; --bad:#b91c1c; --accent:#1d4ed8; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#0b1220; --fg:#e2e8f0; --muted:#94a3b8; --line:#253047; --card:#111a2e;
          --ok:#4ade80; --bad:#f87171; --accent:#60a5fa; } }
body { margin:0; padding:24px 16px; background:var(--bg); color:var(--fg);
       font:15px/1.5 system-ui, "Segoe UI", sans-serif; }
main { max-width:960px; margin:0 auto; }
h1 { font-size:22px; margin:0 0 4px; } h2 { font-size:16px; margin:24px 0 8px; }
p.muted, .muted { color:var(--muted); }
.card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; overflow-x:auto; }
table { border-collapse:collapse; width:100%; } th, td { text-align:left; padding:6px 8px;
        border-bottom:1px solid var(--line); vertical-align:top; } th { color:var(--muted); font-weight:600; }
.ok { color:var(--ok); font-weight:600; } .bad { color:var(--bad); font-weight:600; }
.num { font-family:ui-monospace, Consolas, monospace; }
.grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:12px; }
.grid div b { display:block; font-size:22px; font-family:ui-monospace, Consolas, monospace; }
"""


def _e(value):
    return html.escape("—" if value is None or value == "" else str(value))


def render(snap):
    devices = "".join(
        f"<tr><td class='num'>{_e(d['code'])}</td><td class='num'>{_e(d['address'])}</td>"
        f"<td class='{'ok' if d['connected'] else 'bad'}'>{'Connected' if d['connected'] else 'Not connected'}"
        f"{' · re-reading' if d['recovering'] else ''}</td>"
        f"<td>{_e(d['error'])}</td><td class='num'>{_e(d['retained'])}</td>"
        f"<td class='num'>{_e(d['clockOffsetSeconds'])}</td><td class='num'>{_e(d['lastScanAt'])}</td></tr>"
        for d in snap["devices"]
    ) or "<tr><td colspan='7' class='muted'>No devices yet: the server sends the list with the first heartbeat.</td></tr>"
    failed = "".join(
        f"<tr><td class='num'>{_e(f['device_code'])}</td><td class='num'>{_e(f['device_user_id'])}</td>"
        f"<td class='num'>{_e(f['device_time'])}</td><td>{_e(f['reason'])}</td></tr>"
        for f in snap["failed"]
    ) or "<tr><td colspan='4' class='muted'>None.</td></tr>"
    events = "".join(
        f"<tr><td class='num'>{_e(e['at'])}</td><td>{_e(e['level'])}</td><td>{_e(e['message'])}</td></tr>"
        for e in snap["events"]
    ) or "<tr><td colspan='3' class='muted'>Nothing yet.</td></tr>"
    q = snap["queue"]
    server = (
        f"<span class='bad'>{_e(snap['serverError'])}</span>"
        if snap["serverError"]
        else "<span class='ok'>Reachable</span>"
        if snap["lastHeartbeatAt"]
        else "<span class='muted'>Not contacted yet</span>"
    )
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="15">
<title>OlivePulse collector</title><style>{STYLE}</style></head><body><main>
<h1>OlivePulse collector</h1>
<p class="muted">Version {_e(snap['version'])} · driver {_e(snap['driver'])} · started {_e(snap['startedAt'])} ·
refreshes every 15 seconds</p>
<div class="card"><p>Server <span class="num">{_e(snap['server'])}</span>: {server}</p>
<p class="muted">Last heartbeat {_e(snap['lastHeartbeatAt'])} · last upload {_e(snap['lastUploadAt'])}</p></div>
<h2>Queue</h2><div class="card grid">
<div>Waiting to send<b>{q['pending']}</b></div><div>Sent<b>{q['sent']}</b></div>
<div>Refused by the server<b>{q['failed']}</b></div></div>
<h2>Devices</h2><div class="card"><table><thead><tr><th>Code</th><th>Address</th><th>State</th><th>Last error</th>
<th>Logs on device</th><th>Clock offset (s)</th><th>Last new scan</th></tr></thead><tbody>{devices}</tbody></table></div>
<h2>Scans the server refused</h2><div class="card"><table><thead><tr><th>Device</th><th>User</th><th>Time</th>
<th>Reason</th></tr></thead><tbody>{failed}</tbody></table></div>
<h2>Recent activity</h2><div class="card"><table><thead><tr><th>When (UTC)</th><th>Level</th><th>Message</th></tr></thead>
<tbody>{events}</tbody></table></div></main></body></html>"""


def create_app(collector):
    app = FastAPI(title="OlivePulse collector", docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/", response_class=HTMLResponse)
    def page():
        return render(collector.snapshot())

    @app.get("/status.json")
    def status_json():
        return collector.snapshot()

    return app


def serve_in_background(collector, port):
    # 127.0.0.1 only: nobody else on the network can open the page.
    server = uvicorn.Server(
        uvicorn.Config(create_app(collector), host="127.0.0.1", port=port, log_level="warning", access_log=False)
    )
    thread = threading.Thread(target=server.run, name="status-page", daemon=True)
    thread.start()
    return server
