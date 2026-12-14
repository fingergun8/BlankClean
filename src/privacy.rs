// One gate covers every CloudBridge process. No identifiers, URLs or content are logged.
use super::{FAILED, Result, State, lock};
use serde_json::{Value, json};
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::Child;
use std::sync::{
    Arc, Mutex, Weak,
    atomic::{AtomicU64, Ordering},
};
pub const BLOCKED: &str = "Включён режим «Только локальная сеть».";
const WRITE: &str = "Не удалось сохранить режим подключения.";
pub type Worker = Arc<Mutex<Child>>;
#[derive(Default)]
pub struct Gate {
    pub blocked: bool,
    file: Option<PathBuf>,
    workers: Vec<Weak<Mutex<Child>>>,
    login: Arc<AtomicU64>,
    maps: Arc<AtomicU64>,
    xiaomi: Arc<AtomicU64>,
    dreame: Arc<AtomicU64>,
    trouver: Arc<AtomicU64>,
    ecovacs: Arc<AtomicU64>,
    eufy: Arc<AtomicU64>,
    tuya: Arc<AtomicU64>,
    mova: Arc<AtomicU64>,
    roborock: Arc<AtomicU64>,
}
impl Gate {
    pub fn init(&mut self, file: PathBuf) {
        self.blocked = file.try_exists().unwrap_or(true);
        self.file = Some(file);
    }
    pub fn allow(&self) -> Result<()> {
        if self.blocked {
            Err(BLOCKED.into())
        } else {
            Ok(())
        }
    }
    pub fn register(&mut self, mut child: Child, operation: &str) -> Result<Worker> {
        let stream = child.stderr.take().ok_or(FAILED)?;
        let count = match operation {
            "trouver" => self.trouver.clone(),
            "ecovacs" => self.ecovacs.clone(),
            "eufy" => self.eufy.clone(),
            "tuya" => self.tuya.clone(),
            "mova" => self.mova.clone(),
            "dreame" => self.dreame.clone(),
            "roborock" => self.roborock.clone(),
            "login" => self.login.clone(),
            "xiaomi_control" => self.xiaomi.clone(),
            _ => self.maps.clone(),
        };
        std::thread::spawn(move || {
            for s in BufReader::new(stream).lines().map_while(|line| line.ok()) {
                if s == "BC_REQUEST" {
                    count.fetch_add(1, Ordering::Relaxed);
                }
            }
        });
        let worker = Arc::new(Mutex::new(child));
        self.workers.retain(|p| p.strong_count() > 0);
        self.workers.push(Arc::downgrade(&worker));
        Ok(worker)
    }
    pub fn stop_all(&mut self) {
        for child in self.workers.drain(..).filter_map(|w| w.upgrade()) {
            if let Ok(mut c) = child.lock() {
                let _ = c.kill();
                let _ = c.wait();
            }
        }
    }
    fn set(&mut self, on: bool) -> Result<()> {
        let file = self.file.as_ref().ok_or(WRITE)?;
        if on {
            std::fs::create_dir_all(file.parent().ok_or(WRITE)?).map_err(|_| WRITE)?;
            std::fs::write(file, b"local").map_err(|_| WRITE)?;
            self.stop_all();
        } else if let Err(e) = std::fs::remove_file(file)
            && e.kind() != std::io::ErrorKind::NotFound
        {
            return Err(WRITE.into());
        }
        self.blocked = on;
        Ok(())
    }
    fn summary(&self) -> Value {
        json!({"blocked":self.blocked,"xiaomi":self.xiaomi.load(Ordering::Relaxed),"login":self.login.load(Ordering::Relaxed),"maps":self.maps.load(Ordering::Relaxed),"roborock":self.roborock.load(Ordering::Relaxed),"trouver":self.trouver.load(Ordering::Relaxed),"ecovacs":self.ecovacs.load(Ordering::Relaxed),"eufy":self.eufy.load(Ordering::Relaxed),"tuya":self.tuya.load(Ordering::Relaxed),"mova":self.mova.load(Ordering::Relaxed),"dreame":self.dreame.load(Ordering::Relaxed)})
    }
}
#[tauri::command]
pub async fn cloud_privacy(app: tauri::AppHandle, blocked: Option<bool>) -> Result<Value> {
    use tauri::Manager;
    super::task(move || {
        let state = app.state::<State>();
        if let Some(on) = blocked {
            lock(&state.gate)?.set(on)?;
            if on {
                state.updates.cancel();
            }
            if on {
                *lock(&state.auth)? = None;
                *lock(&state.vendor)? = None;
                let mut current = lock(&state.robot)?;
                if let Some(r) = current.as_mut() {
                    r.map_enabled = false;
                    r.route = Default::default();
                }
                for (r, _) in lock(&state.others)?.values_mut() {
                    r.map_enabled = false;
                    r.route = Default::default();
                }
                *lock(&state.map)? = None;
            }
        }
        let status = lock(&state.gate)?.summary();
        Ok(status)
    })
    .await
}
#[test]
fn persists_and_denies_both_helpers() {
    let path = std::env::temp_dir().join(format!("blankclean-test-{}", rand::random::<u64>()));
    let mut g = Gate::default();
    g.init(path.clone());
    g.set(true).unwrap();
    let mut other = Gate::default();
    other.init(path);
    assert!(other.allow().is_err());
    other.set(false).unwrap();
    assert!(other.allow().is_ok());
    assert_eq!(
        other.summary(),
        json!({"blocked":false,"xiaomi":0,"dreame":0,"mova":0,"trouver":0,"ecovacs":0,"eufy":0,"tuya":0,"roborock":0,"maps":0,"login":0})
    );
}

#[test]
#[cfg(unix)]
fn count_markers_terminate_active_worker_and_block_relaunch() {
    use std::process::{Command, Stdio};
    use std::time::Duration;
    let path = std::env::temp_dir().join(format!("blankclean-meter-{}", rand::random::<u64>()));
    let state = State::default();
    let mut gate = state.gate.lock().unwrap();
    gate.init(path);
    let child = Command::new("sh")
        .args([
            "-c",
            "echo BC_REQUEST >&2; echo ignored >&2; echo BC_REQUEST >&2; exec sleep 15",
        ])
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let worker = gate.register(child, "map").unwrap();
    for _ in 0..100 {
        if gate.summary()["maps"] == 2 {
            break;
        }
        std::thread::sleep(Duration::from_millis(12));
    }
    assert_eq!(
        gate.summary(),
        json!({"blocked":false,"xiaomi":0,"dreame":0,"mova":0,"trouver":0,"ecovacs":0,"eufy":0,"tuya":0,"roborock":0,"maps":2,"login":0})
    );
    gate.set(true).unwrap();
    assert!(worker.lock().unwrap().try_wait().unwrap().is_some());
    drop(gate);
    for op in [
        "login",
        "map",
        "xiaomi_control",
        "dreame",
        "mova",
        "roborock",
    ] {
        assert_eq!(
            super::helper(&state, &json!({"op":op})).unwrap_err(),
            BLOCKED
        );
    }
    state.gate.lock().unwrap().set(false).unwrap();
}
