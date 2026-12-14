use crate::Result;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::sync::LazyLock;

pub const UNAVAILABLE: &str = "Команда недоступна для этого робота.";

#[derive(Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Layout {
    #[default]
    Standard,
    Deerma,
}

#[derive(Deserialize)]
pub struct Profile {
    #[serde(default)]
    pub layout: Layout,
    pub kind: String,
    pub read: BTreeMap<String, (u8, u8)>,
    pub actions: BTreeMap<String, Value>,
    pub writes: BTreeMap<String, Vec<u8>>,
    pub bools: Vec<String>,
    pub enums: BTreeMap<String, BTreeMap<i32, u8>>,
    #[serde(default)]
    pub map: String,
    #[serde(default)]
    minutes: bool,
    #[serde(default)]
    meters: bool,
}

static CATALOG: LazyLock<BTreeMap<String, Profile>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("models.json")).expect("compiled vacuum registry")
});

pub fn find(model: &str) -> Result<&'static Profile> {
    CATALOG.get(model).ok_or_else(|| {
        format!(
            "Для {} пока нет проверяемого профиля команд. Управление отключено.",
            model.chars().take(64).collect::<String>()
        )
    })
}
impl Profile {
    pub fn rooms_from_map(&self) -> bool {
        self.layout == Layout::Deerma && self.actions.contains_key("rooms")
    }

    pub fn action(&self, op: &str) -> Result<(u8, u8)> {
        serde_json::from_value(self.actions.get(op).ok_or(UNAVAILABLE)?.clone())
            .map_err(|_| UNAVAILABLE.to_string())
    }
    pub fn encode(&self, op: &str, v: u8) -> Result<Value> {
        let allowed = self.writes.get(op).ok_or(UNAVAILABLE)?;
        if !(if op == "volume" {
            v <= 100
        } else {
            allowed.contains(&v)
        }) {
            return Err(UNAVAILABLE.into());
        }
        if self.bools.iter().any(|k| k == op) {
            return Ok(json!(v == 1));
        }
        if let Some(table) = self.enums.get(op) {
            return table
                .iter()
                .find(|&(_, n)| *n == v)
                .map(|(raw, _)| json!(raw))
                .ok_or_else(|| UNAVAILABLE.into());
        }
        Ok(json!(v))
    }
    pub fn normalize(&self, out: &mut Value) -> Result<()> {
        if self.minutes
            && let Some(n) = out["time"].as_u64()
        {
            out["time"] = json!(n.saturating_mul(60))
        }
        if self.meters
            && let Some(n) = out["area"].as_u64()
        {
            out["area"] = json!(n.saturating_mul(100))
        }
        for (key, table) in &self.enums {
            let Some(v) = out[key].as_i64().and_then(|n| i32::try_from(n).ok()) else {
                if key == "status" {
                    return Err("Робот не сообщил состояние. Управление отключено.".into());
                }
                out.as_object_mut().unwrap().remove(key);
                continue;
            };
            if let Some(n) = table.get(&v) {
                out[key] = json!(n)
            } else if key == "status" {
                out[key] = json!(0);
                out["rawStatus"] = json!(v)
            } else {
                out.as_object_mut().unwrap().remove(key);
            }
        }
        if out["battery"].as_u64().is_none_or(|v| v > 100) {
            return Err("Показания батареи не соответствуют профилю.".into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn registry_roundtrips() {
        assert!(find("unknown.vacuum.test").is_err());
        assert!(CATALOG.len() >= 170);
        for p in CATALOG.values() {
            for name in ["start", "home", "stop"] {
                assert!(p.actions.contains_key(name))
            }
            for name in p.actions.keys() {
                if p.kind == "miot" {
                    p.action(name).unwrap();
                } else {
                    assert!(p.actions[name].is_string())
                }
            }
            for (key, values) in &p.writes {
                assert!(p.read.contains_key(key));
                assert!(p.encode(key, 255).is_err());
                for &v in values {
                    let raw = p.encode(key, v).unwrap();
                    if let Some(table) = p.enums.get(key) {
                        assert_eq!(table[&(raw.as_i64().unwrap() as i32)], v)
                    }
                }
            }
        }
    }
    #[test]
    fn s20_settings() {
        let p = find("xiaomi.vacuum.d106gl").unwrap();
        let mut d = json!({"status":1,"battery":80,"water":1,"times":0,"route":1,"boost":0,"volume":2});
        p.normalize(&mut d).unwrap();
        assert_eq!(d["water"], 2);
        assert_eq!(d["times"], 1);
        assert_eq!(d["route"], 2);
        assert_eq!(d["volume"], 20);
        assert_eq!(p.encode("volume", 20).unwrap(), 2);
        assert_eq!(p.encode("boost", 1).unwrap(), 1);
        assert_eq!(p.encode("route", 2).unwrap(), 1);
        assert_eq!(p.encode("water", 3).unwrap(), 2);
        assert_eq!(p.encode("times", 2).unwrap(), 1);
        assert!(p.encode("volume", 25).is_err());
        assert!(p.encode("water", 0).is_err());
        assert!(p.encode("times", 3).is_err());
    }
    #[test]
    fn distinct_profiles() {
        let x = find("xiaomi.vacuum.c102gl").unwrap();
        let mut d = json!({"status":6,"time":2,"area":3,"fan":0,"battery":78});
        x.normalize(&mut d).unwrap();
        assert_eq!(
            d,
            json!({"status":2,"time":120,"area":300,"fan":1,"battery":78})
        );
        assert_eq!(x.encode("fan", 4).unwrap(), 3);
        assert_eq!(x.action("pause").unwrap(), (2, 2));
        let s = find("xiaomi.vacuum.b108gl").unwrap();
        assert_eq!(s.action("pause").unwrap(), (2, 6));
        assert!(s.encode("times", 3).is_err());
        assert!(s.action("dry").is_err());
        assert!(s.action("zone").is_err());
        assert!(
            find("xiaomi.vacuum.ov71gl")
                .unwrap()
                .action("dust")
                .is_err()
        );
    }
}
