import json
from unittest import TestCase
from unittest.mock import Mock

from xiaomi_control import control


class XiaomiControls(TestCase):
    def setUp(self):
        self.c = Mock()
        self.c._api_url.return_value = "https://example.invalid/app"
        self.item = dict(did="4711", siid=2, piid=2)
        self.req = dict(region="de", did="4711", session={"device_id": "test"})

    def call(self, **args):
        return control(self.c, dict(self.req, request=args))

    def test_reads_have_no_identifiers_and_ignore_unavailable_properties(self):
        self.c._encrypted_call.return_value = dict(code=0, result=[
            dict(self.item, value=9, code=0), dict(self.item, piid=3, code=-1)])
        self.assertEqual(self.call(read=[[2, 2], [2, 3]]),
                         {"rows": [dict(siid=2, piid=2, code=0, value=9)]})
        url, data = self.c._encrypted_call.call_args.args
        self.assertTrue(url.endswith("/miotspec/prop/get"))
        self.assertEqual(json.loads(data["data"])["params"][0], self.item)

    def test_rejects_mismatched_target(self):
        self.c._encrypted_call.return_value = dict(code=0, result=[dict(self.item, did="2", value=9, code=0)])
        self.assertIn("error", self.call(read=[[2, 2], [2, 3]]))
        self.c.call_action.return_value = dict(code=0, result=dict(did="2", siid=2, aiid=1, code=0))
        self.assertIn("error", self.call(action=[2, 1, []]))
        self.c.call_action.assert_called_once()

    def test_cloud_action_and_property(self):
        self.c.call_action.return_value = dict(code=0, result=dict(did="4711", siid=2, aiid=1, code=0))
        self.assertEqual(self.call(action=[2, 1, []]), {"ok": True})
        self.c.call_action.assert_called_once_with("de", "4711", 2, 1, [])
        self.c._encrypted_call.return_value = dict(code=0, result=[dict(self.item, code=0)])
        self.assertEqual(self.call(write=[2, 2, 3]), {"ok": True})
        url, data = self.c._encrypted_call.call_args.args
        self.assertTrue(url.endswith("/miotspec/prop/set"))
        self.assertEqual(json.loads(data["data"])["params"], [dict(self.item, value=3)])

    def test_missing_ack_does_not_repeat(self):
        self.c.call_action.return_value = None
        self.assertIn("error", self.call(action=[2, 1, []]))
        self.c.call_action.assert_called_once()
        self.c._encrypted_call.return_value = dict(code=0, result=[])
        self.assertIn("error", self.call(write=[2, 2, 3]))
        self.c._encrypted_call.assert_called_once()
