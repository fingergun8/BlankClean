"""Check the installed adapter layout offline."""
import json
import os
from pathlib import Path
import subprocess
import sys

root = Path(sys.argv[1]).resolve()
notice = root / "licenses" / "BlankClean.txt"
assert notice.read_bytes() == (Path(__file__).resolve().parents[1] / "LICENSE").read_bytes()
print("PASS · package includes the BlankClean license")
name = "CloudBridge.exe" if sys.platform == "win32" else "CloudBridge"
exe = root / "CloudBridge" / name
assert exe.is_file(), f"Missing bundled helper: {exe}"
result = subprocess.run(
    [str(exe)], input=b'{"op":"map","region":"test-invalid"}\n',
    capture_output=True, timeout=30, check=True,
)
assert json.loads(result.stdout) == {"error": "Проверьте регион Xiaomi Home."}
print("PASS · packaged helper runs without credentials or network access")

# Empty reads must be rejected before attempting a network request.
result = subprocess.run(
    [str(exe)], input=json.dumps({"op":"xiaomi_control", "region":"ru", "did":"42",
        "session":{"ssecurity":"test","user_id":"test","service_token":"test"},
        "request":{"read":[]}}).encode() + b"\n",
    capture_output=True, timeout=30, check=True,
)
assert json.loads(result.stdout) == {"error":"Некорректный ответ Xiaomi Home. Проверьте состояние робота."}
assert b"BC_REQUEST" not in result.stderr
print("PASS · Xiaomi Home control adapter loaded offline")

for operation, expected in {
    "deerma_cloud": {"error": "Нет поддержки этой модели."},
    "deerma_events": {"state": "off"},
}.items():
    result = subprocess.run(
        [str(exe)], input=json.dumps({"op": operation, "region": "ru", "model": "test-invalid"}).encode() + b"\n",
        env={**os.environ, "BC_XIAOMI_EVENTS": str(root)},
        capture_output=True, timeout=30, check=True,
    )
    assert json.loads(result.stdout) == expected, (operation, result.stdout)
    assert b"BC_REQUEST" not in result.stderr
    print(f"PASS · {operation} loaded offline")

result = subprocess.run(
    [str(exe)], input=b'{"op":"dreame","region":"test-invalid"}\n',
    capture_output=True, timeout=30, check=True,
)
assert json.loads(result.stdout) == {"error": "Проверьте аккаунт и регион Dreamehome."}
assert b"BC_REQUEST" not in result.stderr
print("PASS · Dreamehome adapter and model data loaded offline")

result = subprocess.run(
    [str(exe)], input=b'{"op":"mova","region":"test-invalid"}\n',
    capture_output=True, timeout=30, check=True,
)
assert json.loads(result.stdout) == {"error": "Проверьте аккаунт и регион MOVAhome."}
assert b"BC_REQUEST" not in result.stderr
print("PASS · MOVAhome adapter and model data loaded offline")

result = subprocess.run(
    [str(exe)], input=b'{"op":"roborock","account":"invalid"}\n',
    capture_output=True, timeout=30, check=True,
)
assert json.loads(result.stdout) == {"error": "Проверьте почту аккаунта Roborock."}
assert b"BC_REQUEST" not in result.stderr
assert (root / "licenses" / "roborock-dependencies.txt").is_file()
print("PASS · Roborock SDK and notices included, invalid email rejected offline")

for service, error in {
    "trouver": "Проверьте аккаунт и регион TROUVER.",
    "eufy": "partner.login",
    "ecovacs": "partner.login",
    "tuya": "partner.userCode",
}.items():
    result = subprocess.run(
        [str(exe)], input=(json.dumps({"op": service, "region": "test-invalid"}) + "\n").encode(),
        capture_output=True, timeout=30, check=True,
    )
    assert json.loads(result.stdout) == {"error": error}, (service, result.stdout)
    assert b"BC_REQUEST" not in result.stderr
    print(f"PASS · {service} loaded offline")
for filename in ("eufy.txt", "cloud-adapters.txt", "cloud-sources.txt"):
    assert (root / "licenses" / filename).is_file()
