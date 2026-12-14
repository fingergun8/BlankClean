// Xiaomi Home commands and maps have independent consent. Only native code
// selects the device, profile, region and operation. Never retry a write.
use crate::{EXPIRED, Result, Robot, Saved, State, lock, profiles, xiaomi_did};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

const NEED_QR: &str = "Для облачного управления нужен вход по QR-коду Xiaomi Home.";
const NO_STATUS: &str = "Не удалось получить состояние через Xiaomi Home.";
const NO_ACK: &str = "Xiaomi Home не подтвердил команду. Проверьте состояние робота.";

#[derive(Default, Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Local,
    Auto,
    Cloud,
}

#[derive(Default, Clone, Copy)]
pub struct Route {
    pub mode: Mode,
    // Set only after a successful read through Xiaomi Home.
    since: Option<Instant>,
}
impl Route {
    pub fn cloud(self) -> bool {
        self.since.is_some()
    }
    fn probe_lan(self) -> bool {
        self.mode == Mode::Local
            || self.mode == Mode::Auto
                && self
                    .since
                    .is_none_or(|t| t.elapsed() >= Duration::from_secs(90))
    }
}

pub fn supported(model: &str) -> bool {
    profiles::find(model).is_ok_and(|p| {
        p.kind == "miot"
            && p.layout == profiles::Layout::Standard
            && p.read.contains_key("status")
            && p.read.contains_key("battery")
    })
}

// A saved Wi-Fi connection may be opened for the first time while away.
// Offer the alternative without using Xiaomi Home until the user chooses it.
pub fn can_offer(saved: &Saved) -> bool {
    let (Some(model), Some(did), Some(c)) = (&saved.model, saved.did, &saved.cloud) else {
        return false;
    };
    saved.mode == Mode::Local && matches_session(model, did, c)
}
fn matches_session(model: &str, did: [u8; 4], c: &Value) -> bool {
    supported(model)
        && xiaomi_did(c) == Some(did)
        && c["model"].as_str().is_none_or(|m| m == model)
        && c["session"].is_object()
        && c["region"].is_string()
}
fn session<'a>(robot: &Robot, cloud: Option<&'a Value>) -> Result<&'a Value> {
    let c = cloud.ok_or(NEED_QR)?;
    if !matches_session(&robot.model, robot.did, c) {
        return Err(NEED_QR.into());
    }
    Ok(c)
}
pub fn describe(data: &mut Value, robot: &Robot, cloud: Option<&Value>) {
    if session(robot, cloud).is_ok() {
        data["xiaomiMode"] = json!(robot.route.mode);
        data["viaXiaomi"] = json!(robot.route.cloud());
    }
}

fn request(c: &Value, operation: Value) -> Value {
    json!({"op":"xiaomi_control","region":c["region"],"did":c["did"],"session":c["session"],"request":operation})
}
fn read(state: &State, robot: &mut Robot, cloud: Option<&Value>) -> Result<Value> {
    let c = session(robot, cloud)?;
    let mut fields: Vec<_> = robot.profile()?.read.iter().collect();
    fields.sort_by_key(|(name, _)| match name.as_str() {
        "status" | "battery" => 0,
        "time" | "area" | "faults" | "mode" | "water" | "fan" | "times" | "rooms" | "object" => 1,
        _ => 2,
    });
    let props: Vec<_> = fields.iter().map(|(_, ids)| ids).collect();
    let result = state.cloud_reply(&request(c, json!({"read":props})))?;
    let data = robot.cloud_readings(result["rows"].as_array().ok_or(NO_STATUS)?)?;
    robot.route.since.get_or_insert_with(Instant::now);
    Ok(data)
}
pub fn send(state: &State, robot: &Robot, operation: Value) -> Result<()> {
    if !robot.route.cloud() || robot.route.mode == Mode::Local {
        return Err(EXPIRED.into());
    }
    let cloud = lock(&state.cloud)?;
    let c = session(robot, cloud.as_ref())?;
    let result = state.cloud_reply(&request(c, operation))?;
    if result["ok"] != true {
        return Err(NO_ACK.into());
    }
    Ok(())
}

pub fn connect(state: &State, saved: &mut Saved, mode: Mode) -> Result<(Robot, Value)> {
    let mode = if lock(&state.gate)?.blocked {
        Mode::Local
    } else {
        mode
    };
    if mode != Mode::Cloud {
        match crate::reconnect(&state.finder, saved) {
            Ok((mut r, d)) => {
                if session(&r, saved.cloud.as_ref()).is_ok() {
                    r.route.mode = mode;
                }
                return Ok((r, d));
            }
            Err(e) if mode == Mode::Local => return Err(e),
            Err(_) => {}
        }
    }
    let did = saved.did.ok_or(NEED_QR)?;
    let model = saved.model.as_deref().ok_or(NEED_QR)?;
    let mut key = [0; 16];
    hex::decode_to_slice(saved.key.trim(), &mut key).map_err(|_| NEED_QR)?;
    let ip = crate::miot::address(&saved.ip).unwrap_or(std::net::Ipv4Addr::UNSPECIFIED);
    let mut robot = Robot::new(ip, key, Some(did));
    robot.model = model.to_owned();
    robot.route.mode = mode;
    let data = read(state, &mut robot, saved.cloud.as_ref())?;
    Ok((robot, data))
}

// Route changes happen only on a successful, identity-checked status read.
// Failed attempts leave the old connection and its permissions intact.
pub fn refresh(
    state: &State,
    robot: &mut Robot,
    cloud: Option<&Value>,
    change: Option<Mode>,
) -> Result<Value> {
    if robot.remote || robot.bit_active() {
        if change.is_some() {
            return Err(profiles::UNAVAILABLE.into());
        }
        return robot.refresh(&state.finder);
    }
    if change.is_some() {
        session(robot, cloud)?;
    }
    let mut next = robot.clone();
    if let Some(mode) = change {
        if mode != Mode::Local {
            lock(&state.gate)?.allow()?;
        }
        next.route = Route { mode, since: None };
    }
    if next.route.probe_lan() {
        next.route.since = None;
        match next.refresh(&state.finder) {
            Ok(data) => {
                *robot = next;
                return Ok(data);
            }
            Err(e) if next.route.mode == Mode::Local => return Err(e),
            Err(_) => {}
        }
    }
    let data = read(state, &mut next, cloud)?;
    *robot = next;
    Ok(data)
}

fn remember(robot: &Robot, name: &str) -> bool {
    let Ok(bytes) = crate::keychain::get_generic_password(crate::SERVICE, name) else {
        return false;
    };
    let Ok(mut saved) = crate::decode_saved(&bytes) else {
        return false;
    };
    if saved.did != Some(robot.did)
        || saved.model.as_ref() != Some(&robot.model)
        || session(robot, saved.cloud.as_ref()).is_err()
    {
        return false;
    }
    saved.mode = robot.route.mode;
    crate::store(&saved, name)
}
#[tauri::command]
pub async fn xiaomi_mode(app: tauri::AppHandle, unit: String, mode: Mode) -> Result<Value> {
    use tauri::Manager;
    crate::task(move || {
        let state = app.state::<State>();
        let mut current = lock(&state.robot)?;
        let robot = current.as_mut().ok_or(EXPIRED)?;
        crate::require_unit(robot, &unit)?;
        let cloud = lock(&state.cloud)?.clone();
        let mut data = refresh(&state, robot, cloud.as_ref(), Some(mode))?;
        crate::annotate(&mut data, robot, cloud.is_some());
        describe(&mut data, robot, cloud.as_ref());
        if let Some(name) = &robot.saved_account
            && !remember(robot, name)
        {
            data["saveFailed"] = json!(true);
        }
        *lock(&state.map)? = None;
        Ok(data)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{lan::Finder, miot::MODEL};
    fn saved() -> Saved {
        Saved {
            ip: String::new(),
            key: "000102030405060708090a0b0c0d0e0f".into(),
            model: Some(MODEL.into()),
            did: Some(4711u32.to_be_bytes()),
            cloud: Some(
                json!({"did":"4711","region":"ru","model":MODEL,"session":{"test":"secret"}}),
            ),
            mode: Mode::Auto,
        }
    }
    fn simulate(req: &Value) -> Result<Value> {
        assert_eq!(req["op"], "xiaomi_control");
        assert_eq!(req["did"], "4711");
        assert_eq!(req["region"], "ru");
        assert_eq!(req["session"]["test"], "secret");
        let body = &req["request"];
        if let Some(props) = body["read"].as_array() {
            assert!(props.contains(&json!([2, 2])) && props.contains(&json!([3, 1])));
            return Ok(json!({"rows":[
                {"siid":2,"piid":2,"code":0,"value":9},
                {"siid":3,"piid":1,"code":0,"value":87},
                {"siid":2,"piid":9,"code":0,"value":2},
                {"siid":2,"piid":16,"code":0,"value":{"rooms":[{"id":7,"name":"Studio"}]}}
            ]}));
        }
        if *body == json!({"action":[2,1,[]]}) {
            return Ok(json!({"ok":false}));
        }
        assert!(
            *body == json!({"action":[2,16,[{"piid":15,"value":"7"}]]})
                || *body == json!({"write":[2,9,3]})
                || *body == json!({"action":[2,3,[]]})
        );
        Ok(json!({"ok":true}))
    }
    #[test]
    fn auto_recovers_via_cloud_and_never_replays_commands() {
        let state = State {
            finder: Finder::fixture(vec![]),
            simulated_cloud: Some(simulate),
            ..Default::default()
        };
        let mut profile = saved();
        let cloud = profile.cloud.clone();
        let (mut robot, mut d) = connect(&state, &mut profile, Mode::Auto).unwrap();
        describe(&mut d, &robot, cloud.as_ref());
        assert_eq!(d["viaXiaomi"], true);
        assert_eq!(d["xiaomiMode"], "auto");
        assert_eq!(d["battery"], 87);
        assert_eq!(d["rooms"][0]["id"], 7);
        assert!(!d.to_string().contains("secret"));
        assert!(!robot.route.probe_lan());
        robot.route.since = Some(Instant::now() - Duration::from_secs(91));
        assert!(robot.route.probe_lan());
        refresh(&state, &mut robot, cloud.as_ref(), None).unwrap();
        assert!(!robot.route.probe_lan());
        assert!(refresh(&state, &mut robot, cloud.as_ref(), Some(Mode::Local)).is_err());
        assert!(robot.route.cloud());
        *state.cloud.lock().unwrap() = cloud;
        robot.control(Some(&state), "home", 0, &[]).unwrap();
        robot.control(Some(&state), "start", 0, &[7]).unwrap();
        robot.control(Some(&state), "fan", 3, &[]).unwrap();
        assert_eq!(
            robot.control(Some(&state), "start", 0, &[]).unwrap_err(),
            NO_ACK
        );
        for (op, val, rooms) in [
            ("start", 0, vec![77]),
            ("fan", 9, vec![]),
            ("enter", 0, vec![]),
            ("volume", 45, vec![]),
        ] {
            assert!(robot.control(Some(&state), op, val, &rooms).is_err());
        }
        state.gate.lock().unwrap().blocked = true;
        assert_eq!(
            robot.control(Some(&state), "home", 0, &[]).unwrap_err(),
            crate::privacy::BLOCKED
        );
        assert!(connect(&state, &mut profile, Mode::Cloud).is_err());
    }
    #[test]
    fn offline_recovery_is_only_for_a_matching_local_qr_profile() {
        let mut profile = saved();
        assert!(!can_offer(&profile));
        profile.mode = Mode::Local;
        assert!(can_offer(&profile));
        profile.did = Some(12u32.to_be_bytes());
        assert!(!can_offer(&profile));
        profile.did = Some(4711u32.to_be_bytes());
        profile.cloud = None;
        assert!(!can_offer(&profile));
    }
    #[test]
    fn only_a_matching_cloud_session_can_control_the_selected_device() {
        let state = State {
            simulated_cloud: Some(simulate),
            ..Default::default()
        };
        let mut p = saved();
        let (r, _) = connect(&state, &mut p, Mode::Cloud).unwrap();
        assert!(!r.route.probe_lan());
        let mut c = p.cloud.take().unwrap();
        c["did"] = json!("4712");
        assert!(session(&r, Some(&c)).is_err());
        c["did"] = json!("4711");
        c["model"] = json!("other.vacuum.robot");
        assert!(session(&r, Some(&c)).is_err());
        assert!(session(&r, None).is_err());
        assert!(!supported("rockrobo.vacuum.v1"));
        assert!(!supported("unknown.vacuum.test"));
        assert!(supported("xiaomi.vacuum.c102gl"));
        let old = crate::decode_saved(br#"["192.168.1.1","key"]"#).unwrap();
        assert_eq!(old.mode, Mode::Local);
        let persisted = crate::decode_saved(&serde_json::to_vec(&p).unwrap()).unwrap();
        assert_eq!(persisted.mode, Mode::Auto);
    }
}
