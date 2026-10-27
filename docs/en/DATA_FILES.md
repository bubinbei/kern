# Data and files: U4 contract

U5 adds `startup-policy.json`, `profile-schema.json`, `plugins/im2480/config.json` and `plugins/im2480/migration.json` rows. Their paths/sizes/actions use the existing DTO. [Profile selection, migration and startup](PROFILE_STARTUP.md).

2026-10-27. Applies to source and the validated release build. This stage does not update the working `dist`. Stages and evidence: [UI repair plan](UI_STATE_REPAIR_PLAN.md), [validation](CORE_VALIDATION.md).

## Plain-language explanation

KERN has several independent notebooks. The core owns primary history; backup supports recovery; CSV makes results available to other tools. They do not replace each other. Charts read history, while their presentation settings are stored separately from measurements.

The new **Data and files** tab explains purpose, actual location, size, measurement time and writer reports. **Backup** and **CSV recording** show the same rows for their own artifacts. Viewing files never starts or stops recording; process controls remain separate.

**Size and successful recording are different facts.** A file can grow before its write is acknowledged. A position identifies the last acknowledged history event, not CSV row count or seconds. Positions come from owners; file modification times are never treated as acknowledgments.

## Known locations

Paths below are relative to the selected profile; the interface displays actual full paths.

| Row | Source and size meaning |
|---|---|
| Primary history | Active redb file; collection size includes all segments referenced by validated `history-manifest.json` and the manifest itself. The threshold applies to one segment, not total history. Segment count is separate. |
| Segment catalog | `history-manifest.json`, already included in primary collection size. Do not add it again; it describes history rather than duplicating measurements. |
| Backup saved destination | `backup-settings.json`: destination, compression, layout and saved revision. This does not prove that the writer has switched. |
| Backup writer file | `backup-status.json`: last actual `.kbk` or legacy file, applied revision, acknowledged position/read boundary, lag and error. An old report does not mean a process is running now. |
| Backup uncompressed tail | Hourly-v2 **replaces** the extension: `hour.kbk` + `hour.tail`. Active-pair size is separate and unknown when either member is unavailable. |
| Current backup collection | Folder from an accepted writer report, `…/hourly-v2` for hourly-v2. Estimated tree size includes tails; the active pair is already included. |
| Older backup archives | Known `events.jsonl` / `events.kbk` siblings outside the hourly-v2 tree. With legacy layout their parent collection includes these files, so the row is marked already included. Previously selected external destinations are not searched automatically. |
| CSV | `exports/parameters.csv`, file size and the writer's separate `csv-status.json`. Currently all results are recorded; configurable cadence is not implemented. |
| Profile and settings | Profile directory, `presentation-settings.json` (appearance/workspace), `chart-annotations.json`, `backup-settings.json`, `parameter-presets` directory. No recursive profile total, which would duplicate history and backup. |
| Logs | Bounded background estimate of `logs/`. A headless profile may lack this directory; absence is not replaced by zero bytes. |

Core settings and active calibration maps are events in primary history; backup also retains maps under its existing contract. They should not be sought only among JSON files. Inventory extracts **only revision metadata**, including `workspace_revision`, from settings JSON. Configuration contents and secrets are not returned. Backup applied revision comes from the writer separately from saved revision; other applied revisions are not invented.

When a saved destination differs from the writer's file, both remain visible. For example, selecting `D:\KernData` may fail to switch the writer: the old actual location must not be replaced by the desired path. Corrupt settings remain an explicit error and are never recreated by this screen.

## Sizes, capacity and freshness

- B/KiB/MiB/GiB/TiB with byte counts on hover. `null` means unknown, not zero. Missing, unavailable and incomplete are distinct states.
- Primary collection accounting uses the bounded manifest (4096 segments, 1 MiB), without opening redb or reading measurements. Sizes are logical file lengths, not allocated clusters.
- Inventory includes the manifest in the primary collection total. The existing tray's primary-data counter counts redb segments only: the manifest's small separate row explains that difference. Measurement times can also differ.
- One inventory worker per host. Requests return a cached snapshot, initially pending. A new measurement starts at most every five seconds; only one may run. The API never waits for a full tree scan. Inactive tabs do not poll inventory.
- Each directory step handles up to 400 entries or 40 ms between filesystem operations, depth four, queue 256 directories. Later steps resume the scan. Before completion, counted bytes are a lower bound; an error leaves the total unknown. Completed scans restart on the next measurement.
- The 40 ms budget cannot bound an individual OS call. A stalled network volume can hold the sole worker; UI requests retain the earlier timestamped snapshot and do not create additional stalled threads. This is not a transaction across all files: files may grow, shrink or rotate between observations.
- Win32 capacity probes follow each artifact's actual volume. Equal `volume_id` identifies the same volume; do **not sum** its free space. Unavailable volumes/helpers produce unknown/error, not an assumed zero or capacity of the profile's disk.
- Backup/CSV reports are fresh only with the matching core PID, acceptable time (up to five seconds old) and valid path. CSV additionally matches its actual file. UI rechecks report age; inventory snapshots over eight seconds old are not fresh. Fresh telemetry is neither proof of process liveness nor a new disk acknowledgment.

CSV now publishes small atomic `csv-status.json` after `sync_all`: writer/core PID, file, acknowledged position/read boundary, size, timestamp and error. Failures preserve the last successfully synced position; cooperative stopping is marked. Telemetry publication failure does not stop CSV. This expendable report is not a recovery journal and changes neither CSV content, CRC commit markers nor recording cadence.

## API and native bridge

`GET /api/storage-status` returns `result: storage_status`, `schema: 1`, `updated_at`, `pending`, `artifacts`. Rows contain `artifact_id`, `owner_instance_id`, `kind`, `actual_path`, `configured_path`, `bytes`, `collection_bytes`, `volume_id`, `free_bytes`, `updated_at`, `state`, `error`, `can_reveal`; optional `is_dir`, `recording`, `scan`, `pair_bytes`, revision/threshold metadata. Large positions are decimal strings. Writer owner IDs include core/writer PID; settings files use logical owner names.

All API requests require local Host/Origin and presentation key. POST `/api/file-action` accepts **exactly**:

```json
{"artifact_id":"backup_tail","action":"show_file"}
```

Actions are `open_folder` (the file's containing directory or the directory itself) and `show_file` (select an existing file). The server resolves allowlisted IDs again from current settings/manifest/status. A `path`, URL, command or arbitrary ID is not accepted. External backup paths require the registered `kern-<profile_id>` namespace; a previous reported destination remains valid while newer saved settings await application. Unknown/out-of-scope artifacts are refused.

Charts invokes sibling `kern-shell.exe --storage-helper 1`, bounded JSON on stdin, 64 KiB and at most 32 capacity-probe paths. Only one file action runs at a time. The helper is owned by its call, has a two-second timeout and is terminated on error. There is no `cmd`, PowerShell, shell interpolation or execution of file contents. Unsafe calls remain in the existing `shell/native.rs` OS boundary.

Both sides check existence/type and reject parent traversal, symbolic links and ancestor reparse points. Native code rechecks and converts canonical Windows filesystem `\\?\` spelling to ordinary drive/UNC spelling before Shell calls. Directories use [`ShellExecuteW` with `explore`](https://learn.microsoft.com/en-us/windows/win32/api/shellapi/nf-shellapi-shellexecutew); file selection uses [`SHOpenFolderAndSelectItems`](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/nf-shlobj_core-shopenfolderandselectitems). This guards the local bridge against invalid requests, not a sandbox against a local user concurrently replacing filesystem objects.

A file disappearing before the click produces an inline action error; nothing is created. Copy path remains available when native actions are unavailable. Do not retry a helper timeout automatically: the OS may already have opened the window. A future remote client needs its own capabilities contract and must not treat server paths as client paths. The current host is Windows/loopback only.

## Validation and remaining limits

`python tools/validate_file_inventory.py` creates a separate synthetic profile with real core/processor/backup/CSV/host and browser checks. It covers saved versus actual destinations, external-folder changes, ID-only requests, authentication/extra fields/missing files, partial scans/stale reports/errors through API injection. Native helper validation covers spaces/punctuation, missing Unicode paths/volumes and junction refusal without opening windows. Newly stored project names remain ASCII.

To exercise real Explorer calls: `$env:KERN_VALIDATE_EXPLORER='1'; python tools/validate_file_inventory.py`. Only the new QA profile's directory and CSV are opened. OS API success is recorded separately from visually inspecting selection. Served browser assets are compared with current sources; evidence contains source and five binary SHA-256 hashes. Rust independently checks exact stationary segment/manifest sums and continuation across 805 files.

Consistent active-backup copy/export, deletion/retention, discovering all earlier external folders and a global disk total remain unimplemented. Measurement/backup formats and cadence are unchanged. Working COM/profile/dist, weak hardware, macOS, a genuinely unavailable NAS, power loss and 72-hour endurance are outside this stage's acceptance.
