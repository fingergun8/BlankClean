"""Offline S20 regressions. No account, local credentials or real map required."""

import base64
import hashlib
import json
import unittest
import zlib
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from Crypto.Cipher import AES
from Crypto.Util.Padding import pad
import cloud
import s20


class TestS20(unittest.TestCase):
    def setUp(self):
        self.m = s20.RobotMap()
        h = self.m.mapHead
        h.sizeX, h.sizeY, h.resolution, h.mapHeadId = 20, 16, 0.05, 42
        self.m.mapData.mapData = bytes([10] * 160 + [11] * 160)
        self.m.roomDataInfo.add(roomId=10, roomName="Test")
        self.m.chargeStation.x = 0.5
        self.m.chargeStation.y = 0.2
        for kind in [2, 3, 6]:
            area = self.m.virtualWalls.add(type=kind)
            for x, y in [(0, 0), (0.2, 0), (0.2, 0.2), (0, 0.2)]:
                area.points.add(x=x, y=y)

    def test_profile(self):
        root = Path(__file__).resolve().parents[1]
        raw = (root / "src/models.json").read_text(encoding="utf8")
        self.assertEqual(
            (root / "ui/models.js").read_text(encoding="utf8"),
            "const models = " + raw + "\n",
        )
        profile = json.loads(raw)[s20.MODEL]
        self.assertEqual(profile["map"], "ijai-s20")
        self.assertNotIn("rooms", profile["actions"])

    def test_encrypted_slot(self):
        c = MagicMock()
        c.user_id = "20"
        c.iter_devices.return_value = [
            SimpleNamespace(model=s20.MODEL, device_id="30", mac="00:11:22:33:44:55")
        ]
        c.get_map_url.return_value = "https://example.invalid/map"
        response = c._session.get.return_value.__enter__.return_value
        response.status_code = 200
        seed = AES.new(b"00112233445506gl", AES.MODE_ECB).encrypt(
            pad(b"TEST+20+30", 16)
        )
        key = hashlib.md5(base64.b64encode(seed)).digest()
        payload = zlib.compress(self.m.SerializeToString()).hex().encode()
        response.raw.read.return_value = base64.b64encode(
            AES.new(key, AES.MODE_ECB).encrypt(pad(payload, 16))
        )
        req = dict(model=s20.MODEL, did="30", region="de", map="ijai-s20", session={})
        rows = [dict(siid=1, piid=5, value="TEST"), dict(siid=10, piid=2, value=42)]
        with patch(
            "xiaomi_control.control", return_value={"rows": rows}
        ) as read, patch.object(cloud, "output") as report:
            cloud.fetch(c, req)
            self.assertEqual(
                read.call_args.args[1]["request"], {"read": [[1, 5], [10, 2]]}
            )
            c.get_map_url.assert_called_once_with("de", "20/30/0")
            c.call_action.assert_not_called()
            result = report.call_args.kwargs
            self.assertTrue(base64.b64decode(result["png"]).startswith(b"\x89PNG"))
            self.assertEqual(
                result["scene"]["blocks"], [[0, 0, 20, 8, 11], [0, 8, 20, 8, 10]]
            )
            self.assertEqual(result["scene"]["dock"][:2], [10, 12])
            for key in ["walls", "restricted", "dry"]:
                self.assertEqual(len(result["scene"][key]), 1)
            rows[1]["value"] = 43
            with self.assertRaises(ValueError):
                cloud.fetch(c, req)

    def test_malformed(self):
        self.m.mapHead.sizeX = 99999
        with self.assertRaises(ValueError):
            s20.render(self.m)
        with self.assertRaises(ValueError):
            s20.read_map(None, {"model": "other"})


if __name__ == "__main__":
    unittest.main()
