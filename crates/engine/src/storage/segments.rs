//! Append-only redb collection. The manifest is the sole segment activation point.
use super::{FILE, FILE_LIMIT, LedgerFile, PlotQuery, err};
use crate::state::{Event, State};
use kern_protocol::{Reply, token};
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, RwLock},
};

pub const MANIFEST: &str = "history-manifest.json";
pub const MAX_SEGMENTS: usize = 4096;
const MANIFEST_LIMIT: u64 = 1024 * 1024;
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Segment {
    number: u32,
    base: u64,
    end: Option<u64>,
    bytes: Option<u64>,
    times: Option<(i64, i64)>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    schema: u32,
    collection_id: String,
    segment_bytes: u64,
    segments: Vec<Segment>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Envelope {
    crc32: u32,
    body: Manifest,
}
struct Catalog {
    manifest: Manifest,
    active: Option<LedgerFile>,
}
struct Writer {
    state: State,
    failed: bool,
    read_only: bool,
}
struct Inner {
    profile: PathBuf,
    catalog: RwLock<Catalog>,
    writer: Mutex<Writer>,
    historical: Mutex<Option<(u32, LedgerFile)>>,
}
#[derive(Clone)]
pub struct RedbStore {
    inner: Arc<Inner>,
}
fn path(profile: &Path, number: u32) -> PathBuf {
    if number == 1 {
        profile.join(FILE)
    } else {
        profile
            .join("history")
            .join(format!("segment-{number:08}.redb"))
    }
}
fn valid_limit(bytes: u64) -> bool {
    (64 * 1024..=FILE_LIMIT).contains(&bytes)
}
fn validate(profile: &Path, m: &Manifest) -> io::Result<()> {
    if m.schema != 1
        || m.collection_id.len() != 16
        || u64::from_str_radix(&m.collection_id, 16).is_err()
        || !valid_limit(m.segment_bytes)
        || m.segments.is_empty()
        || m.segments.len() > MAX_SEGMENTS
    {
        return Err(err("Invalid history manifest schema/limit"));
    }
    if profile.join("history").exists() && !fs::symlink_metadata(profile.join("history"))?.is_dir()
    {
        return Err(err("History folder is not a regular directory"));
    }
    for (i, s) in m.segments.iter().enumerate() {
        if s.number as usize != i + 1
            || (i > 0 && m.segments[i - 1].end != Some(s.base))
            || s.times.is_some_and(|(a, b)| a > b)
        {
            return Err(err("History segment gap/identity mismatch"));
        }
        let file = path(profile, s.number);
        let meta = fs::symlink_metadata(&file)?;
        if !meta.is_file() {
            return Err(err("History segment is not a regular file"));
        }
        if i == m.segments.len() - 1 {
            if s.end.is_some() || s.bytes.is_some() || s.times.is_some() {
                return Err(err("Invalid active segment"));
            }
        } else if s.end.is_none_or(|end| end <= s.base) || s.bytes != Some(meta.len()) {
            return Err(err("Sealed history length/range mismatch"));
        }
    }
    Ok(())
}
fn read_manifest(profile: &Path) -> io::Result<Manifest> {
    let mut bytes = vec![];
    fs::File::open(profile.join(MANIFEST))?
        .take(MANIFEST_LIMIT + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MANIFEST_LIMIT {
        return Err(err("History manifest exceeds 1 MiB"));
    }
    let value: Envelope = serde_json::from_slice(&bytes).map_err(err)?;
    if crc32fast::hash(&serde_json::to_vec(&value.body).map_err(err)?) != value.crc32 {
        return Err(err("History manifest CRC mismatch"));
    }
    validate(profile, &value.body)?;
    Ok(value.body)
}
fn publish(profile: &Path, m: &Manifest) -> io::Result<()> {
    let body = serde_json::to_vec(m).map_err(err)?;
    let bytes = serde_json::to_vec(&Envelope {
        crc32: crc32fast::hash(&body),
        body: m.clone(),
    })
    .map_err(err)?;
    if bytes.len() as u64 > MANIFEST_LIMIT {
        return Err(err("History manifest exceeds 1 MiB"));
    }
    let temporary = profile.join(format!(".history-{}.tmp", token()?));
    let result = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temporary, profile.join(MANIFEST))?;
        sync_directory(profile)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}
fn sync_directory(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        fs::File::open(path)?.sync_all()?;
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
    Ok(())
}
/// Read-only, bounded primary history accounting; never opens a database.
pub fn collection_inventory(profile: &Path) -> io::Result<Option<serde_json::Value>> {
    if profile.join(MANIFEST).exists() {
        let m = read_manifest(profile)?;
        let mut bytes = fs::metadata(profile.join(MANIFEST))?.len();
        for s in &m.segments {
            bytes = bytes
                .checked_add(fs::metadata(path(profile, s.number))?.len())
                .ok_or_else(|| err("Primary size overflow"))?;
        }
        return Ok(Some(
            serde_json::json!({"active_path":path(profile,m.segments.last().unwrap().number),
            "collection_bytes":bytes,"segment_bytes":m.segment_bytes,"segments":m.segments.len(),
            "collection_id":m.collection_id}),
        ));
    }
    Ok(collection_size(profile)?.map(|bytes| {
        serde_json::json!({"active_path":profile.join(FILE),
        "collection_bytes":bytes,"segment_bytes":FILE_LIMIT,"segments":1,"collection_id":null})
    }))
}

pub fn collection_size(profile: &Path) -> io::Result<Option<u64>> {
    if profile.join(MANIFEST).exists() {
        let m = read_manifest(profile)?;
        let mut bytes = 0u64;
        for s in &m.segments {
            bytes = bytes
                .checked_add(fs::metadata(path(profile, s.number))?.len())
                .ok_or_else(|| err("Primary size overflow"))?;
        }
        return Ok(Some(bytes));
    }
    match fs::symlink_metadata(profile.join(FILE)) {
        Ok(meta) if meta.is_file() => Ok(Some(meta.len())),
        Ok(_) => Err(err("Invalid primary database file")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}
impl RedbStore {
    pub fn open(profile: &Path, create: bool) -> io::Result<Self> {
        Self::open_with_limit(profile, create, None)
    }
    /// The selected limit is stored once; reopening never silently changes it.
    pub fn open_with_limit(profile: &Path, create: bool, limit: Option<u64>) -> io::Result<Self> {
        if limit.is_some_and(|n| !valid_limit(n)) {
            return Err(err("Segment size must be 65536..4294967296 bytes"));
        }
        let manifest = if profile.join(MANIFEST).exists() {
            let m = read_manifest(profile)?;
            if limit.is_some_and(|n| n != m.segment_bytes) {
                return Err(err("Segment size differs from saved history manifest"));
            }
            m
        } else {
            if profile.join("history").exists() {
                return Err(err(
                    "History directory without manifest; preserve and inspect the profile",
                ));
            }
            let ledger = LedgerFile::open_path(&profile.join(FILE), create, false)?;
            let base = ledger.baseline()?.map_or(0, |s| s.event_sequence);
            let identity = ledger
                .collection()?
                .unwrap_or(u64::from_str_radix(&token()?[..16], 16).map_err(err)?);
            if create {
                ledger.bind(1, identity)?;
            }
            let m = Manifest {
                schema: 1,
                collection_id: format!("{identity:016x}"),
                segment_bytes: limit.unwrap_or(FILE_LIMIT),
                segments: vec![Segment {
                    number: 1,
                    base,
                    end: None,
                    bytes: None,
                    times: None,
                }],
            };
            // Closing cleanly preserves compatibility with read-only historical opens.
            drop(ledger);
            if create {
                publish(profile, &m)?;
            }
            m
        };
        let last = manifest.segments.last().unwrap();
        let active = LedgerFile::open_path(&path(profile, last.number), false, false)?;
        active.identity(
            last.number,
            last.base,
            if create || profile.join(MANIFEST).exists() {
                Some(u64::from_str_radix(&manifest.collection_id, 16).map_err(err)?)
            } else {
                None
            },
        )?;
        let mut state = State::default();
        active.replay(&mut state)?;
        if state.event_sequence != active.bounds()?.0 {
            return Err(err("Active history tail/sequence mismatch"));
        }
        Ok(Self {
            inner: Arc::new(Inner {
                profile: profile.into(),
                catalog: RwLock::new(Catalog {
                    manifest,
                    active: Some(active),
                }),
                writer: Mutex::new(Writer {
                    state,
                    failed: false,
                    read_only: !create,
                }),
                historical: Mutex::new(None),
            }),
        })
    }
    pub fn replay(&self, state: &mut State) -> io::Result<()> {
        let writer = self.inner.writer.lock().map_err(err)?;
        if writer.failed {
            return Err(err("History writer requires restart after failure"));
        }
        *state = serde_json::from_slice(&serde_json::to_vec(&writer.state).map_err(err)?)
            .map_err(err)?;
        state.validate_checkpoint().map_err(err)
    }
    fn read<T>(
        &self,
        catalog: &Catalog,
        s: &Segment,
        action: impl FnOnce(&LedgerFile) -> io::Result<T>,
    ) -> io::Result<T> {
        if s.end.is_none() {
            return action(
                catalog
                    .active
                    .as_ref()
                    .ok_or_else(|| err("Active history unavailable"))?,
            );
        }
        let mut cached = self.inner.historical.lock().map_err(err)?;
        if cached.as_ref().map(|(number, _)| *number) != Some(s.number) {
            *cached = None;
            let ledger = LedgerFile::open_path(&path(&self.inner.profile, s.number), false, true)?;
            ledger.identity(
                s.number,
                s.base,
                Some(u64::from_str_radix(&catalog.manifest.collection_id, 16).map_err(err)?),
            )?;
            let (end, times) = ledger.bounds()?;
            if Some(end) != s.end
                || times != s.times
                || fs::metadata(&ledger.path)?.len() != s.bytes.unwrap()
            {
                return Err(err("Sealed history metadata mismatch"));
            }
            *cached = Some((s.number, ledger));
        }
        action(&cached.as_ref().unwrap().1)
    }
    pub fn baseline(&self) -> io::Result<Option<State>> {
        let c = self.inner.catalog.read().map_err(err)?;
        self.read(&c, &c.manifest.segments[0], |s| s.baseline())
    }
    pub fn baseline_chunk(&self, offset: u32) -> io::Result<Reply> {
        let c = self.inner.catalog.read().map_err(err)?;
        self.read(&c, &c.manifest.segments[0], |s| s.baseline_chunk(offset))
    }
    pub fn install_baseline(&self, state: &State) -> io::Result<()> {
        let mut w = self.inner.writer.lock().map_err(err)?;
        let mut c = self.inner.catalog.write().map_err(err)?;
        if w.failed || w.read_only || c.manifest.segments.len() != 1 || w.state.event_sequence != 0
        {
            return Err(err("Baseline requires an empty history"));
        }
        let result = (|| {
            let mut validated: State =
                serde_json::from_slice(&serde_json::to_vec(state).map_err(err)?).map_err(err)?;
            validated.validate_checkpoint().map_err(err)?;
            c.active.as_ref().unwrap().install_baseline(&validated)?;
            let mut next = c.manifest.clone();
            next.segments[0].base = validated.event_sequence;
            publish(&self.inner.profile, &next)?;
            c.manifest = next;
            w.state = validated;
            Ok(())
        })();
        if result.is_err() {
            w.failed = true;
        }
        result
    }
    pub fn append(&self, event: &Event) -> io::Result<u64> {
        let mut w = self.inner.writer.lock().map_err(err)?;
        if w.failed || w.read_only {
            return Err(err(
                "History writer requires a writable open/restart after failure",
            ));
        }
        let result = (|| {
            let rotate = {
                let c = self.inner.catalog.read().map_err(err)?;
                w.state.event_sequence > c.manifest.segments.last().unwrap().base
                    && fs::metadata(&c.active.as_ref().unwrap().path)?.len()
                        >= c.manifest.segment_bytes
            };
            if rotate {
                self.rotate(&w.state, |_| Ok(()))?;
            }
            let seq = w
                .state
                .event_sequence
                .checked_add(1)
                .ok_or_else(|| err("Event sequence exhausted"))?;
            w.state.apply(seq, event, false).map_err(err)?;
            let c = self.inner.catalog.read().map_err(err)?;
            if c.active
                .as_ref()
                .ok_or_else(|| err("Active history unavailable"))?
                .append(event)?
                != seq
            {
                return Err(err("History append sequence mismatch"));
            }
            Ok(seq)
        })();
        if result.is_err() {
            w.failed = true;
        }
        result
    }
    fn rotate(
        &self,
        state: &State,
        mut hook: impl FnMut(&str) -> io::Result<()>,
    ) -> io::Result<()> {
        let mut c = self.inner.catalog.write().map_err(err)?;
        if c.manifest.segments.len() >= MAX_SEGMENTS {
            return Err(err("History segment catalog full; originals retained"));
        }
        let collection = u64::from_str_radix(&c.manifest.collection_id, 16).map_err(err)?;
        let current = c.manifest.segments.last().unwrap().clone();
        let number = current.number + 1;
        let folder = self.inner.profile.join("history");
        fs::create_dir_all(&folder)?;
        let final_path = path(&self.inner.profile, number);
        if final_path.exists() {
            // A crash before activation may leave only an empty, matching checkpoint.
            // Any extra events are ambiguous and MUST NOT be skipped or overwritten.
            if !fs::symlink_metadata(&final_path)?.is_file() {
                return Err(err("Unactivated segment is not a regular file"));
            }
            let orphan = LedgerFile::open_path(&final_path, false, true)?;
            orphan.identity(number, state.event_sequence, Some(collection))?;
            if orphan.bounds()?.0 != state.event_sequence
                || serde_json::to_vec(
                    &orphan
                        .baseline()?
                        .ok_or_else(|| err("Orphan checkpoint missing"))?,
                )
                .map_err(err)?
                    != serde_json::to_vec(state).map_err(err)?
            {
                return Err(err(
                    "Unactivated segment contains unmatched data; manual inspection required",
                ));
            }
            drop(orphan);
        } else {
            let temporary = folder.join(format!("pending-{}.redb", token()?));
            let prepared = LedgerFile::open_path(&temporary, true, false)?;
            prepared.install_baseline(state)?;
            prepared.bind(number, collection)?;
            drop(prepared);
            hook("checkpoint")?;
            fs::rename(&temporary, &final_path)?;
            sync_directory(&folder)?;
        }
        hook("prepared")?;
        let (end, times) = c.active.as_ref().unwrap().bounds()?;
        if end != state.event_sequence {
            return Err(err("Rotation checkpoint position mismatch"));
        }
        let next_file = LedgerFile::open_path(&final_path, false, false)?;
        next_file.identity(number, end, Some(collection))?;
        drop(c.active.take());
        let result = (|| {
            hook("closed")?;
            let mut next = c.manifest.clone();
            let old = next.segments.last_mut().unwrap();
            old.end = Some(end);
            old.times = times;
            old.bytes = Some(fs::metadata(path(&self.inner.profile, current.number))?.len());
            next.segments.push(Segment {
                number,
                base: end,
                end: None,
                bytes: None,
                times: None,
            });
            hook("before_manifest")?;
            publish(&self.inner.profile, &next)?;
            c.manifest = next;
            Ok(())
        })();
        if let Err(error) = result {
            // Publication might have succeeded before a directory-sync error. Do not
            // switch back in memory when the durable manifest already names the new file.
            match read_manifest(&self.inner.profile) {
                Ok(m) if m.segments.last().unwrap().number == number => {
                    c.manifest = m;
                    c.active = Some(next_file);
                }
                _ => {
                    drop(next_file);
                    c.active = LedgerFile::open_path(
                        &path(&self.inner.profile, current.number),
                        false,
                        false,
                    )
                    .ok();
                }
            }
            return Err(error);
        }
        c.active = Some(next_file);
        hook("activated")
    }
    pub fn walk(&self, mut visit: impl FnMut(u64, Event) -> io::Result<()>) -> io::Result<()> {
        let c = self.inner.catalog.read().map_err(err)?;
        let mut previous = c.manifest.segments[0].base;
        for s in &c.manifest.segments {
            self.read(&c, s, |ledger| {
                ledger.walk(|seq, event| {
                    if seq != previous + 1 {
                        return Err(err("History event gap"));
                    }
                    visit(seq, event)?;
                    previous = seq;
                    Ok(())
                })
            })?;
            if s.end.is_some_and(|end| end != previous) {
                return Err(err("Sealed history end mismatch"));
            }
        }
        Ok(())
    }
    pub fn event(&self, seq: u64) -> io::Result<Event> {
        let c = self.inner.catalog.read().map_err(err)?;
        let s = c
            .manifest
            .segments
            .iter()
            .find(|s| seq > s.base && s.end.is_none_or(|end| seq <= end))
            .ok_or_else(|| err("Unknown input event"))?;
        self.read(&c, s, |ledger| ledger.event(seq))
    }
    pub fn position(&self) -> io::Result<u64> {
        let c = self.inner.catalog.read().map_err(err)?;
        c.active
            .as_ref()
            .ok_or_else(|| err("Active history unavailable"))?
            .position()
    }
    pub fn next_raw(&self, after: u64, through: u64) -> io::Result<Option<u64>> {
        let c = self.inner.catalog.read().map_err(err)?;
        for s in &c.manifest.segments {
            let end = s.end.unwrap_or(through).min(through);
            if end <= after {
                continue;
            }
            if let Some(seq) = self.read(&c, s, |ledger| ledger.next_raw(after.max(s.base), end))? {
                return Ok(Some(seq));
            }
        }
        Ok(None)
    }
    pub fn history(&self, after: u64, through: u64) -> io::Result<Reply> {
        if after > through {
            return Err(err("History position belongs to another stream"));
        }
        let c = self.inner.catalog.read().map_err(err)?;
        let mut events = vec![];
        let mut cursor = after.max(c.manifest.segments[0].base).min(through);
        let mut bytes = 0;
        for s in &c.manifest.segments {
            let end = s.end.unwrap_or(through).min(through);
            if end <= cursor {
                continue;
            }
            let Reply::History { events: rows, .. } =
                self.read(&c, s, |ledger| ledger.history(cursor, end))?
            else {
                return Err(err("Invalid history reply"));
            };
            if rows.is_empty() {
                return Err(err("History data missing before confirmed position"));
            }
            for row in rows {
                let size = serde_json::to_vec(&row.data).map_err(err)?.len();
                if events.len() == 64 || bytes + size > 200 * 1024 {
                    return Ok(Reply::History {
                        events,
                        next: cursor,
                        through,
                    });
                }
                if row.sequence != cursor + 1 {
                    return Err(err("History event gap"));
                }
                cursor = row.sequence;
                bytes += size;
                events.push(row);
            }
            if cursor < end {
                break;
            }
        }
        Ok(Reply::History {
            events,
            next: cursor,
            through,
        })
    }
    pub fn plot(
        &self,
        from: i64,
        to: i64,
        pixels: u16,
        ids: Vec<String>,
        through: u64,
    ) -> io::Result<Reply> {
        let mut query = PlotQuery::new(from, to, pixels, ids, through)?;
        let c = self.inner.catalog.read().map_err(err)?;
        for s in c.manifest.segments.iter().rev() {
            if query.started.elapsed() > std::time::Duration::from_secs(2) {
                query.truncated = true;
                break;
            }
            if s.end.is_some() && s.times.is_none_or(|(a, b)| b < from || a > to) {
                continue;
            }
            self.read(&c, s, |ledger| ledger.read_plot(&mut query))?;
            if query.truncated {
                break;
            }
        }
        Ok(query.finish())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn inventory_counts_manifest_and_segments_without_opening_or_writing() {
        let p = folder();
        {
            let store = RedbStore::open_with_limit(&p, true, Some(65536)).unwrap();
            fill(&store, 4);
        }
        let before = fs::read(p.join(MANIFEST)).unwrap();
        let m = read_manifest(&p).unwrap();
        assert!(m.segments.len() > 1);
        let bytes = fs::metadata(p.join(MANIFEST)).unwrap().len()
            + m.segments
                .iter()
                .map(|s| fs::metadata(path(&p, s.number)).unwrap().len())
                .sum::<u64>();
        let value = collection_inventory(&p).unwrap().unwrap();
        assert_eq!(value["collection_bytes"], bytes);
        assert_eq!(value["segments"], m.segments.len());
        assert_eq!(
            value["active_path"],
            path(&p, m.segments.last().unwrap().number)
                .to_string_lossy()
                .as_ref()
        );
        assert_eq!(fs::read(p.join(MANIFEST)).unwrap(), before);
    }
    use super::*;
    fn folder() -> PathBuf {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("history-{}", token().unwrap()));
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn fill(store: &RedbStore, count: u64) {
        store
            .append(&Event::SettingsBaseline {
                settings: kern_protocol::Settings::default(),
            })
            .unwrap();
        for boot in 1..=count {
            store
                .append(&Event::Boot {
                    boot,
                    unix_ms: boot as i64,
                })
                .unwrap();
        }
    }
    #[test]
    fn many_rotations_replay_history_bounds_and_read_only_sealed_files() {
        let p = folder();
        let store = RedbStore::open_with_limit(&p, true, Some(65536)).unwrap();
        fill(&store, 16);
        let m = read_manifest(&p).unwrap();
        assert!(m.segments.len() > 3);
        let original = fs::read(p.join(FILE)).unwrap();
        let mut seen = vec![];
        store
            .walk(|seq, _| {
                seen.push(seq);
                Ok(())
            })
            .unwrap();
        assert_eq!(seen, (1..=17).collect::<Vec<_>>());
        let Reply::History { events, next, .. } = store.history(0, 17).unwrap() else {
            panic!()
        };
        assert_eq!(events.len(), 17);
        assert_eq!(next, 17);
        for seq in 1..=17 {
            store.event(seq).unwrap();
        }
        assert_eq!(fs::read(p.join(FILE)).unwrap(), original);
        let total: u64 = m
            .segments
            .iter()
            .map(|s| fs::metadata(path(&p, s.number)).unwrap().len())
            .sum();
        assert_eq!(collection_size(&p).unwrap(), Some(total));
        drop(store);
        let reopened = RedbStore::open(&p, false).unwrap();
        let mut state = State::default();
        reopened.replay(&mut state).unwrap();
        assert_eq!(state.event_sequence, 17);
        assert_eq!(state.boot, 16);
        assert!(RedbStore::open_with_limit(&p, true, Some(131072)).is_err());
        drop(reopened);
        fs::remove_file(p.join(FILE)).unwrap();
        assert!(RedbStore::open(&p, true).is_err());
    }
    #[test]
    fn rotation_failure_boundaries_recover_only_the_matching_empty_orphan() {
        for phase in [
            "checkpoint",
            "prepared",
            "closed",
            "before_manifest",
            "activated",
        ] {
            let p = folder();
            let store = RedbStore::open_with_limit(&p, true, Some(FILE_LIMIT)).unwrap();
            fill(&store, 1);
            {
                let w = store.inner.writer.lock().unwrap();
                assert!(
                    store
                        .rotate(&w.state, |point| if point == phase {
                            Err(err("Injected rotation failure"))
                        } else {
                            Ok(())
                        })
                        .is_err()
                );
            }
            drop(store);
            let store = RedbStore::open(&p, true).unwrap();
            let mut state = State::default();
            store.replay(&mut state).unwrap();
            assert_eq!(state.event_sequence, 2);
            // Retry the rotation itself (the production writer latches failure until restart).
            if read_manifest(&p).unwrap().segments.len() == 1 {
                let w = store.inner.writer.lock().unwrap();
                store.rotate(&w.state, |_| Ok(())).unwrap();
            }
            assert_eq!(
                store
                    .append(&Event::Boot {
                        boot: 2,
                        unix_ms: 2
                    })
                    .unwrap(),
                3
            );
            let mut count = 0;
            store
                .walk(|_, _| {
                    count += 1;
                    Ok(())
                })
                .unwrap();
            assert_eq!(count, 3);
        }
    }
    #[test]
    fn bad_manifest_and_unactivated_nonempty_file_never_overwrite_originals() {
        let p = folder();
        let store = RedbStore::open(&p, true).unwrap();
        fill(&store, 1);
        let folder = p.join("history");
        fs::create_dir(&folder).unwrap();
        let orphan = LedgerFile::open_path(&path(&p, 2), true, false).unwrap();
        {
            let w = store.inner.writer.lock().unwrap();
            orphan.install_baseline(&w.state).unwrap();
        }
        orphan
            .bind(
                2,
                u64::from_str_radix(&read_manifest(&p).unwrap().collection_id, 16).unwrap(),
            )
            .unwrap();
        orphan
            .append(&Event::Boot {
                boot: 2,
                unix_ms: 2,
            })
            .unwrap();
        drop(orphan);
        let original = fs::read(path(&p, 2)).unwrap();
        {
            let w = store.inner.writer.lock().unwrap();
            assert!(store.rotate(&w.state, |_| Ok(())).is_err());
        }
        assert_eq!(fs::read(path(&p, 2)).unwrap(), original);
        drop(store);
        let m = p.join(MANIFEST);
        fs::write(&m, b"{broken").unwrap();
        assert!(RedbStore::open(&p, true).is_err());
        assert_eq!(fs::read(&m).unwrap(), b"{broken");
    }
    #[test]
    fn legacy_read_inspection_does_not_create_a_manifest() {
        let p = folder();
        let legacy = LedgerFile::open_path(&p.join(FILE), true, false).unwrap();
        legacy
            .append(&Event::SettingsBaseline {
                settings: kern_protocol::Settings::default(),
            })
            .unwrap();
        drop(legacy);
        let check = RedbStore::open(&p, false).unwrap();
        assert!(!p.join(MANIFEST).exists());
        assert!(check.install_baseline(&State::default()).is_err());
        assert!(!p.join(MANIFEST).exists());
        drop(check);
        let store = RedbStore::open(&p, true).unwrap();
        assert!(p.join(MANIFEST).exists());
        assert_eq!(
            store
                .append(&Event::Boot {
                    boot: 1,
                    unix_ms: 0
                })
                .unwrap(),
            2
        );
    }
    #[test]
    fn a_foreign_but_valid_sealed_segment_cannot_replace_history() {
        let a = folder();
        let b = folder();
        {
            let first = RedbStore::open_with_limit(&a, true, Some(65536)).unwrap();
            fill(&first, 3);
            let other = RedbStore::open_with_limit(&b, true, Some(65536)).unwrap();
            fill(&other, 3);
        }
        let mut m = read_manifest(&a).unwrap();
        assert!(m.segments.len() > 1);
        fs::copy(b.join(FILE), a.join(FILE)).unwrap();
        m.segments[0].bytes = Some(fs::metadata(a.join(FILE)).unwrap().len());
        publish(&a, &m).unwrap();
        let source = fs::read(a.join(FILE)).unwrap();
        let store = RedbStore::open(&a, false).unwrap();
        assert!(store.walk(|_, _| Ok(())).is_err());
        drop(store);
        assert_eq!(fs::read(a.join(FILE)).unwrap(), source);
        let standalone = folder();
        fs::copy(path(&b, 2), standalone.join(FILE)).unwrap();
        assert!(RedbStore::open(&standalone, true).is_err());
        assert!(!standalone.join(MANIFEST).exists());
    }
    #[test]
    fn plot_and_raw_cursor_are_equivalent_across_segments_and_clock_changes() {
        use kern_protocol::*;
        let p = folder();
        let plain_folder = folder();
        let store = RedbStore::open_with_limit(&p, true, Some(65536)).unwrap();
        let plain = LedgerFile::open_path(&plain_folder.join(FILE), true, false).unwrap();
        let append = |event: &Event| {
            let seq = store.append(event).unwrap();
            assert_eq!(plain.append(event).unwrap(), seq);
            seq
        };
        append(&Event::SettingsBaseline {
            settings: Settings::default(),
        });
        append(&Event::SourceOpened {
            id: "test".into(),
            resource: "SYNTHETIC".into(),
            channels: vec![Channel {
                id: 0,
                name: "Raw".into(),
                value_type: ValueType::Unsigned,
            }],
            slot: 0,
            session: 1,
            catalog_revision: 1,
        });
        let mut raw_events = vec![];
        for i in 1..=32 {
            let stamp = (i * 17 % 113) as i64;
            let seq = append(&Event::BatchStored {
                batch: Batch {
                    source: "test".into(),
                    session: 1,
                    sequence: i,
                    measured_unix_ms: stamp,
                    samples: vec![Sample {
                        channel: 0,
                        value: Some(Value::Unsigned(i)),
                        quality: Quality::Good,
                    }],
                },
                calibration_revision: 0,
                received_unix_ms: stamp,
                received_monotonic_ms: None,
            });
            raw_events.push(seq);
            append(&Event::ParametersStored {
                batch: ParameterBatch {
                    raw_event: seq,
                    revision: 0,
                    source: "test".into(),
                    source_session: 1,
                    source_sequence: i,
                    measured_unix_ms: stamp,
                    received_unix_ms: stamp,
                    values: vec![ParameterSample {
                        id: "value".into(),
                        value: if i % 7 == 0 {
                            None
                        } else {
                            Some((i % 11) as f64)
                        },
                        quality: if i % 7 == 0 {
                            Quality::Missing
                        } else {
                            Quality::Good
                        },
                        reason: None,
                        input_time_ms: Some(stamp),
                    }],
                },
            });
        }
        let mut query = PlotQuery::new(0, 120, 32, vec!["value".into()], 66).unwrap();
        plain.read_plot(&mut query).unwrap();
        assert_eq!(
            serde_json::to_value(store.plot(0, 120, 32, vec!["value".into()], 66).unwrap())
                .unwrap(),
            serde_json::to_value(query.finish()).unwrap()
        );
        let mut cursor = 0;
        for seq in raw_events {
            assert_eq!(store.next_raw(cursor, 66).unwrap(), Some(seq));
            cursor = seq;
        }
        assert_eq!(store.next_raw(cursor, 66).unwrap(), None);
    }
}
