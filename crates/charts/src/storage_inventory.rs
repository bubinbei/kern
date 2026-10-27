//! Presentation-only inventory. No archive content reads, database opens or writes.
use kern_protocol::{Endpoint, Reply, Request, call};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, VecDeque},
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn error(e: impl std::fmt::Display) -> io::Error {
    io::Error::other(e.to_string())
}
#[derive(Default)]
struct Scan {
    root: PathBuf,
    pending: VecDeque<(PathBuf, usize)>,
    dir: Option<(fs::ReadDir, usize)>,
    bytes: u64,
    entries: usize,
    done: bool,
    problem: Option<String>,
    started: u64,
}
impl Scan {
    fn step(&mut self, root: &Path) -> Value {
        if self.root != root || self.done {
            *self = Self {
                root: root.into(),
                pending: VecDeque::from([(root.into(), 0)]),
                started: now(),
                ..Default::default()
            };
        }
        let start = Instant::now();
        let mut count = 0;
        while count < 400 && start.elapsed() < Duration::from_millis(40) && !self.done {
            if self.dir.is_none() {
                let Some((path, depth)) = self.pending.pop_front() else {
                    self.done = true;
                    break;
                };
                match regular(&path).and_then(|_| fs::read_dir(&path)) {
                    Ok(dir) => self.dir = Some((dir, depth)),
                    Err(e) => {
                        self.problem = Some(e.to_string());
                        continue;
                    }
                }
            }
            let (dir, depth) = self.dir.as_mut().unwrap();
            match dir.next() {
                None => self.dir = None,
                Some(item) => {
                    count += 1;
                    self.entries += 1;
                    let result = (|| -> io::Result<()> {
                        let item = item?;
                        let m = regular(&item.path())?;
                        if m.is_file() {
                            self.bytes = self
                                .bytes
                                .checked_add(m.len())
                                .ok_or_else(|| error("Size overflow"))?;
                        } else if m.is_dir() {
                            if *depth >= 4 || self.pending.len() >= 256 {
                                return Err(error("Directory depth/queue limit"));
                            }
                            self.pending.push_back((item.path(), *depth + 1));
                        }
                        Ok(())
                    })();
                    if let Err(e) = result {
                        self.problem = Some(e.to_string());
                    }
                }
            }
        }
        json!({"bytes":if self.done&&self.problem.is_none(){Some(self.bytes)}else{None},"measured_bytes":self.bytes,
            "state":if self.problem.is_some(){"incomplete"}else if self.done{"estimate"}else{"counting"},
            "error":self.problem,"entries":self.entries,"started_at":self.started,"updated_at":now()})
    }
}
fn regular(path: &Path) -> io::Result<fs::Metadata> {
    // Check ancestors too: a regular final file can still sit below a junction.
    let mut result = None;
    for p in path.ancestors() {
        let m = fs::symlink_metadata(p)?;
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes() & 0x400 != 0 {
                return Err(error("Reparse point is not allowed"));
            }
        }
        if m.is_symlink() {
            return Err(error("Symbolic link is not allowed"));
        }
        if result.is_none() {
            result = Some(m);
        }
    }
    result.ok_or_else(|| error("Missing filesystem path"))
}
fn backup_report(profile: &Path) -> Option<kern_backup::WriterStatus> {
    kern_backup::status(profile)
}
fn backup_root(
    profile: &Path,
    s: &kern_backup::Settings,
    report: &kern_backup::WriterStatus,
) -> io::Result<PathBuf> {
    let root = if report.archive_root.is_empty() && report.layout.is_empty() {
        Path::new(&report.file)
            .parent()
            .ok_or_else(|| error("Missing legacy writer folder"))?
            .to_path_buf()
    } else {
        PathBuf::from(&report.archive_root)
    };
    let file = Path::new(&report.file);
    if !root.is_absolute()
        || !file.is_absolute()
        || root
            .components()
            .chain(file.components())
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err(error("Invalid writer path"));
    }
    let base = if report.layout == "hourly_v2" {
        root.parent()
            .ok_or_else(|| error("Missing archive parent"))?
    } else {
        root.as_path()
    };
    // A last writer report may refer to the previous saved destination. It is
    // admitted only in this profile's default folder or identity-namespaced folder.
    if base != profile.join("backup")
        && (s.profile_id.is_empty()
            || base.file_name() != Some(std::ffi::OsStr::new(&format!("kern-{}", s.profile_id))))
    {
        return Err(error("Writer root does not belong to this profile"));
    }
    if report.layout == "hourly_v2" && root.file_name() != Some(std::ffi::OsStr::new("hourly-v2")) {
        return Err(error("Invalid hourly archive root"));
    }
    if !file.starts_with(&root)
        || !matches!(
            file.extension().and_then(|v| v.to_str()),
            Some("kbk" | "jsonl")
        )
    {
        return Err(error("Writer file outside archive root"));
    }
    Ok(root)
}
fn fixed(profile: &Path, id: &str) -> Option<PathBuf> {
    if id == "csv" {
        return Some(profile.join("exports").join("parameters.csv"));
    }
    Some(profile.join(match id {
        "profile" => "",
        "logs" => "logs",
        "presentation" => "presentation-settings.json",
        "annotations" => "chart-annotations.json",
        "backup_config" => "backup-settings.json",
        "startup" => "startup-policy.json",
        "profile_schema" => "profile-schema.json",
        "im_config" => "plugins/im2480/config.json",
        "im_migration" => "plugins/im2480/migration.json",
        "presets" => "parameter-presets",
        "primary_journal" => "journal",
        "manifest" => "history-manifest.json",
        _ => return None,
    }))
}
fn resolve(profile: &Path, id: &str) -> io::Result<PathBuf> {
    if let Some(path) = fixed(profile, id) {
        return Ok(path);
    }
    if id == "primary" {
        return kern_engine::storage::collection_inventory(profile)?
            .and_then(|v| v["active_path"].as_str().map(PathBuf::from))
            .ok_or_else(|| error("Primary history unavailable"));
    }
    let s = kern_backup::read_settings(profile)?;
    if id == "backup_configured" {
        return Ok(if s.layout == kern_backup::Layout::HourlyV2 {
            s.path(profile)
        } else {
            s.folder(profile)
        });
    }
    if id == "backup_legacy" {
        return Ok(s.folder(profile));
    }
    let report =
        backup_report(profile).ok_or_else(|| error("Writer has not reported an artifact"))?;
    let root = backup_root(profile, &s, &report)?;
    match id {
        "backup_collection" => Ok(root),
        "backup" => Ok(PathBuf::from(report.file)),
        "backup_tail" if report.layout == "hourly_v2" => {
            Ok(PathBuf::from(&report.file).with_extension("tail"))
        }
        _ => Err(error("Unknown artifact ID")),
    }
}
pub fn action(profile: &Path, body: &[u8]) -> io::Result<Value> {
    use std::sync::atomic::{AtomicBool, Ordering};
    static ACTIVE: AtomicBool = AtomicBool::new(false);
    if ACTIVE
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err(error("File action already in progress"));
    }
    struct Guard;
    impl Drop for Guard {
        fn drop(&mut self) {
            ACTIVE.store(false, Ordering::Release);
        }
    }
    let _guard = Guard;
    let value: Value = serde_json::from_slice(body)?;
    let map = value
        .as_object()
        .filter(|v| v.len() == 2 && v.contains_key("artifact_id") && v.contains_key("action"))
        .ok_or_else(|| error("Expected artifact ID and action only"))?;
    let id = map["artifact_id"]
        .as_str()
        .filter(|s| s.len() <= 64)
        .ok_or_else(|| error("Invalid artifact ID"))?;
    let action = map["action"]
        .as_str()
        .filter(|a| matches!(*a, "open_folder" | "show_file"))
        .ok_or_else(|| error("Invalid file action"))?;
    let path = resolve(profile, id)?;
    regular(&path)?;
    let m = fs::metadata(&path)?;
    if action == "show_file" && !m.is_file() {
        return Err(error("Artifact is not a file"));
    }
    let reply = crate::native_files::call(&json!({"operation":action,"paths":[path]}))?;
    Ok(json!({"result":"file_action","artifact_id":id,"action":action,"native":reply}))
}
fn row(id: &str, owner: &str, kind: &str, path: Option<PathBuf>) -> Value {
    let mut v = json!({"artifact_id":id,"owner_instance_id":owner,"kind":kind,"actual_path":path,
        "configured_path":null,"bytes":null,"collection_bytes":null,"free_bytes":null,"volume_id":null,
        "updated_at":now(),"state":"unknown","error":null,"can_reveal":false,"is_dir":false});
    if let Some(path) = path {
        match regular(&path) {
            Ok(m) => {
                v["state"] = json!("available");
                v["can_reveal"] = json!(true);
                v["is_dir"] = json!(m.is_dir());
                if m.is_file() {
                    v["bytes"] = json!(m.len());
                }
            }
            Err(e) => {
                v["state"] = json!(if e.kind() == io::ErrorKind::NotFound {
                    "missing"
                } else {
                    "unavailable"
                });
                v["error"] = json!(e.to_string());
            }
        }
    }
    v
}
fn build(profile: &Path, e: &Endpoint, scans: &mut BTreeMap<String, Scan>) -> Value {
    let mut rows = vec![];
    let mut primary = row("primary", "core", "Основная история", None);
    match kern_engine::storage::collection_inventory(profile) {
        Ok(Some(v)) => {
            primary = row(
                "primary",
                "core",
                "Основная история",
                v["active_path"].as_str().map(PathBuf::from),
            );
            primary["collection_bytes"] = v["collection_bytes"].clone();
            primary["details"] = json!({"segment_bytes":v["segment_bytes"],"segments":v["segments"],"collection_id":v["collection_id"]});
        }
        Ok(None) => {
            // A legacy journal is a distinct known format, not a guessed redb file.
            primary = row(
                "primary_journal",
                "core",
                "Основная история (журнал)",
                Some(profile.join("journal")),
            );
            if primary["can_reveal"] == true {
                primary["scan"] = scans
                    .entry("journal".into())
                    .or_default()
                    .step(&profile.join("journal"));
                primary["collection_bytes"] = primary["scan"]["bytes"].clone();
            }
        }
        Err(err) => primary["error"] = json!(err.to_string()),
    }
    primary["recording"] = match call(e, Request::Status) {
        Ok(Reply::Status { status }) => {
            json!({"position":status.event_sequence.to_string(),"pending_write":status.pending_write,"error":status.disk_error,"raw_batches":status.raw_batches})
        }
        Ok(_) => json!({"error":"Unexpected core status"}),
        Err(e) => json!({"error":e.to_string()}),
    };
    rows.push(primary);
    rows.push(row(
        "manifest",
        "core",
        "Каталог сегментов",
        fixed(profile, "manifest"),
    ));
    let settings = kern_backup::read_settings(profile);
    match settings {
        Ok(s) => {
            let configured = if s.layout == kern_backup::Layout::HourlyV2 {
                s.path(profile)
            } else {
                s.folder(profile)
            };
            let mut configured_row = row(
                "backup_configured",
                "backup",
                "Резерв: сохранённое назначение",
                Some(configured.clone()),
            );
            configured_row["configured_path"] = json!(configured);
            configured_row["details"] = json!({"saved_revision":s.revision,"compression":s.compression,"layout":s.layout,"parameters_seconds":10,"raw":"all"});
            rows.push(configured_row);
            if let Some(report) = backup_report(profile) {
                match backup_root(profile, &s, &report) {
                    Ok(root) => {
                        let mut active = row(
                            "backup",
                            "backup",
                            "Резерв: файл писателя",
                            Some(PathBuf::from(&report.file)),
                        );
                        active["configured_path"] = json!(s.path(profile));
                        let fresh = report.core_pid == e.pid
                            && now().saturating_sub(report.updated_unix_ms) <= 5000
                            && report.updated_unix_ms <= now() + 1000;
                        active["recording"] = json!({"state":if fresh{"reported"}else{"stale"},"owner_instance_id":format!("backup:{}:{}",report.core_pid,report.pid),"position":report.position.to_string(),"through":report.through.to_string(),"lag":report.through.saturating_sub(report.position),"active_revision":report.active_revision,"error":report.error,"updated_at":report.updated_unix_ms});
                        active["owner_instance_id"] =
                            active["recording"]["owner_instance_id"].clone();
                        let tail = if report.layout == "hourly_v2" {
                            Some(row(
                                "backup_tail",
                                "backup",
                                "Резерв: несжатый хвост",
                                Some(PathBuf::from(&report.file).with_extension("tail")),
                            ))
                        } else {
                            None
                        };
                        active["pair_bytes"] = match (
                            active["bytes"].as_u64(),
                            tail.as_ref().and_then(|v| v["bytes"].as_u64()),
                        ) {
                            (Some(a), Some(b)) => json!(a.saturating_add(b)),
                            (Some(a), None) if tail.is_none() => json!(a),
                            _ => Value::Null,
                        };
                        rows.push(active);
                        if let Some(tail) = tail {
                            rows.push(tail);
                        }
                        let mut collection = row(
                            "backup_collection",
                            "backup",
                            "Резерв: текущая коллекция",
                            Some(root.clone()),
                        );
                        if collection["can_reveal"] == true {
                            collection["scan"] =
                                scans.entry("backup".into()).or_default().step(&root);
                            collection["collection_bytes"] = collection["scan"]["bytes"].clone();
                        }
                        rows.push(collection);
                    }
                    Err(err) => {
                        let mut v = row(
                            "backup",
                            "backup",
                            "Резерв: недопустимый отчёт писателя",
                            None,
                        );
                        v["error"] = json!(err.to_string());
                        rows.push(v);
                    }
                }
            } else {
                rows.push(row(
                    "backup",
                    "backup",
                    "Резерв: писатель ещё не сообщил файл",
                    None,
                ));
            }
            let mut old = row(
                "backup_legacy",
                "backup",
                "Старые резервные архивы",
                Some(s.folder(profile)),
            );
            // Only known legacy siblings, never recurse into hourly-v2 a second time.
            let mut size = 0;
            let mut count = 0;
            let mut failures = vec![];
            for file in ["events.jsonl", "events.kbk"] {
                let p = s.folder(profile).join(file);
                match regular(&p) {
                    Ok(m) if m.is_file() => {
                        size += m.len();
                        count += 1;
                    }
                    Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                    Err(e) => failures.push(e.to_string()),
                    _ => failures.push("Invalid legacy artifact".into()),
                }
            }
            if s.layout == kern_backup::Layout::Legacy {
                old["state"] = json!("included");
                old["note"] =
                    json!("Legacy-файлы входят в текущую коллекцию; отдельно не складывать.");
            } else {
                old["collection_bytes"] = if failures.is_empty() {
                    json!(size)
                } else {
                    Value::Null
                };
                old["note"] = json!(format!(
                    "Известных legacy-файлов: {count}. Другие прежние внешние папки автоматически не разыскиваются."
                ));
            }
            if !failures.is_empty() {
                old["error"] = json!(failures.join("; "));
            }
            rows.push(old);
        }
        Err(e) => {
            let mut v = row(
                "backup_configured",
                "backup",
                "Резерв: ошибка настроек",
                None,
            );
            v["error"] = json!(e.to_string());
            rows.push(v);
        }
    }
    let mut csv = row("csv", "csv", "Экспорт CSV", fixed(profile, "csv"));
    csv["note"] = json!(
        "Все результаты; период пока фиксированный. Размер файла не является подтверждением записи."
    );
    match kern_backup::read_json::<kern_backup::WriterStatus>(&profile.join("csv-status.json")) {
        Ok(s)
            if s.core_pid == e.pid
                && s.file
                    == fs::canonicalize(profile.join("exports/parameters.csv"))
                        .unwrap_or_default()
                        .to_string_lossy() =>
        {
            csv["owner_instance_id"] = json!(format!("csv:{}:{}", s.core_pid, s.pid));
            csv["recording"] = json!({"state":if now().saturating_sub(s.updated_unix_ms)<=5000&&s.updated_unix_ms<=now()+1000{"reported"}else{"stale"},"position":s.position.to_string(),"through":s.through.to_string(),"lag":s.through.saturating_sub(s.position),"updated_at":s.updated_unix_ms,"error":s.error});
        }
        Ok(_) => {
            csv["recording"] =
                json!({"state":"stale","error":"CSV report belongs to a different core/file"})
        }
        Err(e) => csv["recording"] = json!({"state":"unknown","error":e.to_string()}),
    }
    rows.push(csv);
    for (id, title) in [
        ("profile", "Папка профиля (без суммирования)"),
        ("startup", "Политика автозапуска"),
        ("profile_schema", "Схема профиля"),
        ("im_config", "Настройки IM2480"),
        ("im_migration", "Миграция IM2480"),
        ("presentation", "Раскладки и оформление"),
        ("annotations", "Флажки графиков"),
        ("backup_config", "Настройки резерва"),
        ("presets", "Пользовательские наборы параметров"),
        ("logs", "Логи процессов"),
    ] {
        let mut v = row(
            id,
            if id == "logs" { "shell" } else { "settings" },
            title,
            fixed(profile, id),
        );
        if id == "logs" && v["can_reveal"] == true {
            v["scan"] = scans
                .entry("logs".into())
                .or_default()
                .step(&profile.join("logs"));
            v["collection_bytes"] = v["scan"]["bytes"].clone();
        }
        // Extract revision metadata only. Endpoint tokens/settings contents never enter the DTO.
        if matches!(
            id,
            "presentation" | "annotations" | "backup_config" | "startup"
        ) {
            match crate::profile_files::read(&fixed(profile, id).unwrap(), 64 * 1024) {
                Ok(data) => {
                    v["revisions"] =
                        json!({"saved":data["revision"],"workspace":data["workspace_revision"]})
                }
                Err(e) => v["error"] = json!(e.to_string()),
            }
        }
        rows.push(v);
    }
    let paths: Vec<String> = rows
        .iter()
        .filter_map(|v| v["actual_path"].as_str().map(str::to_owned))
        .collect();
    let probes = crate::native_files::probe(&paths);
    for v in &mut rows {
        if let Some(p) = probes["volumes"]
            .as_array()
            .and_then(|items| items.iter().find(|p| p["path"] == v["actual_path"]))
        {
            v["volume_id"] = p["volume_id"].clone();
            v["free_bytes"] = p["free_bytes"].clone();
            v["volume_error"] = p["error"].clone();
        } else {
            v["volume_error"] = probes["error"].clone();
        }
    }
    json!({"result":"storage_status","schema":1,"updated_at":now(),"pending":false,"artifacts":rows})
}
#[derive(Default)]
struct Inner {
    reply: Option<Value>,
    busy: bool,
    started: Option<Instant>,
    scans: BTreeMap<String, Scan>,
}
#[derive(Clone, Default)]
pub struct Cache(Arc<Mutex<Inner>>);
impl Cache {
    pub fn get(&self, profile: &Path, endpoint: &Endpoint) -> Value {
        let mut inner = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if !inner.busy
            && inner
                .started
                .is_none_or(|t| t.elapsed() >= Duration::from_secs(5))
        {
            inner.busy = true;
            inner.started = Some(Instant::now());
            let mut scans = std::mem::take(&mut inner.scans);
            let shared = self.0.clone();
            let profile = profile.to_path_buf();
            let endpoint = endpoint.clone();
            std::thread::spawn(move || {
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    build(&profile, &endpoint, &mut scans)
                }));
                let mut inner = shared.lock().unwrap_or_else(|e| e.into_inner());
                inner.reply=Some(result.unwrap_or_else(|_|json!({"result":"storage_status","artifacts":[],"error":"Inventory worker failed","updated_at":now()})));
                inner.scans = scans;
                inner.busy = false;
            });
        }
        let mut reply = inner.reply.clone().unwrap_or_else(
            || json!({"result":"storage_status","schema":1,"artifacts":[],"updated_at":null}),
        );
        reply["pending"] = json!(inner.busy);
        reply
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn profile() -> PathBuf {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("inventory-{}", kern_protocol::token().unwrap()));
        fs::create_dir_all(&p).unwrap();
        fs::canonicalize(p).unwrap()
    }
    #[test]
    fn rejects_paths_commands_missing_and_unknown_ids() {
        let p = profile();
        for v in [
            json!({"artifact_id":"../secret","action":"open_folder"}),
            json!({"artifact_id":"profile","action":"execute"}),
            json!({"artifact_id":"profile","action":"open_folder","path":"C:/"}),
            json!({"artifact_id":"csv","action":"show_file"}),
        ] {
            assert!(action(&p, &serde_json::to_vec(&v).unwrap()).is_err());
        }
        assert!(!p.join("exports").exists());
    }
    #[test]
    fn scan_continues_in_pages_without_double_counting() {
        let p = profile();
        for i in 0..805 {
            fs::write(p.join(format!("{i}.log")), [0u8; 7]).unwrap();
        }
        let mut s = Scan::default();
        let mut result = s.step(&p);
        assert!(result["bytes"].is_null());
        for _ in 0..20 {
            result = s.step(&p);
            if result["bytes"].is_number() {
                break;
            }
        }
        assert_eq!(result["bytes"], 805 * 7);
        assert_eq!(result["entries"], 805);
    }
    #[test]
    fn writer_paths_are_namespaced_and_actions_reresolve() {
        let p = profile();
        let s = kern_backup::ensure_settings(&p).unwrap();
        let mut r = kern_backup::WriterStatus {
            archive_root: p.join("backup/hourly-v2").to_string_lossy().into_owned(),
            file: p
                .join("backup/hourly-v2/day/hour.kbk")
                .to_string_lossy()
                .into_owned(),
            layout: "hourly_v2".into(),
            ..Default::default()
        };
        assert!(backup_root(&p, &s, &r).is_ok());
        r.file = p.join("outside.kbk").to_string_lossy().into_owned();
        assert!(backup_root(&p, &s, &r).is_err());
        let before = resolve(&p, "backup_configured").unwrap();
        let external = p.join("chosen");
        fs::create_dir(&external).unwrap();
        kern_backup::save_settings(
            &p,
            0,
            external.to_string_lossy().into_owned(),
            s.compression,
        )
        .unwrap();
        assert_ne!(before, resolve(&p, "backup_configured").unwrap());
    }
}
