"""Xiaomi Home MIoT controls for a single natively selected device."""
import json

INVALID = "Некорректный ответ Xiaomi Home. Проверьте состояние робота."
NO_ACK = "Xiaomi Home не подтвердил команду. Проверьте состояние робота."
UNAVAILABLE = "Робот недоступен через Xiaomi Home. Проверьте питание и регион."


def _request(connector, req, suffix, items):
    url = connector._api_url(req["region"]) + "/miotspec/prop/" + suffix
    payload = {"params": items}
    if suffix == "get":
        payload["datasource"] = 1
    reply = connector._encrypted_call(url, {"data": json.dumps(payload)})
    if isinstance(reply, dict) and reply.get("code") == 0:
        rows = reply.get("result")
        if isinstance(rows, list):
            return rows
    return None


def _matches(row, expected):
    return isinstance(row, dict) and all(row.get(k) == v for k, v in expected.items())


def control(connector, req):
    connector.restore_session(**req["session"])
    did = req["did"]
    if not isinstance(did, str) or not did.isdecimal():
        return {"error": INVALID}
    operation = req["request"]
    if "read" in operation:
        # Keep the required status and battery fields in the first batch.
        fields = operation["read"]
        if not 2 <= len(fields) <= 64:
            return {"error": INVALID}
        result = []
        for start in range(0, len(fields), 14):
            items = [dict(did=did, siid=s, piid=p) for s, p in fields[start:start + 14]]
            rows = _request(connector, req, "get", items)
            if not rows:
                if not start:
                    return {"error": UNAVAILABLE}
                break
            for row in rows:
                if not any(_matches(row, item) for item in items):
                    return {"error": INVALID}
                if row.get("code") == 0 and row.get("value") is not None:
                    result.append({k: row[k] for k in ("siid", "piid", "value", "code")})
        return {"rows": result}

    # Do not retry a write, even if a response was lost.
    if "action" in operation:
        s, a, args = operation["action"]
        reply = connector.call_action(req["region"], did, s, a, args)
        row = reply.get("result") if isinstance(reply, dict) and reply.get("code") == 0 else None
        expected = dict(did=did, siid=s, aiid=a)
    elif "write" in operation:
        s, p, value = operation["write"]
        expected = dict(did=did, siid=s, piid=p)
        rows = _request(connector, req, "set", [dict(expected, value=value)])
        row = rows[0] if rows and len(rows) == 1 else None
    else:
        return {"error": INVALID}
    if not _matches(row, expected) or row.get("code") != 0:
        return {"error": NO_ACK}
    return {"ok": True}
