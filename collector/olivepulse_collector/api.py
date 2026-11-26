"""Talks to the OlivePulse collector API. Outbound only; authenticated with the collector key."""

import httpx


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(f"{status} {code}: {message}")
        self.status = status
        self.code = code
        self.message = message


class Api:
    def __init__(self, server_url, key, transport=None, timeout=30):
        self._client = httpx.Client(
            base_url=f"{server_url}/api/v1/collector/v1",
            headers={"Authorization": f"Bearer {key}", "User-Agent": "olivepulse-collector"},
            timeout=timeout,
            transport=transport,
        )

    def close(self):
        self._client.close()

    def _post(self, path, body):
        try:
            response = self._client.post(path, json=body)
        except httpx.HTTPError as exc:
            raise ApiError(0, "NETWORK", f"Cannot reach the server: {exc}") from exc
        try:
            payload = response.json()
        except ValueError:
            payload = None
        if response.status_code >= 400 or not payload or not payload.get("success"):
            error = (payload or {}).get("error") or {}
            raise ApiError(
                response.status_code,
                error.get("code", "HTTP_ERROR"),
                error.get("message", f"The server answered {response.status_code}."),
            )
        return payload["data"]

    def heartbeat(self, body):
        return self._post("/heartbeat", body)

    def punches(self, batch_key, records):
        return self._post("/punches", {"batchKey": batch_key, "records": records})

    def start_recovery(self, request_id):
        return self._post(f"/recovery/{request_id}/start", {})

    def finish_recovery(self, request_id, status, result):
        return self._post(f"/recovery/{request_id}/finish", {"status": status, "result": result})
