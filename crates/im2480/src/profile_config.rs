//! IM2480 owns its mutable profile configuration. Legacy package files are inputs,
//! never live write targets. No COM calls or calibration operations occur here.
use crate::{Config, control};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs, io,
    path::{Path, PathBuf},
};
fn err(s: impl std::fmt::Display) -> io::Error {
    io::Error::other(s.to_string())
}
pub fn path(profile: &Path) -> PathBuf {
    profile.join("plugins/im2480/config.json")
}
fn marker(profile: &Path) -> PathBuf {
    profile.join("plugins/im2480/migration.json")
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Migration {
    schema: u32,
    origin: String,
    source: Option<PathBuf>,
    initial: Config,
}
fn checked_marker(profile: &Path) -> io::Result<bool> {
    if !marker(profile).try_exists()? {
        return Ok(false);
    }
    let mut m: Migration = serde_json::from_value(control::read_json(&marker(profile), 16384)?)?;
    if m.schema != 1 || !matches!(m.origin.as_str(), "legacy" | "defaults" | "profile") {
        return Err(err("Invalid/unsupported IM2480 migration marker"));
    }
    m.initial.validate()?;
    Ok(true)
}
pub fn owner(profile: &Path) -> io::Result<fs::File> {
    fs::create_dir_all(profile.join("im2480"))?;
    let f = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(profile.join("im2480/owner.lock"))?;
    f.try_lock().map_err(|_| {
        io::Error::new(
            io::ErrorKind::WouldBlock,
            "IM2480 is running; configuration migration/save requires the stopped owner",
        )
    })?;
    Ok(f)
}
fn optional(p: Option<&Path>) -> io::Result<Option<Config>> {
    match p {
        Some(p) if p.try_exists()? => Config::load(p).map(Some),
        _ => Ok(None),
    }
}
fn template(p: Option<&Path>) -> io::Result<Option<Config>> {
    let Some(p) = p else { return Ok(None) };
    if !p.try_exists()? {
        return Ok(None);
    }
    let mut c: Config = serde_json::from_value(control::read_json(p, 16384)?)?;
    let incomplete = c.port.is_empty();
    if incomplete {
        c.port = "COM1".into();
    }
    c.validate()?;
    if incomplete {
        c.port.clear();
    }
    Ok(Some(c))
}
/// Read-only preview also reports conflicting pre-marker copies. Completed
/// migration never consults an archived package file again.
pub fn inspect(
    profile: &Path,
    legacy: Option<&Path>,
    defaults: Option<&Path>,
) -> io::Result<Value> {
    let target = path(profile);
    let complete = checked_marker(profile)?;
    let current = optional(Some(&target))?;
    if complete {
        let config = current.ok_or_else(|| {
            err("Migrated IM2480 config is missing; restore it, original is not reused")
        })?;
        return Ok(
            json!({"config":config,"file":target,"origin":"profile","migration_complete":true}),
        );
    }
    let old = optional(legacy.filter(|p| *p != target))?;
    if let (Some(a), Some(b)) = (&current, &old)
        && a != b
    {
        return Err(err(
            "IM2480 migration conflict: profile and legacy configurations differ; originals preserved",
        ));
    }
    let (config, origin, source) = if let Some(config) = current {
        (config, "profile", None)
    } else if let Some(config) = old {
        (config, "legacy", legacy)
    } else if let Some(config) = template(defaults)? {
        (config, "defaults", defaults)
    } else {
        return Err(err("IM2480 profile configuration/defaults are missing"));
    };
    Ok(
        json!({"config":config,"file":target,"origin":origin,"source":source,"migration_complete":false}),
    )
}
fn prepare_owned(
    profile: &Path,
    legacy: Option<&Path>,
    defaults: Option<&Path>,
) -> io::Result<Value> {
    let view = inspect(profile, legacy, defaults)?;
    finish_owned(profile, view)
}
fn finish_owned(profile: &Path, view: Value) -> io::Result<Value> {
    if view["migration_complete"] == true {
        return Ok(view);
    }
    let mut config: Config = serde_json::from_value(view["config"].clone())?;
    config.validate()?;
    let target = path(profile);
    if !target.try_exists()? {
        let folder = target.parent().unwrap();
        fs::create_dir_all(folder)?;
        let temporary = folder.join(format!(".migration-{}.tmp", kern_protocol::token()?));
        control::atomic_json(&temporary, &config)?;
        let result = fs::hard_link(&temporary, &target);
        let _ = fs::remove_file(temporary);
        result?;
        #[cfg(unix)]
        fs::File::open(folder)?.sync_all()?;
    }
    if Config::load(&target)? != config {
        return Err(err("IM2480 target changed during migration"));
    }
    let m = Migration {
        schema: 1,
        origin: view["origin"].as_str().unwrap().into(),
        source: serde_json::from_value(view["source"].clone())?,
        initial: config,
    };
    control::atomic_json(&marker(profile), &m)?;
    inspect(profile, None, None)
}
pub fn prepare(
    profile: &Path,
    legacy: Option<&Path>,
    defaults: Option<&Path>,
) -> io::Result<Value> {
    let _owner = owner(profile)?;
    prepare_owned(profile, legacy, defaults)
}
pub fn save_stopped(
    profile: &Path,
    legacy: Option<&Path>,
    defaults: Option<&Path>,
    expected: &Config,
    config: &Config,
) -> io::Result<Value> {
    let _owner = owner(profile)?;
    let mut config = config.clone();
    config.validate()?;
    let mut view = inspect(profile, legacy, defaults)?;
    if serde_json::from_value::<Config>(view["config"].clone())? != *expected {
        return Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "IM2480 settings changed; reload before saving",
        ));
    }
    if config.source_id != expected.source_id {
        return Err(err("Source identity cannot change through this provider"));
    }
    if view["origin"] == "defaults" && !path(profile).try_exists()? {
        view["config"] = serde_json::to_value(&config)?;
        return finish_owned(profile, view);
    }
    prepare_owned(profile, legacy, defaults)?;
    // Keep the existing owner-managed history/slot reservation contract.
    let history = profile.join("im2480/config-history");
    fs::create_dir_all(&history)?;
    if fs::read_dir(&history)?.take(65).count() >= 64 {
        return Err(err("IM2480 configuration history limit (64)"));
    }
    control::atomic_json(
        &history.join(format!("{}.json", kern_protocol::token()?)),
        &json!({"before":expected,"after":config}),
    )?;
    control::atomic_json(&path(profile), &config)?;
    inspect(profile, None, None)
}
/// Legacy manifest arguments are package-relative. Reject traversal rather than
/// searching another installation/profile for a plausible config.
pub fn package_inputs(directory: &Path, args: &[String]) -> io::Result<(Option<PathBuf>, PathBuf)> {
    let mut legacy = None;
    for pair in args.windows(2).filter(|v| v[0] == "--config") {
        if legacy.is_some() {
            return Err(err("Duplicate IM2480 config argument"));
        }
        let p = Path::new(&pair[1]);
        if p.is_absolute()
            || p.components()
                .any(|c| !matches!(c, std::path::Component::Normal(_)))
        {
            return Err(err("Legacy IM2480 config must stay inside its package"));
        }
        legacy = Some(directory.join(p));
    }
    Ok((
        legacy.or_else(|| Some(directory.join("config.json"))),
        directory.join("config.example.json"),
    ))
}
#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> (PathBuf, PathBuf, Config) {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("im-profile-{}", kern_protocol::token().unwrap()));
        fs::create_dir_all(&p).unwrap();
        let p = p.canonicalize().unwrap();
        let old = p.join("legacy.json");
        let mut c: Config =
            serde_json::from_str(include_str!("../../../plugins/im2480/config.example.json"))
                .unwrap();
        c.port = "COM211".into();
        control::atomic_json(&old, &c).unwrap();
        (p, old, c)
    }
    #[test]
    fn blank_default_requires_explicit_setup_without_opening_com() {
        let (p, _, _) = fixture();
        let resource = p.join("default.json");
        fs::write(
            &resource,
            include_str!("../../../plugins/im2480/config.example.json"),
        )
        .unwrap();
        let view = inspect(&p, None, Some(&resource)).unwrap();
        let base: Config = serde_json::from_value(view["config"].clone()).unwrap();
        assert!(base.port.is_empty());
        assert!(prepare(&p, None, Some(&resource)).is_err());
        assert!(!path(&p).exists());
        let mut chosen = base.clone();
        chosen.port = "COM214".into();
        save_stopped(&p, None, Some(&resource), &base, &chosen).unwrap();
        assert_eq!(Config::load(&path(&p)).unwrap(), chosen);
    }
    #[test]
    fn migrates_restarts_and_keeps_old_copy_archival() {
        let (p, old, c) = fixture();
        prepare(&p, Some(&old), None).unwrap();
        let mut n = c.clone();
        n.port = "COM212".into();
        save_stopped(&p, Some(&old), None, &c, &n).unwrap();
        assert_eq!(Config::load(&old).unwrap(), c);
        assert_eq!(
            prepare(&p, Some(&old), None).unwrap()["config"]["port"],
            "COM212"
        );
        fs::remove_file(path(&p)).unwrap();
        assert!(prepare(&p, Some(&old), None).is_err());
    }
    #[test]
    fn crash_between_copy_and_marker_and_conflict() {
        let (p, old, c) = fixture();
        control::atomic_json(&path(&p), &c).unwrap();
        prepare(&p, Some(&old), None).unwrap();
        let (q, other, mut c) = fixture();
        c.port = "COM213".into();
        control::atomic_json(&path(&q), &c).unwrap();
        assert!(prepare(&q, Some(&other), None).is_err());
        assert!(!marker(&q).exists());
    }
    #[test]
    fn owner_invalid_and_unknown_files_are_preserved() {
        let (p, old, c) = fixture();
        let lock = owner(&p).unwrap();
        assert!(prepare(&p, Some(&old), None).is_err());
        assert!(!path(&p).exists());
        drop(lock);
        fs::write(&old, b"{\"schema\":99}").unwrap();
        assert!(prepare(&p, Some(&old), None).is_err());
        assert!(!path(&p).exists());
        control::atomic_json(&old, &c).unwrap();
        prepare(&p, Some(&old), None).unwrap();
        fs::write(marker(&p), b"{\"schema\":99}").unwrap();
        assert!(prepare(&p, Some(&old), None).is_err());
    }
}
