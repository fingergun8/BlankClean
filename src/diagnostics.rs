// Fixed read-only OV71GL property list. The frontend cannot supply property
// addresses, protocol method names, or a target IP to this command.
use crate::Result;
use serde_json::{Value, json};
use std::sync::LazyLock;

pub(super) static ADDRESSES: LazyLock<Vec<(u8, u8)>> = LazyLock::new(|| {
    let profile: Value =
        serde_json::from_str(include_str!("profile.json")).expect("OV71GL profile");
    profile["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| {
            let (s, p) = f[0].as_str().unwrap().split_once('.').unwrap();
            (s.parse().unwrap(), p.parse().unwrap())
        })
        .collect()
});

pub(super) fn values(chunk: &[(u8, u8)], result: Result<Value>) -> Vec<Value> {
    chunk
        .iter()
        .map(|&(s, p)| {
            let id = format!("{s}.{p}");
            let Ok(response) = result.as_ref() else {
                return json!({"id":id,"state":"failed"});
            };
            let Some(rows) = response.as_array() else {
                return json!({"id":id,"state":"invalid"});
            };
            let Some(row) = rows.iter().find(|r| r["siid"] == s && r["piid"] == p) else {
                return json!({"id":id,"state":"missing"});
            };
            match row["code"].as_i64() {
                Some(0) => {}
                Some(code) => return json!({"id":id,"state":"error","code":code}),
                None => return json!({"id":id,"state":"invalid"}),
            }
            let raw = &row["value"];
            if raw.is_null() {
                return json!({"id":id,"state":"empty"});
            }
            let value = if (s, p) == (2, 66) {
                let faults = super::inner(raw);
                if let Some(list) = faults["fault"].as_array().or_else(|| faults.as_array())
                    && list.len() <= 128
                    && list.iter().all(Value::is_u64)
                {
                    json!(list)
                } else {
                    Value::Null
                }
            } else if raw.is_boolean() || raw.is_number() {
                raw.clone()
            } else {
                Value::Null
            };
            if value.is_null() {
                json!({"id":id,"state":"invalid"})
            } else {
                json!({"id":id,"state":"ok","value":value})
            }
        })
        .collect()
}
fn version(v: &Value) -> Option<&str> {
    v.as_str().filter(|s| {
        s.len() <= 48
            && !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || "_.- ".contains(c))
    })
}
pub(super) fn metadata(info: &Value) -> Value {
    let rssi = [&info["ap"]["rssi"], &info["rssi"]]
        .into_iter()
        .filter_map(|reading| super::inner(reading).as_i64())
        .find(|dbm| (-127..=-1).contains(dbm));
    json!({"model":info["model"],"firmware":version(&info["fw_ver"]),"hardware":version(&info["hw_ver"]),"rssi":rssi})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fields_are_unique() {
        let mut a = ADDRESSES.clone();
        a.sort_unstable();
        a.dedup();
        assert_eq!(a.len(), 44);
        assert!(!a.contains(&(10, 1)));
        assert!(!a.contains(&(2, 16)));
    }
    #[test]
    fn rssi_accepts_integer_strings_and_skips_invalid_readings() {
        let info = metadata(&json!({"ap":{"rssi":"-60","ssid":"PRIVATE"}}));
        assert_eq!(info["rssi"], -60);
        assert!(!info.to_string().contains("PRIVATE"));
        assert_eq!(
            metadata(&json!({"ap":{"rssi":"-60"},"rssi":-70}))["rssi"],
            -60
        );
        assert_eq!(
            metadata(&json!({"ap":{"rssi":0},"rssi":"-127"}))["rssi"],
            -127
        );
        assert_eq!(metadata(&json!({"rssi":-1}))["rssi"], -1);
        for invalid in [
            json!("-128"),
            json!("0"),
            json!(1),
            json!("-60 dBm"),
            json!(null),
        ] {
            assert!(metadata(&json!({"ap":{"rssi":invalid}}))["rssi"].is_null());
        }
    }
    #[test]
    fn read_errors_and_redaction() {
        let rows = values(
            &[(2, 66), (2, 25), (3, 3), (3, 2), (4, 2), (2, 2), (3, 1)],
            Ok(json!([
 {"siid":2,"piid":66,"value":"{\"fault\":[0,100027,210020],\"tag\":\"PRIVATE\"}","code":0},
 {"siid":2,"piid":25,"value":false,"code":0},{"siid":3,"piid":3,"value":0,"code":0},
 {"siid":3,"piid":2,"code":-704042011,"value":"PRIVATE"},{"siid":4,"piid":2,"code":0,"value":null},
 {"siid":2,"piid":2,"code":0,"value":"PRIVATE"}])),
        );
        assert_eq!(rows[0]["value"], json!([0, 100027, 210020]));
        assert_eq!(rows[1]["value"], false);
        assert_eq!(rows[2]["value"], 0);
        assert_eq!(rows[3]["code"], -704042011);
        for (i, s) in ["empty", "invalid", "missing"].iter().enumerate() {
            assert_eq!(rows[4 + i]["state"], *s)
        }
        assert!(!json!(rows).to_string().contains("PRIVATE"));
        let info = metadata(
            &json!({"ap":{"ssid":"PRIVATE","rssi":-52},"mac":"PRIVATE","token":"PRIVATE","fw_ver":"4.5.8_0045"}),
        );
        assert_eq!(info["rssi"], -52);
        assert_eq!(info["firmware"], "4.5.8_0045");
        assert!(!info.to_string().contains("PRIVATE"));
        assert_eq!(
            values(&[(3, 1)], Err("PRIVATE".into()))[0]["state"],
            "failed"
        );
    }
}
