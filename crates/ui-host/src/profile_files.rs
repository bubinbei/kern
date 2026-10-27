//! Bounded profile JSON and nonblocking file ownership; no device dependency.
use serde_json::Value;
use std::{fs, io, io::Read, path::Path};

pub fn read(path: &Path, limit: usize) -> io::Result<Value> {
    let mut bytes = Vec::new();
    fs::File::open(path)?
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() > limit {
        return Err(io::Error::other("Profile document exceeds size limit"));
    }
    serde_json::from_slice(&bytes).map_err(io::Error::other)
}

pub fn lock(profile: &Path, name: &str) -> io::Result<fs::File> {
    fs::create_dir_all(profile)?;
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(profile.join(name))?;
    file.try_lock()
        .map_err(|_| io::Error::new(io::ErrorKind::WouldBlock, "Profile settings busy"))?;
    Ok(file)
}

pub fn write(path: &Path, value: &Value) -> io::Result<()> {
    kern_backup::atomic_json(path, value, true)
}

pub fn fields(value: &Value, names: &[&str]) -> bool {
    value
        .as_object()
        .is_some_and(|v| v.len() == names.len() && names.iter().all(|n| v.contains_key(*n)))
}

pub fn id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
}

pub fn conflict() -> io::Error {
    io::Error::new(
        io::ErrorKind::AlreadyExists,
        "Настройки изменены в другом окне. Перечитайте сохранённый вариант.",
    )
}

pub fn error(error: io::Error, fallback: &str) -> Value {
    let code = match error.kind() {
        io::ErrorKind::WouldBlock => "busy",
        io::ErrorKind::AlreadyExists => "revision_conflict",
        _ => fallback,
    };
    serde_json::json!({"result":"error","code":code,"message":error.to_string()})
}
