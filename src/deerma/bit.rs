use super::{Layout, Link, Result, Robot, UNAVAILABLE, deerma};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, RwLock, RwLockReadGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const ACTIVE: &str = "Сначала выйдите из режима BIT в разделе «Сервис».";
const EXPIRED: &str = "Сеанс BIT недоступен. Проверьте состояние робота и выйдите из BIT.";
const PREPARE: Duration = Duration::from_secs(45);
const RUN: Duration = Duration::from_secs(20);

struct Session {
    nonce: u64,
    deadline: Instant,
    started: bool,
    exit_failed: bool,
}

// Веб-вкладки имеют отдельные Robot, но BIT у робота один.
static SESSIONS: LazyLock<Mutex<HashMap<[u8; 4], Session>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

// Вход в BIT нельзя совмещать с отправкой обычной команды из другой вкладки.
static COMMANDS: RwLock<()> = RwLock::new(());

fn test_id(args: &Value) -> Result<u8> {
    let id = args["id"].as_u64().ok_or(UNAVAILABLE)?;
    match id {
        1..=15 | 24 => Ok(id as u8),
        17..=19 | 22 | 23 if args["calibration"] == true => Ok(id as u8),
        // 16 означает все узлы. Отдельного кода WaterBox в спецификации нет.
        _ => Err(UNAVAILABLE.into()),
    }
}

impl Robot {
    pub(super) fn require_bit_off(&self) -> Result<RwLockReadGuard<'static, ()>> {
        let guard = COMMANDS.read().map_err(|_| ACTIVE)?;
        if self.bit_active() {
            return Err(ACTIVE.into());
        }
        Ok(guard)
    }

    pub(crate) fn bit_active(&self) -> bool {
        SESSIONS.lock().map_or(true, |s| s.contains_key(&self.did))
    }

    pub(super) fn bit_state(&self) -> Value {
        let Ok(sessions) = SESSIONS.lock() else {
            return json!({"active":true,"exitFailed":true});
        };
        match sessions.get(&self.did) {
            Some(session) => {
                json!({"active":true,"started":session.started,"exitFailed":session.exit_failed})
            }
            None => json!({"active":false}),
        }
    }

    pub(super) fn deerma_bit(&mut self, op: &str, args: &Value) -> Result<Value> {
        let profile = self.profile()?;
        if profile.layout != Layout::Deerma || self.remote {
            return Err(UNAVAILABLE.into());
        }
        let (service, quit) = profile.action("quitBitMode")?;
        if op == "bitState" {
            return Ok(self.bit_state());
        }
        if args["confirmed"] != true {
            return Err(UNAVAILABLE.into());
        }
        let (siid, aiid) = profile.action(op)?;
        let did = self.did;
        let _entry = if op == "enterBitMode" {
            Some(
                COMMANDS
                    .try_write()
                    .map_err(|_| "Дождитесь завершения текущей команды.")?,
            )
        } else {
            None
        };
        let mut sessions = SESSIONS.lock().map_err(|_| EXPIRED)?;
        if op == "quitBitMode" {
            self.link()?.action(service, quit, json!([]))?;
            sessions.remove(&did);
            return Ok(json!({"active":false}));
        }
        if self.pending_floor.is_some() {
            return Err(UNAVAILABLE.into());
        }
        match op {
            "enterBitMode" if sessions.contains_key(&did) => return Err(ACTIVE.into()),
            "enterBitMode" | "bitTest" => {}
            _ => return Err(UNAVAILABLE.into()),
        }
        let ip = self.ip;
        let token = self.token;
        let mut link = self.link()?;
        let state = deerma::read(&mut link, &[(2, 2), (2, 34)])?;
        if !matches!(state[0].as_u64(), Some(1 | 9 | 13 | 14))
            || state[1].is_null()
            || deerma::water_step(&state[1]).is_some()
        {
            return Err("Для BIT нужен робот в состоянии ожидания или зарядки.".into());
        }
        if op == "bitTest" {
            let id = test_id(args)?;
            let session = sessions.get_mut(&did).ok_or(EXPIRED)?;
            if session.started
                || session.exit_failed
                || session.deadline <= Instant::now()
                || args["session"].as_str().and_then(|v| v.parse::<u64>().ok())
                    != Some(session.nonce)
            {
                return Err(EXPIRED.into());
            }
            // Даже при потере подтверждения повторный пуск запрещён.
            session.started = true;
            session.deadline = Instant::now() + RUN;
            let start = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|_| EXPIRED)?
                .as_secs();
            link.action(siid, aiid, json!([{"piid":1,"value":id}]))?;
            return Ok(json!({"started":start}));
        }

        let nonce = rand::random::<u64>();
        // Выход по таймеру работает и при закрытии вкладки. Новую сессию старый таймер не затронет.
        std::thread::Builder::new()
            .spawn(move || {
                loop {
                    let Ok(mut sessions) = SESSIONS.lock() else {
                        return;
                    };
                    let Some(session) = sessions.get_mut(&did) else {
                        return;
                    };
                    if session.nonce != nonce {
                        return;
                    }
                    if let Some(wait) = session.deadline.checked_duration_since(Instant::now()) {
                        drop(sessions);
                        std::thread::sleep(wait.min(Duration::from_secs(1)));
                        continue;
                    }
                    let mut expected = did;
                    let mut sequence = rand::random::<u32>();
                    let result = Link::open(ip, token, &mut expected, &mut sequence)
                        .and_then(|mut link| link.action(service, quit, json!([])));
                    if result.is_ok() {
                        sessions.remove(&did);
                    } else {
                        session.exit_failed = true;
                    }
                    return;
                }
            })
            .map_err(|_| EXPIRED)?;
        sessions.insert(
            did,
            Session {
                nonce,
                deadline: Instant::now() + PREPARE,
                started: false,
                exit_failed: false,
            },
        );
        if let Err(error) = link.action(siid, aiid, json!([])) {
            if let Some(session) = sessions.get_mut(&did) {
                session.deadline = Instant::now();
            }
            return Err(error);
        }
        Ok(json!({"active":true,"session":nonce.to_string()}))
    }
}

#[cfg(test)]
pub(super) fn expire_for_test(did: [u8; 4]) {
    SESSIONS.lock().unwrap().get_mut(&did).unwrap().deadline = Instant::now();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_individual_bit_checks_and_confirmed_calibrations() {
        for id in 0..=255 {
            assert_eq!(
                test_id(&json!({"id":id})).is_ok(),
                matches!(id, 1..=15 | 24)
            );
            assert_eq!(
                test_id(&json!({"id":id,"calibration":true})).is_ok(),
                matches!(id, 1..=15 | 17..=19 | 22..=24)
            );
        }
        for id in [json!(257), json!(-1), json!("1"), json!(null)] {
            assert!(test_id(&json!({"id":id})).is_err());
        }
    }
}
