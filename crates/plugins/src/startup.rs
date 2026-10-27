//! Desired startup is durable configuration; current process intent is separate.
use kern_protocol::StartupPolicy;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
pub const FILE: &str = "startup-policy.json";
pub const MARKER: &str = "profile-schema.json";
fn err(s: impl std::fmt::Display) -> io::Error {
    io::Error::other(s.to_string())
}
pub fn read_json<T: serde::de::DeserializeOwned>(p: &Path) -> io::Result<T> {
    let mut bytes = vec![];
    fs::File::open(p)?.take(16385).read_to_end(&mut bytes)?;
    if bytes.len() > 16384 {
        return Err(err("Profile metadata exceeds 16 KiB"));
    }
    serde_json::from_slice(&bytes).map_err(err)
}
pub fn atomic(p: &Path, v: &impl Serialize, replace: bool) -> io::Result<()> {
    let parent = p.parent().ok_or_else(|| err("Missing metadata parent"))?;
    fs::create_dir_all(parent)?;
    let temp = parent.join(format!(".profile-{}.tmp", kern_protocol::token()?));
    let result = (|| {
        let mut f = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp)?;
        f.write_all(&serde_json::to_vec_pretty(v)?)?;
        f.sync_all()?;
        drop(f);
        if replace {
            fs::rename(&temp, p)?;
        } else {
            fs::hard_link(&temp, p)?;
            fs::remove_file(&temp)?;
        }
        #[cfg(unix)]
        fs::File::open(parent)?.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}
fn lock(p: &Path) -> io::Result<fs::File> {
    fs::create_dir_all(p)?;
    let f = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(p.join("startup-policy.lock"))?;
    f.try_lock()
        .map_err(|_| io::Error::new(io::ErrorKind::WouldBlock, "Startup settings busy"))?;
    Ok(f)
}
fn valid(p: &StartupPolicy) -> io::Result<()> {
    if p.schema != 1
        || !matches!(p.origin.as_str(), "new" | "legacy")
        || p.plugins.len() > 32
        || p.plugins.keys().any(|id| {
            matches!(id.as_str(), "kern.shell" | "kern.ui-host")
                || id.is_empty()
                || id.len() > 64
                || !id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"_.-".contains(&c))
        })
    {
        return Err(err(
            "Invalid/unsupported startup policy; original preserved",
        ));
    }
    Ok(())
}
pub fn read(profile: &Path) -> io::Result<StartupPolicy> {
    let p = read_json(&profile.join(FILE))?;
    valid(&p)?;
    if profile.join(MARKER).try_exists()? {
        let m: Marker = read_json(&profile.join(MARKER))?;
        if m.schema != 1 || m.startup_import != p.origin {
            return Err(err(
                "Invalid/unsupported profile schema; automatic startup refused",
            ));
        }
    }
    Ok(p)
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Marker {
    schema: u32,
    startup_import: String,
    #[serde(default)]
    startup_initialized: bool,
}
pub fn ensure(profile: &Path, legacy_history: bool) -> io::Result<StartupPolicy> {
    let _lock = lock(profile)?;
    // Marker precedes history/policy. A crash cannot turn a fresh headless profile
    // into an old installation whose hardware startup should be imported.
    let marker = profile.join(MARKER);
    let (origin, complete) = if marker.try_exists()? {
        let m: Marker = read_json(&marker)?;
        if m.schema != 1 || !matches!(m.startup_import.as_str(), "new" | "legacy") {
            return Err(err("Unsupported profile metadata; original preserved"));
        }
        (m.startup_import, m.startup_initialized)
    } else {
        let origin = if profile.join(FILE).try_exists()? {
            read(profile)?.origin
        } else if legacy_history {
            "legacy".into()
        } else {
            "new".into()
        };
        atomic(
            &marker,
            &Marker {
                schema: 1,
                startup_import: origin.clone(),
                startup_initialized: false,
            },
            false,
        )?;
        (origin, false)
    };
    let policy = if profile.join(FILE).try_exists()? {
        read(profile)?
    } else {
        if complete {
            return Err(err(
                "Initialized startup policy is missing; restore it instead of recreating defaults",
            ));
        }
        let plugins = ["processor", "csv", "backup", "charts", "im2480"]
            .into_iter()
            .map(|id| (id.to_owned(), id != "im2480" || origin == "legacy"))
            .collect();
        let policy = StartupPolicy {
            schema: 1,
            revision: 0,
            origin: origin.clone(),
            plugins,
        };
        atomic(&profile.join(FILE), &policy, false)?;
        read(profile)?
    };
    if !complete {
        atomic(
            &marker,
            &Marker {
                schema: 1,
                startup_import: origin,
                startup_initialized: true,
            },
            true,
        )?;
    }
    Ok(policy)
}
pub fn save(
    profile: &Path,
    expected: u64,
    plugins: BTreeMap<String, bool>,
) -> io::Result<StartupPolicy> {
    let _lock = lock(profile)?;
    let mut p = read(profile)?;
    if p.revision != expected {
        return Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "Startup policy changed; reload before saving",
        ));
    }
    p.plugins = plugins;
    p.revision = p
        .revision
        .checked_add(1)
        .ok_or_else(|| err("Startup revision overflow"))?;
    valid(&p)?;
    atomic(&profile.join(FILE), &p, true)?;
    read(profile)
}
pub fn has_history(profile: &Path) -> bool {
    profile.join("measurements.redb").exists()
        || profile.join("history-manifest.json").exists()
        || profile.join("journal").exists()
}
/// Existing portable profiles stay in place. New installs keep user data outside
/// the executable package; explicit --profile always overrides this choice.
pub fn default_profile(root: &Path) -> io::Result<PathBuf> {
    let portable = root.join("data/prototype");
    if has_history(&portable) || portable.join(FILE).exists() {
        return Ok(portable);
    }
    Ok(PathBuf::from(
        std::env::var_os("LOCALAPPDATA").ok_or_else(|| err("Set --profile or LOCALAPPDATA"))?,
    )
    .join("Kern/profiles/default"))
}
#[cfg(test)]
mod tests {
    use super::*;
    fn folder() -> PathBuf {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("startup-{}", kern_protocol::token().unwrap()));
        fs::create_dir_all(&p).unwrap();
        p
    }
    #[test]
    fn fresh_headless_crash_and_legacy_are_distinct() {
        let a = folder();
        let p = ensure(&a, false).unwrap();
        assert!(!p.plugins["im2480"]);
        fs::remove_file(a.join(FILE)).unwrap();
        assert!(ensure(&a, true).is_err());
        atomic(
            &a.join(MARKER),
            &Marker {
                schema: 1,
                startup_import: "new".into(),
                startup_initialized: false,
            },
            true,
        )
        .unwrap();
        assert!(!ensure(&a, true).unwrap().plugins["im2480"]);
        let b = folder();
        assert!(ensure(&b, true).unwrap().plugins["im2480"]);
        assert_ne!(a, b);
    }
    #[test]
    fn conflict_invalid_and_required_shell_preserve_original() {
        let a = folder();
        let p = ensure(&a, false).unwrap();
        let mut values = p.plugins;
        values.insert("csv".into(), false);
        assert_eq!(save(&a, 0, values.clone()).unwrap().revision, 1);
        assert!(save(&a, 0, values.clone()).is_err());
        values.insert("kern.shell".into(), false);
        assert!(save(&a, 1, values).is_err());
        fs::write(a.join(FILE), b"{\"schema\":99}").unwrap();
        let bytes = fs::read(a.join(FILE)).unwrap();
        assert!(ensure(&a, true).is_err());
        assert_eq!(fs::read(a.join(FILE)).unwrap(), bytes);
    }
}
