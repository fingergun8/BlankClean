//! Only native code chooses the package URL and retains the verified bytes.
//! The webview can request a version but never supply an installer or a key.
use super::{State, lock, task};
use semver::Version;
use serde_json::{Value, json};
use std::time::Duration;
use tauri::{
    Emitter, Manager,
    utils::{config::BundleType, platform::bundle_type},
};
use tauri_plugin_updater::{Error, Update, UpdaterExt};
use tokio::sync::{Mutex, watch};

const MAX_BYTES: u64 = 256 * 1024 * 1024;
type Reply<T> = Result<T, &'static str>;

struct Pending {
    update: Update,
    size: u64,
    verified: Option<Vec<u8>>,
}
pub struct Updates {
    pending: Mutex<Option<Pending>>,
    cancel: watch::Sender<()>,
}
impl Default for Updates {
    fn default() -> Self {
        Self {
            pending: Mutex::new(None),
            cancel: watch::channel(()).0,
        }
    }
}
impl Updates {
    pub fn cancel(&self) {
        self.cancel.send_replace(());
        if let Ok(mut entry) = self.pending.try_lock() {
            *entry = None;
        }
    }
}

fn allowed(state: &State) -> Reply<()> {
    lock(&state.gate)
        .map_err(|_| "blocked")?
        .allow()
        .map_err(|_| "blocked")
}
fn target() -> Reply<String> {
    let kind = match bundle_type() {
        Some(BundleType::App) => "app",
        Some(BundleType::Msi) => "msi",
        Some(BundleType::Nsis) => "nsis",
        Some(BundleType::Deb) => "deb",
        Some(BundleType::Rpm) => "rpm",
        Some(BundleType::AppImage) => "appimage",
        _ => return Err("unsupported"),
    };
    Ok(format!(
        "{}-{kind}",
        tauri_plugin_updater::target().ok_or("unsupported")?
    ))
}
fn newer(current: &Version, next: &Version) -> bool {
    next.pre.is_empty() && next.build.is_empty() && next.cmp_precedence(current).is_gt()
}
fn asset_ok(version: &str, url: &str, target: &str) -> bool {
    let base = format!("https://github.com/tbhworld/BlankClean/releases/download/v{version}/");
    let Some(name) = url.strip_prefix(&base) else {
        return false;
    };
    let ext = match target.rsplit('-').next() {
        Some("app") => ".app.tar.gz",
        Some("msi") => ".msi",
        Some("nsis") => "setup.exe",
        Some("deb") => ".deb",
        Some("rpm") => ".rpm",
        Some("appimage") => ".AppImage",
        _ => return false,
    };
    name.starts_with("BlankClean")
        && name.ends_with(ext)
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-+".contains(&c))
}
fn failure(e: Error) -> &'static str {
    match e {
        Error::ReleaseNotFound => "unavailable",
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::SignedVersionMismatch { .. }
        | Error::MissingSignedVersion => "signature",
        Error::Reqwest(_) | Error::Network(_) => "network",
        _ => "invalid",
    }
}

fn published_version(current: &Version, info: &Value) -> Reply<Option<Version>> {
    if info["prerelease"] != false || info["draft"] != false {
        return Err("invalid");
    }
    let tag = info["tag_name"].as_str().ok_or("invalid")?;
    let release = Version::parse(tag.strip_prefix('v').ok_or("invalid")?).map_err(|_| "invalid")?;
    if !newer(current, &release) {
        return Ok(None);
    }
    if !info["assets"]
        .as_array()
        .is_some_and(|files| files.iter().any(|f| f["name"] == "latest.json"))
    {
        return Err("unavailable");
    }
    Ok(Some(release))
}

// A version lookup does not download any assets or change their download counts.
async fn latest(current: &Version) -> Reply<Option<Version>> {
    // reqwest's rustls-no-provider feature requires an explicit provider before the first request.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[allow(
            deprecated,
            reason = "Use the same ring provider as Tauri updater 2.12 on all desktop platforms"
        )]
        let provider = rustls::crypto::ring::default_provider();
        let _ = provider.install_default();
    }
    let response = reqwest::Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(15))
        .user_agent("BlankClean-Updater")
        .build()
        .map_err(|_| "network")?
        .get("https://api.github.com/repos/tbhworld/BlankClean/releases/latest")
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| "network")?;
    if !response.status().is_success() {
        return Err("unavailable");
    }
    let info: Value = response.json().await.map_err(|_| "invalid")?;
    published_version(current, &info)
}

#[tauri::command]
pub async fn check_update(app: tauri::AppHandle) -> Reply<Option<Value>> {
    let state = app.state::<State>();
    let mut cancelled = state.updates.cancel.subscribe();
    allowed(&state)?;
    let mut entry = state.updates.pending.try_lock().map_err(|_| "busy")?;
    let platform = target()?;
    let announced = tokio::select! {
        biased;
        _=cancelled.changed()=>return Err("blocked"),
        result=latest(&app.package_info().version)=>result?
    };
    let Some(announced) = announced else {
        *entry = None;
        return Ok(None);
    };
    allowed(&state)?;
    let updater = app
        .updater_builder()
        .target(platform.clone())
        .timeout(Duration::from_secs(18))
        .version_comparator(|current, release| newer(&current, &release.version))
        .build()
        .map_err(failure)?;
    let result = tokio::select! {
        biased;
        _=cancelled.changed()=>return Err("blocked"),
        result=updater.check()=>result.map_err(failure)?
    };
    allowed(&state)?;
    let Some(mut update) = result else {
        *entry = None;
        return Ok(None);
    };
    let size = update.raw_json["platforms"][&platform]["size"]
        .as_u64()
        .ok_or("invalid")?;
    if update.version != announced.to_string()
        || !(1..=MAX_BYTES).contains(&size)
        || update.signature.is_empty()
        || !asset_ok(&update.version, update.download_url.as_str(), &platform)
    {
        return Err("invalid");
    }
    let verified = entry
        .take()
        .filter(|previous| {
            previous.update.version == update.version
                && previous.update.signature == update.signature
                && previous.size == size
        })
        .and_then(|p| p.verified);
    let response = json!({"version":update.version,"notes":update.body.as_deref().unwrap_or("").chars().take(4000).collect::<String>(),
        "size":size,"ready":verified.is_some(),"manualRpm":platform.ends_with("-rpm")});
    update.timeout = Some(Duration::from_secs(300));
    *entry = Some(Pending {
        update,
        size,
        verified,
    });
    Ok(Some(response))
}

#[tauri::command]
pub async fn download_update(app: tauri::AppHandle, version: String) -> Reply<()> {
    let state = app.state::<State>();
    let mut cancelled = state.updates.cancel.subscribe();
    allowed(&state)?;
    let mut entry = state.updates.pending.try_lock().map_err(|_| "busy")?;
    let p = entry
        .as_mut()
        .filter(|p| p.update.version == version)
        .ok_or("stale")?;
    if p.verified.is_some() {
        return Ok(());
    }
    let mut received = 0u64;
    let mut percent = 0u64;
    let size = p.size;
    let (abort, mut too_large) = watch::channel(());
    let bytes = tokio::select! {
        biased;
        _=cancelled.changed()=>return Err("blocked"),
        _=too_large.changed()=>return Err("invalid"),
        result=p.update.download(|chunk,total|{
            received+=chunk as u64;
            if received>size || total.is_some_and(|s|s!=size) {abort.send_replace(());return;}
            let step=received*100/size;
            if step>percent {
                percent=step;
                let _=app.emit("update-progress",step);
            }
        },||{})=>result.map_err(failure)?
    };
    allowed(&state)?;
    if bytes.len() as u64 != size {
        return Err("invalid");
    }
    // download() verifies the detached signature including its signed version.
    p.verified = Some(bytes);
    Ok(())
}

// Only the native updater selects the directory, filename and verified payload.
// Publish the complete file atomically, never replacing an existing download.
#[cfg(any(target_os = "linux", test))]
fn save_rpm(dir: &std::path::Path, version: &Version, bytes: &[u8]) -> Reply<String> {
    use std::io::{ErrorKind, Write};
    if !bytes.starts_with(&[0xed, 0xab, 0xee, 0xdb])
        || !version.pre.is_empty()
        || !version.build.is_empty()
    {
        return Err("invalid");
    }
    let mut temp = tempfile::NamedTempFile::new_in(dir).map_err(|_| "save")?;
    temp.write_all(bytes)
        .and_then(|_| temp.as_file().sync_all())
        .map_err(|_| "save")?;
    for n in 0..100 {
        let suffix = if n == 0 {
            String::new()
        } else {
            format!("-{n}")
        };
        let name = format!("BlankClean-{version}{suffix}.rpm");
        match temp.persist_noclobber(dir.join(&name)) {
            Ok(_) => return Ok(name),
            Err(err) if err.error.kind() == ErrorKind::AlreadyExists => temp = err.file,
            Err(_) => return Err("save"),
        }
    }
    Err("save")
}

#[tauri::command]
pub async fn install_update(app: tauri::AppHandle, version: String) -> Reply<Option<String>> {
    let state = app.state::<State>();
    let mut entry = state.updates.pending.try_lock().map_err(|_| "busy")?;
    allowed(&state)?;
    if lock(&state.robot)
        .map_err(|_| "busy")?
        .as_ref()
        .is_some_and(|r| r.remote || r.bit_active())
    {
        return Err("busy");
    }
    let p = entry
        .as_mut()
        .filter(|p| p.update.version == version)
        .ok_or("stale")?;
    let bytes = p.verified.take().ok_or("stale")?;
    // Avoid Tauri's second password prompt after a failed pkexec rpm -U.
    // DNF runs separately under the user's normal system policy.
    #[cfg(any(target_os = "linux", test))]
    if matches!(bundle_type(), Some(BundleType::Rpm)) {
        let dir = app.path().download_dir().map_err(|_| "save")?;
        let release = Version::parse(&p.update.version).map_err(|_| "invalid")?;
        let file = tauri::async_runtime::spawn_blocking(move || save_rpm(&dir, &release, &bytes))
            .await
            .map_err(|_| "save")??;
        *entry = None;
        return Ok(Some(file));
    }
    let update = p.update.clone();
    task(move || update.install(bytes).map_err(|_| "install".to_string()))
        .await
        .map_err(|_| "install")?;
    *entry = None;
    // Windows exits into its native installer. macOS and Linux restart here.
    #[cfg(not(windows))]
    app.request_restart();
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rpm_save_never_overwrites_or_accepts_unexpected_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let version = Version::parse("1.5.2").unwrap();
        let bytes = [0xed, 0xab, 0xee, 0xdb, 1];
        assert_eq!(save_rpm(dir.path(), &version, b"wrong"), Err("invalid"));
        let first = save_rpm(dir.path(), &version, &bytes).unwrap();
        assert_eq!(first, "BlankClean-1.5.2.rpm");
        let next = save_rpm(dir.path(), &version, &bytes[..4]).unwrap();
        assert_eq!(next, "BlankClean-1.5.2-1.rpm");
        assert_eq!(std::fs::read(dir.path().join(first)).unwrap(), bytes);
        assert_eq!(std::fs::read(dir.path().join(next)).unwrap(), bytes[..4]);
        assert_eq!(dir.path().read_dir().unwrap().count(), 2);
    }
    #[test]
    fn only_new_stable_releases() {
        let current = Version::parse("1.4.0-beta.2").unwrap();
        for v in ["1.3.0", "1.4.0-beta.2", "1.5.0-rc.3", "1.5.0+fork"] {
            assert!(!newer(&current, &Version::parse(v).unwrap()))
        }
        let stable = Version::parse("1.4.0").unwrap();
        assert!(newer(&current, &stable));
        assert!(!newer(&stable, &stable));
    }
    #[test]
    fn pre_manifest_release_and_missing_assets() {
        let current = Version::parse("1.4.0-beta.2").unwrap();
        let mut info = json!({"tag_name":"v1.3.0","draft":false,"prerelease":false,"assets":[]});
        assert_eq!(published_version(&current, &info), Ok(None));
        info["tag_name"] = json!("v1.4.0");
        assert_eq!(published_version(&current, &info), Err("unavailable"));
        info["assets"] = json!([{"name":"latest.json"}]);
        assert_eq!(
            published_version(&current, &info)
                .unwrap()
                .unwrap()
                .to_string(),
            "1.4.0"
        );
        info["draft"] = json!(true);
        assert!(published_version(&current, &info).is_err());
    }
    #[test]
    fn repository_version_and_format_are_pinned() {
        let url = "https://github.com/tbhworld/BlankClean/releases/download/v1.4.0/BlankClean-macOS-arm64.app.tar.gz";
        let target = "darwin-aarch64-app";
        assert!(asset_ok("1.4.0", url, target));
        assert!(!asset_ok("1.4.1", url, target));
        assert!(!asset_ok("1.4.0", url, "windows-x86_64-msi"));
        for bad in [
            url.replace("tbhworld", "other"),
            url.replace("https", "http"),
            url.replace("macOS", "../malicious"),
            url.replace("macOS", "?url=other"),
        ] {
            assert!(!asset_ok("1.4.0", &bad, target))
        }
    }
}

#[cfg(all(test, target_os = "macos"))]
#[test]
#[ignore = "Run using tests/update_flow.py with an ephemeral test key"]
fn signed_install_fixture() {
    use std::{env, fs, path::PathBuf};
    use tauri::test::{mock_builder, mock_context, noop_assets};
    let temp = PathBuf::from(env::var("BC_TEST_PATH").unwrap());
    let origin = env::var("BC_TEST_ENDPOINT").unwrap();
    assert!(origin.starts_with("http://127.0.0.1:"));
    let dest = temp.join("target/BlankClean.app/Contents/MacOS/BlankClean");
    fs::create_dir(temp.join("target")).unwrap();
    fs::create_dir_all(dest.parent().unwrap()).unwrap();
    fs::write(&dest, "old version").unwrap();
    let mut context = mock_context(noop_assets());
    let config: Value =
        serde_json::from_slice(&fs::read(temp.join("tauri.conf.json")).unwrap()).unwrap();
    let mut settings = config["plugins"]["updater"].clone();
    assert_eq!(settings["requireSignedVersion"], true);
    settings["dangerousInsecureTransportProtocol"] = json!(true);
    context
        .config_mut()
        .plugins
        .0
        .insert("updater".into(), settings);
    let app = mock_builder()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(context)
        .unwrap();
    tauri::async_runtime::block_on(async {
        for route in ["tamper", "wrong-version", "good"] {
            let client = app
                .updater_builder()
                .target("darwin-aarch64-app")
                .endpoints(vec![format!("{origin}/{route}").parse().unwrap()])
                .unwrap()
                .executable_path(dest.clone())
                .timeout(Duration::from_secs(8))
                .build()
                .unwrap();
            let update = client.check().await.unwrap().unwrap();
            let bytes = update.download(|_, _| {}, || {}).await;
            if route == "good" {
                update.install(bytes.unwrap()).unwrap();
            } else {
                assert_eq!(failure(bytes.unwrap_err()), "signature");
                assert_eq!(fs::read(&dest).unwrap(), b"old version");
            }
        }
    })
}
