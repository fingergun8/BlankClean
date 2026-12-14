mod maps;
mod schedules;

use super::{BAD, Layout, Link, Profile, Result, Robot, UNAVAILABLE, inner};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::io::Read;

const CHANGED: &str = "Состояние изменилось. Обновите данные робота.";
// Только пакеты из списка языков Xiaomi Home для a2505. Адрес и контрольная сумма не приходят от клиента.
const VOICE_PACKS: &[(&str, &str, &str, &str)] = &[
    ("2_3", "en", "English", "57d3988873e69caf959fea905b415692"),
    ("3_3", "ru", "Русский", "0446ae8b8e130a14e5ad72460a271ccd"),
    ("4_3", "de", "Deutsch", "b2caffaabf5d59fbba226967bfe4a2b8"),
    ("5_3", "it", "Italiano", "66812fdbda3e96ea3104be3bd7631c54"),
    ("6_3", "fr", "Français", "e55aa110b810d1b933f2c8528f3af321"),
    ("7_3", "pl", "Polski", "a85ea624c042572a8bed26329d734f80"),
    ("8_3", "es", "Español", "1289fa706d78edec4fddae7bc708ae9b"),
    ("9_3", "kr", "한국어", "707c660aba6316c363062e3448a55986"),
    ("10_3", "tw", "國語", "d4c224fd1e7711221bcbc82f1f8435c8"),
    (
        "11_5",
        "vt",
        "Tiếng Việt",
        "72ccfb0681c71ecc868d261b1d104ee9",
    ),
    (
        "12_1",
        "pt",
        "Português (Brasil)",
        "353b9567ee150fc23acd35e5fbffe328",
    ),
    ("13_1", "tr", "Türkçe", "2d80e868d0e59f8b7fa52737425e2fd3"),
    (
        "14_1",
        "ua",
        "Українська",
        "0bba1eac70a95d7c4cc5aed6729a81cf",
    ),
];

fn voice_state(link: &mut Link<'_>) -> Result<Value> {
    let rows = read(link, &[(6, 1), (6, 2)])?;
    let code = |raw: &Value| {
        raw.as_str()
            .filter(|s| s.len() <= 24 && s.bytes().all(|c| c.is_ascii_digit() || c == b'_'))
            .map(str::to_owned)
    };
    let current = code(&rows[1])
        .filter(|s| s.as_bytes().first().is_some_and(u8::is_ascii_digit))
        .ok_or(BAD)?;
    Ok(json!({"current":current,"target":code(&rows[0])}))
}

const PARTS: &[&str] = &[
    "sideBrush",
    "rollBrush",
    "filter",
    "mop",
    "dustbag",
    "mopCleaningTrough",
    "filterScreen",
    "engineSensor",
    "baseStationOutlet",
];

pub(super) fn zone_input(areas: &[[i32; 4]]) -> Value {
    // Convert SDK coordinates in millimeters back to 5 cm cells on the X90 display.
    let corners = areas
        .iter()
        .map(|&[x, y, a, b]| {
            let [left, top, right, bottom] = [x, -b, a, -y].map(|mm| (mm + 25) / 50);
            format!("{left},{top},{right},{top},{right},{bottom},{left},{bottom}")
        })
        .collect::<Vec<_>>()
        .join(",");
    json!([{"piid":5,"value":2},{"piid":28,"value":corners}])
}

pub(super) fn room_input(list: &str) -> Value {
    json!([{"piid":5,"value":3},{"piid":28,"value":list}])
}

pub(super) fn clean_targets(raw: &Value) -> Option<Vec<u16>> {
    let list = raw.as_str()?.trim();
    if list.is_empty() || list.len() > 512 {
        return None;
    }
    let targets = list
        .split(',')
        .map(|part| part.trim().parse::<u16>().ok().filter(|n| *n <= 800))
        .collect::<Option<Vec<_>>>()?;
    (targets.len() <= 40).then_some(targets)
}

fn water_status(raw: &Value) -> Option<(u8, u8)> {
    let (step, code) = raw.as_str()?.split_once('_')?;
    let step = step.parse::<u8>().ok()?;
    (step <= 7).then_some((step, code.parse().ok()?))
}

pub(super) fn water_report(raw: &Value) -> Value {
    match water_status(raw) {
        Some((step, code)) => json!({"step":step,"code":code}),
        None => Value::Null,
    }
}

pub(super) fn water_step(raw: &Value) -> Option<u8> {
    let (step, code) = water_status(raw)?;
    (code == 0 && (1..=6).contains(&step)).then_some(step)
}

fn dock_task(status: u64, checking: bool) -> Option<&'static str> {
    if checking {
        return Some("checkWater");
    }
    match status {
        12 | 16 | 31 => Some("wash"),
        17 | 32 => Some("dry"),
        18 | 23 | 30 => Some("dust"),
        22 | 24 | 33 => Some("cut"),
        25 => Some("selfClean"),
        26 | 27 | 29 | 34 | 36 | 37 => Some("other"),
        _ => None,
    }
}

fn dock_stop(task: Option<&str>) -> Option<&'static str> {
    match task? {
        "dust" => Some("stopDust"),
        "wash" => Some("stopWash"),
        "dry" => Some("stopDry"),
        "cut" => Some("stopCut"),
        "selfClean" => Some("stopSelfClean"),
        "checkWater" => Some("stopWater"),
        "other" => Some("stopWork"),
        _ => None,
    }
}

pub(super) fn station_state(out: &mut Value) {
    if let Some(status) = out["status"].as_u64() {
        out["pausedJob"] = json!(matches!(status, 6 | 20 | 35 | 38));
        out["returnPaused"] = json!(status == 19);
        let task = dock_task(status, out["checkStep"].is_number());
        // Сохраняем общую проверку команд остановки, уточняем только отображение.
        out["dockTask"] = json!(match (status, task) {
            (12, Some("wash")) => Some("toWash"),
            (23, Some("dust")) => Some("toDust"),
            (24, Some("cut")) => Some("toCut"),
            (26, Some("other")) => Some("removePads"),
            (27, Some("other")) => Some("attachPads"),
            (29 | 34, Some("other")) => Some("refill"),
            (36, Some("other")) => Some("toRemovePads"),
            (37, Some("other")) => Some("toAttachPads"),
            _ => task,
        });
        out["dockReady"] = json!(matches!(status, 9 | 13) && out["dockTask"].is_null());
    }
}

pub(super) fn handles(op: &str) -> bool {
    matches!(
        op,
        "stop"
            | "dust"
            | "wash"
            | "dry"
            | "stopDust"
            | "stopWash"
            | "stopDry"
            | "cut"
            | "stopCut"
            | "selfClean"
            | "stopSelfClean"
            | "checkWater"
            | "stopWater"
            | "stopWork"
            | "spot"
            | "resume"
            | "edgeClean"
            | "carpetClean"
            | "aiClean"
            | "customClean"
            | "fastMap"
            | "cleanMap"
    )
}

pub(super) fn read(link: &mut Link<'_>, ids: &[(u8, u8)]) -> Result<Vec<Value>> {
    let items: Vec<_> = ids
        .iter()
        .map(|(s, p)| json!({"siid":s,"piid":p,"did":format!("deerma-{s}-{p}")}))
        .collect();
    let reply = link.request("get_properties", json!(items))?;
    let rows = reply.as_array().ok_or(BAD)?;
    Ok(ids
        .iter()
        .map(|&(s, p)| {
            rows.iter()
                .find(|r| r["siid"] == s && r["piid"] == p && r["code"] == 0)
                .map(|r| r["value"].clone())
                .unwrap_or_default()
        })
        .collect())
}

impl Robot {
    // An X90 may still report "docked" while it is checking the water supply.
    // Read again after the user has selected rooms or confirmed a zone.
    pub(super) fn deerma_check_start(&mut self) -> Result<()> {
        if self.pending_floor.is_some() {
            return Err(CHANGED.into());
        }
        let state = read(&mut self.link()?, &[(2, 2), (2, 34)])?;
        if !matches!(state[0].as_u64(), Some(0 | 1 | 9 | 13 | 14))
            || water_step(&state[1]).is_some()
        {
            return Err(CHANGED.into());
        }
        Ok(())
    }

    pub(super) fn deerma_command(&mut self, op: &str) -> Result<()> {
        let profile = self.profile()?;
        let job = self.job;
        let mut link = self.link()?;
        // The robot may have finished the cycle or left the dock while waiting for confirmation.
        let state = read(&mut link, &[(2, 2), (2, 34), (2, 38), (2, 36), (2, 5)])?;
        let status = state[0].as_u64().ok_or(CHANGED)?;
        let active = dock_task(status, water_step(&state[1]).is_some());
        let docked = matches!(status, 9 | 13) && active.is_none();
        let ready = docked || (matches!(status, 0 | 1 | 14) && active.is_none());
        // Общий «Стоп» выбирает действие по свежему статусу, а отдельная кнопка
        // станции не должна отменять другую операцию при смене режима.
        let cancel = dock_stop(active);
        let op = if op == "stop" {
            cancel.unwrap_or(op)
        } else {
            op
        };
        let allowed = match op {
            "stop" => active.is_none(),
            key if key.starts_with("stop") => cancel == Some(key),
            "checkWater" => docked && (state[2] == true || state[3] == true),
            "wash" | "dry" | "dust" | "cut" | "selfClean" => docked,
            "resume" => {
                matches!(status, 6 | 20 | 35 | 38)
                    && active.is_none()
                    && job.is_some_and(|id| (1..=10).contains(&id) && state[4] == id)
            }
            "fastMap" | "cleanMap" | "spot" | "edgeClean" | "carpetClean" | "aiClean"
            | "customClean" => ready,
            _ => false,
        };
        if allowed == false {
            return Err(CHANGED.into());
        }
        let (s, a) = profile.action(op)?;
        let input = match op {
            // The plugin sends the boolean as a string.
            "wash" | "dry" | "dust" | "stopWash" | "stopDry" | "stopDust" => {
                json!([{"piid":10,"value":(op.starts_with("stop") == false).to_string()}])
            }
            "spot" | "resume" | "edgeClean" | "carpetClean" | "aiClean" | "customClean" => {
                let kind = match op {
                    "spot" => 4,
                    "customClean" => 6,
                    "carpetClean" => 8,
                    "edgeClean" => 9,
                    "aiClean" => 10,
                    _ => job.ok_or(CHANGED)?,
                };
                json!([{"piid":5,"value":kind},{"piid":28,"value":""}])
            }
            _ => json!([]),
        };
        link.action(s, a, input)
    }

    fn remaining_parts(&mut self) -> Result<Value> {
        let rows = read(&mut self.link()?, &[(4, 5)])?;
        Ok(remaining(&rows[0]))
    }

    pub fn deerma_tool(&mut self, op: &str, args: &Value) -> Result<Value> {
        let profile = self.profile()?;
        if profile.layout != Layout::Deerma || self.remote {
            return Err(UNAVAILABLE.into());
        }
        if matches!(op, "enterBitMode" | "quitBitMode" | "bitTest" | "bitState") {
            return self.deerma_bit(op, args);
        }
        if op == "parts" {
            return self.remaining_parts();
        }
        if op == "details" {
            let mut link = self.link()?;
            let props = read(&mut link, &[(4, 1), (4, 4), (4, 5), (2, 40)])?;
            let quiet = unpack(&props[0], false);
            let parts = remaining(&props[2]);
            let schedules = schedules::snapshots(&mut link);
            return Ok(
                json!({"bit":self.bit_state(),"floors":maps::floors(&props[3]),"quiet":quiet,"parts":parts,"zone":props[1],"schedules":schedules}),
            );
        }
        let _guard = self.require_bit_off()?;
        if op == "roomResult" {
            return self.room_result(args);
        }
        if op == "serial" {
            let rows = read(&mut self.link()?, &[(1, 5)])?;
            if rows[0].is_null() || rows[0] == "" {
                return Ok(Value::Null);
            }
            let serial = rows[0]
                .as_str()
                .filter(|s| (1..=96).contains(&s.len()) && !s.contains(char::is_control))
                .ok_or(BAD)?;
            return Ok(json!(serial));
        }
        if op == "voiceInfo" {
            profile.action("downloadVoice")?;
            let state = voice_state(&mut self.link()?)?;
            let packs: Vec<_> = VOICE_PACKS
                .iter()
                .map(|(code, _, name, _)| json!({"code":code,"name":name}))
                .collect();
            return Ok(json!({"state":state,"packs":packs}));
        }
        let (s, a) = profile.action(op)?;
        let (piid, parameter) = match op {
            "downloadVoice" if args["confirmed"] == true => {
                let &(code, language, _, md5) = VOICE_PACKS
                    .iter()
                    .find(|pack| args["code"] == pack.0)
                    .ok_or(UNAVAILABLE)?;
                let mut link = self.link()?;
                let state = voice_state(&mut link)?;
                if state != args["previous"] || state["current"] == code {
                    return Err(CHANGED.into());
                }
                let url = format!(
                    "https://deerma-data-sg.ks3-sgp.ksyuncs.com/%20a2505_a2506/sounds/v4/{language}.tar.gz"
                );
                link.action(
                    s,
                    a,
                    json!([
                        {"piid":1,"value":code}, {"piid":5,"value":url}, {"piid":6,"value":md5}
                    ]),
                )?;
                return Ok(Value::Null);
            }
            "reportLog" if args["confirmed"] == true => {
                self.link()?.action(s, a, json!([]))?;
                return Ok(Value::Null);
            }
            "timeZone" => (
                4,
                json!(
                    args.as_i64()
                        .filter(|n| (-720..=840).contains(n))
                        .ok_or(UNAVAILABLE)?
                ),
            ),
            "resetPart" => {
                let part = args
                    .as_str()
                    .filter(|name| PARTS.contains(name))
                    .ok_or(UNAVAILABLE)?;
                if self.remaining_parts()?[part].as_u64().is_none() {
                    return Err(CHANGED.into());
                }
                (5, json!(part))
            }
            "quietHours" => (1, self.quiet_hours_parameter(args)?),
            "schedule" => (10, self.schedule_parameter(profile, args)?),
            "acceptExpansion" | "rejectExpansion" => self.expansion_parameter(args)?,
            "deleteMap" | "replaceMap" | "clearMapsExcept" => self.saved_map_parameter(op, args)?,
            "switchFloor" | "saveFloor" => return self.change_floor(op, args, (s, a)),
            "mapName" | "roomName" | "roomOrder" | "roomSettings" => {
                self.room_parameter(profile, op, args)?
            }
            _ => return Err(UNAVAILABLE.into()),
        };
        self.link()?
            .action(s, a, json!([{"piid":piid,"value":parameter}]))?;
        if matches!(
            op,
            "acceptExpansion" | "rejectExpansion" | "deleteMap" | "replaceMap" | "clearMapsExcept"
        ) {
            self.rooms.clear();
        }
        Ok(Value::Null)
    }
}

fn number(raw: &Value, max: u8) -> Result<u8> {
    raw.as_u64()
        .filter(|n| *n <= u64::from(max))
        .map(|n| n as u8)
        .ok_or_else(|| UNAVAILABLE.into())
}

fn preferences(profile: &Profile, row: &Value) -> Result<[u8; 5]> {
    let mut encoded = [0; 5];
    for (i, key) in ["times", "mode", "fan", "water", "route"]
        .iter()
        .enumerate()
    {
        let raw = profile.encode(key, number(&row[*key], 4)?)?;
        encoded[i] = number(&raw, 4)?;
    }
    Ok(encoded)
}

fn unpack(raw: &Value, compressed: bool) -> Value {
    let plain = inner(raw);
    if plain.is_array() || plain.is_object() {
        return plain;
    }
    let Ok(bytes) = STANDARD.decode(raw.as_str().unwrap_or_default()) else {
        return Value::Null;
    };
    if compressed {
        let mut text = Vec::new();
        let reader: Box<dyn Read + '_> = if bytes.starts_with(&[31, 139]) {
            Box::new(flate2::read::GzDecoder::new(bytes.as_slice()))
        } else {
            Box::new(flate2::read::ZlibDecoder::new(bytes.as_slice()))
        };
        if reader.take(65537).read_to_end(&mut text).is_err() || text.len() > 65536 {
            return Value::Null;
        }
        return serde_json::from_slice(&text).unwrap_or_default();
    }
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn remaining(raw: &Value) -> Value {
    let mut parts = json!({});
    if let Some(rows) = unpack(raw, false).as_array() {
        for row in rows {
            if let Some(part) = row["type"].as_str().filter(|name| PARTS.contains(name))
                && let Some(used) = row["used"].as_u64().filter(|n| *n <= 100)
            {
                parts[part] = json!(100 - used);
            }
        }
    }
    parts
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn station_stop_uses_current_task() {
        for (modes, cancel) in [
            (&[12, 16, 31][..], "stopWash"),
            (&[17, 32], "stopDry"),
            (&[18, 23, 30], "stopDust"),
            (&[22, 24, 33], "stopCut"),
            (&[25], "stopSelfClean"),
            (&[26, 27, 29, 34, 36, 37], "stopWork"),
        ] {
            for &status in modes {
                assert_eq!(dock_stop(dock_task(status, false)), Some(cancel));
            }
        }
        assert_eq!(dock_stop(dock_task(9, true)), Some("stopWater"));
        assert_eq!(dock_stop(dock_task(9, false)), None);
        assert_eq!(dock_stop(dock_task(4, false)), None);
    }

    #[test]
    fn station_modes_and_pause() {
        for (status, task) in [
            (16, "wash"),
            (17, "dry"),
            (18, "dust"),
            (22, "cut"),
            (25, "selfClean"),
            (12, "toWash"),
            (23, "toDust"),
            (24, "toCut"),
            (26, "removePads"),
            (27, "attachPads"),
            (29, "refill"),
            (34, "refill"),
            (36, "toRemovePads"),
            (37, "toAttachPads"),
        ] {
            let mut state = json!({"status":status});
            station_state(&mut state);
            assert_eq!(state["dockTask"], task);
            assert_eq!(state["dockReady"], false);
        }
        let mut state = json!({"status":9, "checkStep":water_step(&json!("2_0"))});
        station_state(&mut state);
        assert_eq!(state["dockTask"], "checkWater");
        assert_eq!(state["dockReady"], false);
        assert_eq!(water_step(&json!("7_0")), None);
        assert_eq!(water_step(&json!("4_249")), None);
        assert_eq!(water_report(&json!("4_249")), json!({"step":4,"code":249}));
        assert_eq!(water_report(&json!("7_0")), json!({"step":7,"code":0}));
        for raw in ["8_0", "", "2_0_1", "3_x"] {
            assert!(water_report(&json!(raw)).is_null());
        }
        let mut state = json!({"status":19});
        station_state(&mut state);
        assert_eq!(state["returnPaused"], true);
        assert_eq!(state["pausedJob"], false);
    }
}
