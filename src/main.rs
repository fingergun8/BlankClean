#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod activity;
#[path = "deerma/events.rs"]
mod deerma_events;
#[cfg(not(target_os = "macos"))]
mod keychain;
mod lan;
#[cfg(target_os = "macos")]
mod mac;
#[cfg(not(target_os = "macos"))]
#[path = "desktop.rs"]
mod mac;
mod miot;
mod privacy;
mod profiles;
mod updates;
mod vendor;
mod xiaomi;
use miot::Robot;
#[cfg(target_os = "macos")]
use security_framework::passwords as keychain;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::{Mutex, MutexGuard, mpsc};
use std::thread;
use tauri::Manager;
type Result<T> = std::result::Result<T, String>;
const SERVICE: &str = "world.blank.clean";
const ACCOUNT: &str = "Xiaomi S40 Pro";
const FAILED: &str = "Не удалось запустить модуль Xiaomi Home.";
const EXPIRED: &str = "Сеанс подключения завершён.";
type Sessions = HashMap<String, (Robot, Option<Value>)>;
#[derive(Default)]
struct State {
    #[cfg(test)]
    simulated_cloud: Option<fn(&Value) -> Result<Value>>,
    gate: Mutex<privacy::Gate>,
    updates: updates::Updates,
    finder: lan::Finder,
    robot: Mutex<Option<Robot>>,
    others: Mutex<Sessions>,
    cloud: Mutex<Option<Value>>,
    auth: Mutex<Option<Login>>,
    vendor: Mutex<Option<Login>>,
    map: Mutex<Option<Frame>>,
    events: Mutex<Option<deerma_events::Stream>>,
}
struct Login {
    provider: &'static str,
    input: Option<std::process::ChildStdin>,
    child: privacy::Worker,
    rx: mpsc::Receiver<Result<Value>>,
    found: Option<Value>,
    persist: bool,
    maps: bool,
}
impl Drop for Login {
    fn drop(&mut self) {
        if let Ok(mut c) = self.child.lock() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}
fn lock<T>(x: &Mutex<T>) -> Result<MutexGuard<'_, T>> {
    x.lock().map_err(|_| "Перезапустите BlankClean.".into())
}
static BRIDGE: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();
fn helper(state: &State, req: &Value) -> Result<privacy::Worker> {
    Ok(open_pipe(state, req)?.0)
}
fn open_pipe(state: &State, req: &Value) -> Result<(privacy::Worker, std::process::ChildStdin)> {
    let mut gate = lock(&state.gate)?;
    gate.allow()?;
    let mut cmd = Command::new(BRIDGE.get().ok_or(FAILED)?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .env("PYTHONUTF8", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| FAILED)?;
    let mut input = child.stdin.take().ok_or(FAILED)?;
    if writeln!(input, "{req}").is_err() {
        let _ = child.kill();
        let _ = child.wait();
        return Err(FAILED.into());
    }
    Ok((
        gate.register(child, req["op"].as_str().unwrap_or_default())?,
        input,
    ))
}
fn parse(s: &str) -> Result<Value> {
    let result: Value = serde_json::from_str(s).map_err(|_| FAILED)?;
    if let Some(error) = result["error"].as_str() {
        return Err(error.to_owned());
    }
    Ok(result)
}
#[tauri::command]
fn qr_begin(region: String, state: tauri::State<State>) -> Result<()> {
    let mut auth = lock(&state.auth)?;
    *auth = None;
    let child = helper(&state, &json!({"op":"login","region":region}))?;
    let output = lock(&child)?.stdout.take().ok_or(FAILED)?;
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        for line in BufReader::new(output).lines().take(2) {
            if tx
                .send(line.map_err(|_| FAILED.to_owned()).and_then(|s| parse(&s)))
                .is_err()
            {
                break;
            }
        }
    });
    *auth = Some(Login {
        provider: "xiaomi",
        input: None,
        child,
        rx,
        found: None,
        persist: false,
        maps: false,
    });
    Ok(())
}
#[tauri::command]
fn qr_read(state: tauri::State<State>) -> Result<Value> {
    let mut auth = lock(&state.auth)?;
    let login = auth.as_mut().ok_or(EXPIRED)?;
    match login.rx.try_recv() {
        Ok(Ok(reply)) if login.input.is_some() => vendor::choices(login, reply),
        Ok(Ok(reply)) if reply["qr"].is_string() => Ok(json!({"qr":reply["qr"]})),
        Ok(Ok(reply)) => {
            let devices: Vec<_> = reply["devices"]
                .as_array()
                .ok_or(EXPIRED)?
                .iter()
                .map(|d| json!({"ip":d["ip"],"name":d["name"],"cloudControl":xiaomi_did(d).is_some() && xiaomi::supported(d["model"].as_str().unwrap_or_default()),"model":d["model"],"unit":xiaomi_did(d).map(hex::encode),"supported":profiles::find(d["model"].as_str().unwrap_or_default()).is_ok()}))
                .collect();
            login.found = Some(reply);
            Ok(json!({"devices":devices}))
        }
        Ok(Err(e)) => Err(e),
        Err(mpsc::TryRecvError::Empty) => Ok(Value::Null),
        Err(_) => Err(FAILED.into()),
    }
}
#[tauri::command]
fn cancel(state: tauri::State<State>) -> Result<()> {
    *lock(&state.auth)? = None;
    Ok(())
}
fn account(slot: Option<&str>) -> Result<String> {
    match slot {
        None | Some("legacy") => Ok(ACCOUNT.into()),
        Some(s) if vendor::valid_unit(s) => Ok(format!(
            "BlankClean {} {s}",
            if s.starts_with("tr") {
                "TROUVER"
            } else if s.starts_with("ec") {
                "ECOVACS HOME"
            } else if s.starts_with("eu") {
                "Eufy Clean"
            } else if s.starts_with("ty") {
                "Smart Life"
            } else if s.starts_with("rr") {
                "Roborock"
            } else if s.starts_with("mv") {
                "MOVAhome"
            } else {
                "Dreamehome"
            }
        )),
        Some(s) if s.len() == 8 && s.bytes().all(|b| b.is_ascii_hexdigit()) => {
            Ok(format!("BlankClean {s}"))
        }
        _ => Err(EXPIRED.into()),
    }
}
#[tauri::command]
fn forget(state: tauri::State<State>, slot: Option<String>) -> Result<()> {
    forget_slot(&state, slot.as_deref())
}
fn forget_slot(state: &State, slot: Option<&str>) -> Result<()> {
    let name = account(slot)?;
    let mut current = lock(&state.robot)?;
    keychain::delete_generic_password(SERVICE, &name)
        .map_err(|_| "Нет сохранённого подключения или доступ запрещён.")?;
    if let Some(active) = lock(&state.vendor)?.as_mut()
        && active
            .found
            .as_ref()
            .is_some_and(|v| v["unit"].as_str() == slot)
    {
        active.persist = false;
    }
    if let Some(robot) = current.as_mut()
        && robot.saved_account.as_deref() == Some(&name)
    {
        robot.saved_account = None
    }
    Ok(())
}
async fn task<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|_| "Операция прервана.".to_string())?
}
#[derive(serde::Serialize, serde::Deserialize)]
struct Saved {
    #[serde(default)]
    mode: xiaomi::Mode,
    #[serde(default)]
    model: Option<String>,
    ip: String,
    key: String,
    cloud: Option<Value>,
    did: Option<[u8; 4]>,
}
fn decode_saved(bytes: &[u8]) -> Result<Saved> {
    if let Ok(saved) = serde_json::from_slice(bytes) {
        return Ok(saved);
    }
    let (ip, key): (String, String) = serde_json::from_slice(bytes).map_err(|_| EXPIRED)?;
    Ok(Saved {
        mode: Default::default(),
        model: None,
        ip,
        key,
        cloud: None,
        did: None,
    })
}
fn store(saved: &Saved, account: &str) -> bool {
    serde_json::to_vec(saved)
        .is_ok_and(|bytes| keychain::set_generic_password(SERVICE, account, &bytes).is_ok())
}
fn remember_address(name: &str, r: &Robot) -> bool {
    // Do not recreate a forgotten record or replace credentials changed in another session.
    let Ok(bytes) = keychain::get_generic_password(SERVICE, name) else {
        return false;
    };
    let Ok(mut saved) = decode_saved(&bytes) else {
        return false;
    };
    if saved.did != Some(r.did) || saved.model.as_ref().is_some_and(|m| m != &r.model) {
        return false;
    }
    saved.ip = r.ip.to_string();
    store(&saved, name)
}
// A Xiaomi Home DID can be used as a discovery hint only when it fits
// exactly in the four bytes of a miIO reply. Never guess from a model name.
fn xiaomi_did(d: &Value) -> Option<[u8; 4]> {
    let n = d["did"].as_str()?.parse::<u32>().ok()?;
    (n != 0 && n != u32::MAX).then(|| n.to_be_bytes())
}

fn reconnect(finder: &lan::Finder, saved: &mut Saved) -> Result<(Robot, Value)> {
    let (r, mut data) = match Robot::connect(&saved.ip, &saved.key, saved.did) {
        Ok(ok) => ok,
        Err(e) => {
            let ip = saved
                .did
                .and_then(|id| finder.moved(id, &saved.ip))
                .ok_or(e)?;
            let (r, mut data) = Robot::connect(&ip.to_string(), &saved.key, saved.did)?;
            data["relocated"] = json!(true);
            (r, data)
        }
    };
    if saved.did.is_some_and(|id| id != r.did)
        || saved.model.as_ref().is_some_and(|model| model != &r.model)
    {
        return Err("Пылесос изменился. Подключитесь вручную.".into());
    }
    saved.ip = r.ip.to_string();
    data["cloud"] = json!(false);
    Ok((r, data))
}
fn annotate(data: &mut Value, r: &Robot, cloud: bool) {
    data["cloud"] = json!(r.map_enabled && cloud);
    data["hasCloud"] = json!(cloud);
}
#[tauri::command]
async fn map_access(app: tauri::AppHandle, unit: String, enabled: bool) -> Result<()> {
    task(move || {
        let state = app.state::<State>();
        let mut guard = lock(&state.robot)?;
        if guard.is_none() && vendor::valid_unit(&unit) {
            return vendor::map_access(&state, &unit, enabled);
        }
        let robot = guard.as_mut().ok_or(EXPIRED)?;
        require_unit(robot, &unit)?;
        if enabled {
            lock(&state.gate)?.allow()?;
        }
        if enabled && (lock(&state.cloud)?.is_none() || robot.profile()?.map.is_empty()) {
            return Err("Для загрузки этой карты нужен сеанс Xiaomi Home.".into());
        }
        *lock(&state.events)? = None;
        robot.map_enabled = enabled;
        if !enabled && robot.profile()?.rooms_from_map() {
            robot.rooms.clear();
            robot.floor = None;
            robot.floor_saved = None;
            robot.pending_floor = None;
        }
        *lock(&state.map)? = None;
        Ok(())
    })
    .await
}
#[tauri::command]
async fn pair(
    app: tauri::AppHandle,
    method: String,
    ip: String,
    token: String,
    index: usize,
    save: bool,
    slot: Option<String>,
    mode: Option<xiaomi::Mode>,
) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        pair_inner(&state, method, ip, token, index, save, slot, mode)
    })
    .await
}
fn pair_inner(
    state: &State,
    method: String,
    ip: String,
    token: String,
    index: usize,
    save: bool,
    slot: Option<String>,
    mode: Option<xiaomi::Mode>,
) -> Result<Value> {
    let mut current = lock(&state.robot)?;
    if current.as_ref().is_some_and(|r| r.bit_active()) {
        return Err("Сначала выйдите из режима BIT в разделе «Сервис».".into());
    }
    if current.as_ref().is_some_and(|r| r.remote) {
        return Err("Сначала выйдите из пульта.".into());
    }
    if matches!(
        method.as_str(),
        "dreame" | "mova" | "trouver" | "roborock" | "ecovacs" | "eufy" | "tuya"
    ) {
        return vendor::select(state, &mut current, index, save, &method);
    }
    if method == "saved"
        && let Some(unit) = slot.as_deref().filter(|s| vendor::valid_unit(s))
    {
        return vendor::restore(state, &mut current, unit);
    }
    if slot.as_deref().is_some_and(vendor::valid_unit) {
        return Err(EXPIRED.into());
    }
    let selected = slot.as_deref();
    let account_name = account(selected)?;
    if method == "switch" {
        let unit = selected.ok_or(EXPIRED)?;
        let mut others = lock(&state.others)?;
        let (target, cloud) = others.get_mut(unit).ok_or(EXPIRED)?;
        let mut data = xiaomi::refresh(state, target, cloud.as_ref(), None)?;
        annotate(&mut data, target, cloud.is_some());
        xiaomi::describe(&mut data, target, cloud.as_ref());
        let target = others.remove(unit).ok_or(EXPIRED)?;
        activate(state, &mut current, &mut others, target)?;
        return Ok(data);
    }
    let mut profile = match method.as_str() {
        "saved" => {
            let bytes = keychain::get_generic_password(SERVICE, &account_name).map_err(|e| {
                #[cfg(target_os = "macos")]
                let missing = e.code() == -25300;
                #[cfg(not(target_os = "macos"))]
                let missing = matches!(e, keyring::Error::NoEntry);
                if missing {
                    "Нет сохранённого подключения."
                } else {
                    "Проверьте доступ BlankClean к Связке ключей."
                }
            })?;
            let saved = decode_saved(&bytes)?;
            if let Some(unit) = selected.filter(|s| *s != "legacy")
                && saved.did.map(hex::encode).as_deref() != Some(unit)
            {
                return Err(EXPIRED.into());
            }
            saved
        }
        "qr" => {
            let auth = lock(&state.auth)?;
            if auth.as_ref().is_some_and(|login| login.input.is_some()) {
                return Err(EXPIRED.into());
            }
            let v = auth
                .as_ref()
                .and_then(|l| l.found.as_ref())
                .ok_or(EXPIRED)?;
            let d = &v["devices"][index];
            profiles::find(d["model"].as_str().ok_or(EXPIRED)?)?;
            Saved {
                mode: if xiaomi::supported(d["model"].as_str().unwrap_or_default())
                    && xiaomi_did(d).is_some()
                {
                    mode.unwrap_or_default()
                } else {
                    xiaomi::Mode::Local
                },
                model: d["model"].as_str().map(str::to_string),
                ip: if ip.trim().is_empty() {
                    d["ip"].as_str().unwrap_or("").into()
                } else {
                    ip
                },
                key: d["token"].as_str().ok_or(EXPIRED)?.to_string(),
                cloud: Some(
                    json!({"session":v["session"],"region":v["region"],"did":d["did"],"model":d["model"],"op":"map"}),
                ),
                did: xiaomi_did(d),
            }
        }
        "local" => Saved {
            mode: Default::default(),
            model: None,
            ip,
            key: token,
            cloud: None,
            did: selected
                .map(|s| {
                    let mut id = [0; 4];
                    hex::decode_to_slice(s, &mut id).map_err(|_| EXPIRED)?;
                    if id == [0; 4] || id == [255; 4] {
                        return Err(EXPIRED);
                    }
                    Ok(id)
                })
                .transpose()?,
        },
        _ => return Err(EXPIRED.into()),
    };
    let original = profile.ip.clone();
    let recover = method == "saved" && mode == Some(xiaomi::Mode::Cloud);
    if recover {
        lock(&state.gate)?.allow()?;
        if !xiaomi::can_offer(&profile) {
            return Err(EXPIRED.into());
        }
        profile.mode = xiaomi::Mode::Cloud;
    }
    let (mut robot, mut data) = if method == "saved" || profile.did.is_some() {
        let control = profile.mode;
        match xiaomi::connect(state, &mut profile, control) {
            Ok(connected) => connected,
            Err(e)
                if method == "saved"
                    && xiaomi::can_offer(&profile)
                    && !lock(&state.gate)?.blocked =>
            {
                return Ok(
                    json!({"offerXiaomi":true, "error":e, "unit":profile.did.map(hex::encode)}),
                );
            }
            Err(e) => return Err(e),
        }
    } else {
        Robot::connect(&profile.ip, &profile.key, profile.did)?
    };
    if let Some(c) = &profile.cloud
        && c["model"]
            .as_str()
            .is_some_and(|model| model != robot.model)
    {
        return Err("По этому адресу другая модель робота.".into());
    }
    let unit = robot.unit();
    let destination = if method == "saved" {
        selected.unwrap_or("legacy")
    } else {
        &unit
    };
    let name = account(Some(destination))?;
    let missing_id = profile.did.is_none();
    profile.did = Some(robot.did);
    profile.model = Some(robot.model.clone());
    if method == "saved" || save {
        let changed = method != "saved" || original != profile.ip || missing_id || recover;
        if changed && !store(&profile, &name) {
            data["saveFailed"] = json!(true)
        } else {
            robot.saved_account = Some(name)
        }
    }
    robot.map_enabled =
        method == "qr" && !lock(&state.gate)?.blocked && !robot.profile()?.map.is_empty();
    data["slot"] = json!(destination);
    annotate(&mut data, &robot, profile.cloud.is_some());
    xiaomi::describe(&mut data, &robot, profile.cloud.as_ref());
    let mut others = lock(&state.others)?;
    others.remove(&unit);
    activate(state, &mut current, &mut others, (robot, profile.cloud))?;
    *lock(&state.auth)? = None;
    Ok(data)
}
fn activate(
    state: &State,
    current: &mut Option<Robot>,
    others: &mut Sessions,
    target: (Robot, Option<Value>),
) -> Result<()> {
    *lock(&state.events)? = None;
    let mut cloud = lock(&state.cloud)?;
    let mut map = lock(&state.map)?;
    if let Some(old) = current.take()
        && old.did != target.0.did
    {
        others.insert(old.unit(), (old, cloud.take()));
    }
    *lock(&state.vendor)? = None;
    *current = Some(target.0);
    *cloud = target.1;
    *map = None;
    Ok(())
}
// Poll idle sessions separately. No commands or secrets are accepted by this endpoint.
#[tauri::command]
async fn background(app: tauri::AppHandle, unit: String, slot: Option<String>) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        if let Some((r, c)) = lock(&state.others)?.get_mut(&unit) {
            let data = xiaomi::refresh(&state, r, c.as_ref(), None)?;
            return Ok(summary(&data));
        }
        if slot.as_deref().is_some_and(vendor::valid_unit) {
            return Err(EXPIRED.into());
        }
        let name = account(Some(slot.as_deref().ok_or(EXPIRED)?))?;
        let bytes = keychain::get_generic_password(SERVICE, &name).map_err(|_| EXPIRED)?;
        let mut saved = decode_saved(&bytes)?;
        let original = saved.ip.clone();
        if saved
            .did
            .map(hex::encode)
            .as_deref()
            .is_some_and(|id| id != unit)
        {
            return Err(EXPIRED.into());
        }
        let control = saved.mode;
        let (mut robot, data) = xiaomi::connect(&state, &mut saved, control)?;
        if robot.unit() != unit {
            return Err(EXPIRED.into());
        }
        let current = lock(&state.robot)?;
        if original != saved.ip {
            saved.did = Some(robot.did);
            saved.model = Some(robot.model.clone());
            store(&saved, &name);
        }
        robot.saved_account = Some(name);
        if current.as_ref().is_none_or(|r| r.unit() != unit) {
            lock(&state.others)?
                .entry(unit)
                .or_insert((robot, saved.cloud));
        }
        Ok(summary(&data))
    })
    .await
}
fn summary(d: &Value) -> Value {
    json!({"unit":d["unit"],"status":d["status"],"battery":d["battery"],"model":d["model"]})
}
fn require_unit(robot: &Robot, unit: &str) -> Result<()> {
    if robot.unit() != unit {
        return Err("Выбран другой робот. Повторите действие.".into());
    }
    Ok(())
}
fn require_map<'a>(
    current: &'a Mutex<Option<Frame>>,
    robot: &Robot,
    stamp: Option<u32>,
) -> Result<MutexGuard<'a, Option<Frame>>> {
    let map = lock(current)?;
    let frame = map.as_ref().ok_or("Сначала загрузите карту.")?;
    if !robot.map_enabled || robot.did != frame.did || robot.object != frame.object {
        return Err("Карта изменилась.".into());
    }
    frame.check_stamp(stamp.ok_or("Карта изменилась.")?)?;
    Ok(map)
}
struct Frame {
    stamp: u32,
    object: String,
    did: [u8; 4],
    at: std::time::Instant,
    bounds: [i32; 4],
    markings: Value,
}
impl Frame {
    fn check_stamp(&self, stamp: u32) -> Result<()> {
        if self.stamp != stamp || self.at.elapsed().as_secs() > 150 {
            return Err("Карта изменилась.".into());
        }
        Ok(())
    }
    fn validate(&self, stamp: u32, area: [i32; 4]) -> Result<()> {
        let [x, y, a, b] = area;
        let [l, d, r, u] = self.bounds;
        self.check_stamp(stamp)
            .map_err(|_| "Обновите карту и снова выделите зону.")?;
        if x < l
            || y < d
            || a > r
            || b > u
            || a.saturating_sub(x) < 500
            || b.saturating_sub(y) < 500
        {
            return Err("Зона должна быть в пределах карты и не меньше 50 × 50 см.".into());
        }
        Ok(())
    }
}
#[tauri::command]
async fn clean_zone(
    app: tauri::AppHandle,
    unit: String,
    stamp: u32,
    area: [i32; 4],
    additional: Option<Vec<[i32; 4]>>,
) -> Result<()> {
    let extra = additional.unwrap_or_default();
    if extra.len() > 4 {
        return Err("Можно выбрать до пяти зон.".into());
    }
    task(move || {
        let state = app.state::<State>();
        let mut guard = lock(&state.robot)?;
        if guard.is_none() && vendor::valid_unit(&unit) {
            return if extra.is_empty() {
                vendor::zone(&state, &unit, stamp, area)
            } else {
                Err(profiles::UNAVAILABLE.into())
            };
        }
        let r = guard.as_mut().ok_or(EXPIRED)?;
        require_unit(r, &unit)?;
        let map = lock(&state.map)?;
        let frame = map.as_ref().ok_or("Сначала загрузите карту.")?;
        frame.validate(stamp, area)?;
        if !r.map_enabled || r.did != frame.did || r.object != frame.object {
            return Err("Карта изменилась.".into());
        }
        let mut areas = vec![area];
        for rectangle in extra {
            frame.validate(stamp, rectangle)?;
            if areas.contains(&rectangle) {
                return Err("Зоны не должны повторяться.".into());
            }
            areas.push(rectangle);
        }
        r.send_zones(Some(&state), &areas)
    })
    .await
}
impl State {
    fn cloud_reply(&self, req: &Value) -> Result<Value> {
        #[cfg(test)]
        if let Some(reply) = self.simulated_cloud {
            lock(&self.gate)?.allow()?;
            return reply(req);
        }
        let worker = helper(self, req)?;
        let reader = lock(&worker)?.stdout.take().ok_or(FAILED)?;
        let mut line = String::new();
        let read = BufReader::new(reader).read_line(&mut line);
        let mut child = lock(&worker)?;
        let _ = child.kill();
        let _ = child.wait();
        drop(child);
        lock(&self.gate)?.allow()?;
        read.map_err(|_| FAILED)?;
        parse(&line)
    }
}
#[tauri::command]
async fn deerma_cloud(
    app: tauri::AppHandle,
    unit: String,
    op: String,
    key: String,
) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        let needs_map = matches!(op.as_str(), "history" | "record" | "floors" | "floor");
        let (req, maps) = {
            let guard = lock(&state.robot)?;
            let robot = guard.as_ref().ok_or(EXPIRED)?;
            require_unit(robot, &unit)?;
            let profile = robot.profile()?;
            if profile.map != "deerma" {
                return Err(profiles::UNAVAILABLE.into());
            }
            if needs_map && !robot.map_enabled {
                return Err("Загрузка карты из Xiaomi Home выключена.".into());
            }
            let mut req = lock(&state.cloud)?
                .clone()
                .ok_or("Для Xiaomi Home нужен вход по QR-коду.")?;
            if xiaomi_did(&req) != Some(robot.did) || req["model"] != robot.model {
                return Err(EXPIRED.into());
            }
            match op.as_str() {
                "firmware" | "messages" | "history" | "events" | "bitResults" if key.is_empty() => {
                }
                "record" if key.len() == 64 && key.bytes().all(|c| c.is_ascii_hexdigit()) => {}
                "floors" if key.is_empty() => req["action"] = json!(profile.action("getMapList")?),
                "floor" if key.len() <= 2 && key.parse::<u8>().is_ok_and(|id| id <= 99) => {
                    req["action"] = json!(profile.action("getMapData")?);
                }
                _ => return Err(profiles::UNAVAILABLE.into()),
            }
            req["op"] = json!("deerma_cloud");
            req["map"] = json!(profile.map);
            req["request"] = json!(op);
            req["key"] = json!(key);
            (req, robot.map_enabled)
        };
        // Предпросмотр не заменяет активную карту и не выдаёт разрешение на команды.
        let reply = match op.as_str() {
            "events" => state.deerma_events(&req, maps, false)?,
            "bitResults" => {
                let result = state.deerma_events(&req, maps, true).ok();
                match result {
                    Some(reply)
                        if reply["events"]
                            .as_array()
                            .is_some_and(|events| !events.is_empty()) =>
                    {
                        reply
                    }
                    _ => state.cloud_reply(&req)?,
                }
            }
            _ => state.cloud_reply(&req)?,
        };
        let guard = lock(&state.robot)?;
        let robot = guard.as_ref().ok_or(EXPIRED)?;
        require_unit(robot, &unit)?;
        if (needs_map && !robot.map_enabled)
            || lock(&state.cloud)?.as_ref().is_none_or(|cloud| {
                cloud["session"] != req["session"] || cloud["did"] != req["did"]
            })
        {
            return Err(EXPIRED.into());
        }
        Ok(reply)
    })
    .await
}
#[tauri::command]
async fn fetch_map(app: tauri::AppHandle, unit: String) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        let (req, did, object) = {
            let guard = lock(&state.robot)?;
            if guard.is_none() && vendor::valid_unit(&unit) {
                return vendor::device(&state, &unit, "map", 0, &[]);
            }
            let r = guard.as_ref().ok_or(EXPIRED)?;
            require_unit(r, &unit)?;
            if !r.map_enabled {
                return Err("Загрузка карты из Xiaomi Home выключена.".into());
            }
            let profile = r.profile()?;
            if profile.map.is_empty() {
                return Err("Нет декодера карты для этой модели.".into());
            }
            let mut req = lock(&state.cloud)?
                .clone()
                .ok_or("Для карты нужен вход по QR-коду.")?;
            req["map"] = json!(profile.map);
            if profile.actions.contains_key("currentMap") {
                // The MIoT action returns the file name, so there is no need to read property 4.8 separately.
                req["currentMap"] = json!(profile.action("currentMap")?);
            } else if profile.map != "ijai-s20" {
                // S20 uses slot 0 and has no map object property.
                if r.object.is_empty() {
                    return Err("В Xiaomi Home пока нет сохранённой карты.".into());
                }
                req["object"] = json!(r.object);
            }
            req["model"] = json!(r.model);
            (req, r.did, r.object.clone())
        };
        let decoded = state.cloud_reply(&req)?;
        drop(req);
        let mut scene = decoded["scene"].clone();
        let bounds = serde_json::from_value(scene["bounds"].clone()).map_err(|_| FAILED)?;
        let stamp = rand::random::<u32>();
        let mut guard = lock(&state.robot)?;
        let robot = guard.as_mut().ok_or(EXPIRED)?;
        if !robot.map_enabled || robot.did != did || robot.object != object {
            return Err("Карта обновляется.".into());
        }
        let mut result = json!({"png":decoded["png"]});
        if robot.profile()?.map == "ijai-s20" {
            // Display labels only. This does not authorize room commands.
            result["rooms"] = decoded["rooms"].clone();
        }
        if robot.profile()?.rooms_from_map() {
            let rooms = decoded["rooms"].as_array().ok_or(FAILED)?;
            let floor = decoded["floor"]
                .as_u64()
                .and_then(|id| u8::try_from(id).ok());
            if robot.pending_floor.is_some() && robot.pending_floor != floor {
                return Err("Карта обновляется.".into());
            }
            robot.pending_floor = None;
            robot.floor = floor;
            robot.floor_saved = match decoded["saved"].as_u64() {
                Some(1) => Some(true),
                Some(0) => Some(false),
                _ => None,
            };
            result["saved"] = json!(robot.floor_saved);
            robot.rooms = rooms
                .iter()
                .filter_map(|room| room["id"].as_u64()?.try_into().ok())
                .collect();
            result["rooms"] = decoded["rooms"].clone();
            result["floor"] = json!(floor);
            scene["floor"] = json!(floor);
        }
        let mut markings = Value::Null;
        if let Some(keys) = scene["editable"].as_array() {
            markings = json!({"dock":scene["dock"], "bot":scene["bot"]});
            for key in keys.iter().filter_map(Value::as_str) {
                markings[key] = scene[key].clone();
            }
        }
        if robot.profile()?.rooms_from_map() {
            markings["blocks"] = scene["blocks"].clone();
            markings["rooms"] = result["rooms"].clone();
        }
        *lock(&state.map)? = Some(Frame {
            markings,
            stamp,
            bounds,
            object,
            did,
            at: std::time::Instant::now(),
        });
        scene["stamp"] = json!(stamp);
        result["scene"] = scene;
        Ok(result)
    })
    .await
}
#[tauri::command]
async fn plan_report(app: tauri::AppHandle, unit: String) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        let mut robot = lock(&state.robot)?;
        let r = robot.as_mut().ok_or(EXPIRED)?;
        require_unit(r, &unit)?;
        r.plan_report()
    })
    .await
}
#[tauri::command]
async fn diagnose(app: tauri::AppHandle, unit: String) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        let mut robot = lock(&state.robot)?;
        let r = robot.as_mut().ok_or(EXPIRED)?;
        require_unit(r, &unit)?;
        r.diagnostics()
    })
    .await
}
#[tauri::command]
async fn deerma_tool(
    app: tauri::AppHandle,
    unit: String,
    op: String,
    args: Value,
    stamp: Option<u32>,
) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        let mut guard = lock(&state.robot)?;
        let robot = guard.as_mut().ok_or(EXPIRED)?;
        require_unit(robot, &unit)?;
        if matches!(op.as_str(), "downloadVoice" | "reportLog") {
            let privacy = lock(&state.gate)?;
            privacy.allow()?;
            return robot.deerma_tool(&op, &args);
        }
        if matches!(op.as_str(), "markings" | "mergeRooms" | "splitRoom") {
            let mut map = require_map(&state.map, robot, stamp)?;
            let frame = map.as_ref().ok_or("Карта изменилась.")?;
            let result = if op == "markings" {
                robot.save_markings(&args, frame.bounds, &frame.markings)?
            } else {
                robot.edit_rooms(&op, &args, frame.bounds, &frame.markings)?
            };
            *map = None;
            return Ok(result);
        }
        let edit = matches!(
            op.as_str(),
            "roomOrder"
                | "roomSettings"
                | "mapName"
                | "roomName"
                | "switchFloor"
                | "saveFloor"
                | "deleteMap"
                | "replaceMap"
                | "acceptExpansion"
                | "rejectExpansion"
                | "clearMapsExcept"
        );
        let room_schedule = op == "schedule"
            && matches!(args["action"].as_str(), Some("add" | "edit"))
            && (args.get("rooms").is_some() || args["previous"]["type"] == 2);
        // Если активной карты нет, загрузка с робота проверяется по списку 2.40.
        let load_saved = op == "switchFloor"
            && args["restore"] == true
            && robot.floor.is_none()
            && stamp.is_none()
            && lock(&state.map)?.is_none();
        if (edit && !load_saved) || room_schedule {
            drop(require_map(&state.map, robot, stamp)?);
        }
        let result = robot.deerma_tool(&op, &args)?;
        if edit {
            *lock(&state.map)? = None;
        }
        Ok(result)
    })
    .await
}
#[tauri::command]
async fn roborock_tool(
    app: tauri::AppHandle,
    unit: String,
    op: String,
    args: Value,
) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        vendor::roborock_tool(&state, &unit, &op, args)
    })
    .await
}
#[tauri::command]
async fn device(
    app: tauri::AppHandle,
    unit: String,
    op: String,
    value: u8,
    rooms: Vec<u32>,
    stamp: Option<u32>,
) -> Result<Value> {
    task(move || {
        let state = app.state::<State>();
        let mut guard = lock(&state.robot)?;
        if guard.is_none() && vendor::valid_unit(&unit) {
            return vendor::device(&state, &unit, &op, value, &rooms);
        }
        let robot = guard.as_mut().ok_or(EXPIRED)?;
        require_unit(robot, &unit)?;
        if op == "disconnect" {
            if robot.bit_active() {
                robot.deerma_tool("quitBitMode", &json!({"confirmed": true}))?;
            }
            if robot.remote {
                robot.command("exit", 0, &[])?
            }
            *guard = None;
            *lock(&state.map)? = None;
            *lock(&state.cloud)? = None;
            *lock(&state.events)? = None;
        } else if op == "poll" {
            let cloud = lock(&state.cloud)?.clone();
            let mut data = xiaomi::refresh(&state, robot, cloud.as_ref(), None)?;
            xiaomi::describe(&mut data, robot, cloud.as_ref());
            if data["relocated"] == true {
                *lock(&state.map)? = None;
            }
            annotate(&mut data, robot, lock(&state.cloud)?.is_some());
            return Ok(data);
        } else {
            if op == "start" && rooms.is_empty() == false && robot.profile()?.rooms_from_map() {
                drop(require_map(&state.map, robot, stamp)?);
            }
            robot.control(Some(&state), &op, value, &rooms)?
        }
        Ok(Value::Null)
    })
    .await
}
#[tauri::command]
async fn discover(app: tauri::AppHandle) -> Result<Vec<lan::Nearby>> {
    task(move || app.state::<State>().finder.list()).await
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(State::default())
        .setup(|app| {
            app.state::<State>()
                .gate
                .lock()
                .unwrap()
                .init(app.path().app_config_dir()?.join("local-only"));
            let dir = app.path().resource_dir()?;
            let helper = if cfg!(windows) {
                "CloudBridge.exe"
            } else {
                "CloudBridge"
            };
            let _ = BRIDGE.set(dir.join("CloudBridge").join(helper));
            #[cfg(target_os = "macos")]
            mac::boot(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            privacy::cloud_privacy,
            xiaomi::xiaomi_mode,
            updates::check_update,
            updates::download_update,
            updates::install_update,
            activity::save_activity,
            mac::desktop,
            discover,
            map_access,
            vendor::dreame_begin,
            vendor::mova_begin,
            vendor::trouver_begin,
            vendor::partner_begin,
            vendor::partner_verify,
            vendor::roborock_begin,
            vendor::roborock_verify,
            roborock_tool,
            deerma_tool,
            deerma_cloud,
            qr_begin,
            qr_read,
            cancel,
            pair,
            background,
            fetch_map,
            device,
            forget,
            diagnose,
            plan_report,
            clean_zone
        ])
        .on_window_event(|w, e| {
            if matches!(e, tauri::WindowEvent::Destroyed) {
                let state = w.state::<State>();
                if let Ok(mut g) = state.gate.lock() {
                    g.stop_all()
                }
                if let Ok(mut a) = state.auth.lock() {
                    *a = None
                }
                if let Ok(mut r) = state.robot.lock()
                    && let Some(bot) = r.as_mut()
                {
                    // The in-process BIT timeout cannot run once the app exits.
                    if bot.bit_active() {
                        let _ = bot.deerma_tool("quitBitMode", &json!({"confirmed": true}));
                    } else if bot.remote {
                        let _ = bot.command("exit", 0, &[]);
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("BlankClean");
}

#[cfg(test)]
mod profile_tests {
    use super::*;
    #[test]
    fn connection_formats() {
        let old = decode_saved(br#"["192.168.3.8","SIM"]"#).unwrap();
        assert!(old.cloud.is_none());
        let p = Saved {
            cloud: Some(json!({"session":{"user_id":"example"}})),
            did: Some([1, 2, 3, 4]),
            ..old
        };
        let new = decode_saved(&serde_json::to_vec(&p).unwrap()).unwrap();
        assert_eq!(new.cloud, p.cloud);
        assert_eq!(new.did, p.did);
        assert!(decode_saved(b"bad").is_err());
    }
    #[test]
    fn credentials_are_scoped() {
        assert_eq!(account(None).unwrap(), ACCOUNT);
        assert_eq!(account(Some("legacy")).unwrap(), ACCOUNT);
        assert_ne!(
            account(Some("00000001")).unwrap(),
            account(Some("00000002")).unwrap()
        );
        assert!(account(Some("arbitrary")).is_err());
        let d = summary(&json!({"unit":"00000002","ip":"LOCAL","fw":"PRIVATE","token":"SECRET"}));
        assert_eq!(
            d,
            json!({"unit":"00000002","model":null,"status":null,"battery":null})
        );
    }
    #[test]
    fn zone_matches_map() {
        let f = Frame {
            stamp: 71,
            markings: Value::Null,
            object: "map".into(),
            did: [0; 4],
            at: std::time::Instant::now(),
            bounds: [-500, -500, 1500, 2000],
        };
        assert!(f.validate(71, [-500, 0, 500, 700]).is_ok());
        assert!(f.validate(72, [-500, 0, 500, 700]).is_err());
        assert!(f.validate(71, [-600, 0, 500, 700]).is_err());
        assert!(f.validate(71, [0, 0, 100, 700]).is_err());
    }
}

#[cfg(test)]
mod discovery_identity {
    use super::*;
    #[test]
    fn only_unambiguous_cloud_ids() {
        assert_eq!(xiaomi_did(&json!({"did": "16909060"})), Some([1, 2, 3, 4]));
        for did in ["0", "-3", "4294967295", "4294967296", "abc", ""] {
            assert!(xiaomi_did(&json!({"did":did})).is_none());
        }
    }
}
