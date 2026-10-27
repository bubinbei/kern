# Core 0.1.0 validation

U5 · 2026-10-27: [report](../validation/startup-profile-20261027.json), [profile/migration/startup](PROFILE_STARTUP.md). Nine process + four browser groups, 84 Rust/13 Python, fmt/clippy/release. Real core/supervisor/launcher/host; IM2480 is replaced by a compiled no-device probe. Two profiles/different cwd, stopped configuration, policy versus stop, rescan/reopening/full restart, 3/60 safe mode, old/new manifests, source preservation/repackaging, unknown policy with durable raw, conflict/lost reply and unchanged calibration revision. Served assets and seven executables checked. U1/U2/U3/U4, native desktop (18), segmented history, hourly-v2 and prototype rerun. Working dist/profile/COM unchanged; U6/U7/retention/drain/hardware acceptance remain. An additional Stop-with-draft handler regression uses a synthetic API boundary and verifies that forced reload does not replace the pending configuration.

U4 · 2026-10-27: [report](../validation/file-inventory-20261027.json), [contract/explanation](DATA_FILES.md). Eight browser/bridge groups with real core/processor/backup/CSV cover paths/sizes/volumes, cache, writer tabs, external destination, ID-only/auth/missing/junction and UI faults. Win32 opened a QA folder and accepted CSV selection; visual selection acceptance remains separate. 78 Rust/13 Python, fmt/clippy/release; U0/U1/U2/U3, hourly-v2 and CSV/prototype rerun. Exact stationary size oracle is distinct from live estimates. Evidence compares served assets and source/five-executable hashes. Working profile/COM/dist unchanged; U5–U7/retention/drain/weak-hardware acceptance remain.

A01 · 2026-10-27: [report](../validation/segmented-history-20261027.json), [guide/contract](STORAGE_LIFECYCLE.md). Primary redb rotation now uses a 4 GiB default target, CRC manifest, collection identity and state checkpoints without deletion. Five end-to-end groups at a 64 KiB threshold cover interpreter/writer backlog, continuous raw/IDs, forced termination/restart, independent Python JSONL/CSV CRC/numeric oracles, exact multi-segment dump/restore and missing-file/manifest refusal. Rust separately covers five rotation-failure boundaries, read-only sealed files, foreign segments, adoption without renumbering, cross-boundary plots/raw positions with backward clock changes and total collection size in the tray. 72 Rust/13 Python, fmt/clippy/release; hourly-v2 and earlier core/prototype/UI checks rerun. Power loss/weak hardware/72 hours, retention and coordinated drain remain unaccepted. Working profile/COM/dist are unchanged; working acquisition is not claimed to have resumed.


U3 · 2026-10-27: [report](../validation/ui-registry-20261027.json). Nine browser groups: one tab/settings/⋮ registry, absent/stopped/failed packages, separate writer/shell screens, render/settings fault isolation, package removal with a dirty form, no heavy inactive-screen polling, repeated activation/dispose without deleting the workspace, text-only unknown modules, unknown state after catalog failure and 1280×720. Catalog/start-command behavior is injected in the browser; pipeline and saves use a real isolated profile, without COM. 65 Rust/13 Python, fmt/clippy/release; U0/U1/U2/editor/chart/backup regressions rerun. Report includes source/binary hashes. Working profile/dist unchanged; A01/U4–U7 remain. This stage does not provide a full JS sandbox, infinite-loop protection or separate UI host.


U2 · 2026-10-27: [report](../validation/chart-workspace-20261027.json). 13 browser groups across three phases: actual host restart with a new port and full pipeline restart on one synthetic profile, fresh browser contexts and 128 new raw batches during the host-restart acceptance. Composition/order/widths/interval/autoscales/top values and flags were restored; v1→v2 preserves gradients. Coverage includes two windows with both conflict resolutions, independent appearance/workspace revisions, failed/lost POST responses, an empty view, a missing ID, malformed localStorage, explicit import and forged anchors. 65 Rust/13 Python, fmt/clippy/release; U0/U1/editor/chart/backup regressions rerun. Backup settings reads no longer acquire the writer lock. Working profile/COM/dist unchanged; A01 and U3–U7 remain. Contract/limits: [plan](UI_STATE_REPAIR_PLAN.md#4-persistent-chart-workspace).


U1 · 2026-10-27: [report](../validation/settings-forms-20261027.json). Chart/backup settings save only the selected section; dirty departures offer save/discard/stay, conflicts/failures retain drafts, and lost responses are verified with GET without another POST. Backup application status is separate. 10 browser groups/462 newly acknowledged synthetic batches, 60 Rust/13 Python, fmt/clippy/release; U0/editor/charts/backup rerun. Two older fixtures were corrected: pending write is a valid separate state, and plot budget measures scrolling only. Working profile/dist unchanged; A01/U2–U7 remain.

U0 · 2026-10-27: [report](../validation/ui-health-20261027.json). Primary recording failure is separate from core connectivity, persists across screens/dialogs and disconnection, and clears only on a new clean status. Status expires after 3.5 monotonic seconds; snapshot/plot errors do not change connectivity. Six browser fault-injection groups/113 newly acknowledged synthetic batches, 60 Rust tests, fmt/clippy/release and six HTTP groups; parameter/chart regressions rerun. Before the fix, the reachable-core quota scenario failed. This tests UI with injected API responses, not new physical disk/power-loss behaviour. Working profile/dist unchanged; A01/U1–U7 remain.

Hourly backup, 2026-10-25: [report](../validation/hourly-backup-20261025.json), [format/user explanation](BACKUP.md). Implemented: all raw input, 10s parameters, new-map reasons, hourly files/daily directories, durable disk tail and intermediate-result CRC checks. Passed: 60 Rust/13 Python, seven hourly groups, legacy v1, catalog/editor and 18 native checks. Independent post-import dump matches every original event; coverage includes one-hour restore, rate-window state, continued restored-profile operation, missing file/tail and forced writer restart. The 20–30 MB/day allowance remains preliminary without month-long/resource acceptance.

Backup, 2026-10-25: [report](../validation/backup-settings-20261025.json), [contract](BACKUP.md). Passed: 56 Rust tests, 13 tool tests, eight backup groups, 18 native checks and repeated earlier pipeline/editor acceptance. Coverage includes four modes, folder changes and same-folder JSONL↔KBK transitions, unchanged previous files, catch-up/restart, revision conflicts, unavailable destination retaining the old writer, exact restored-event comparison, torn/CRC blocks and a separate native picker. The bundle was upgraded with checkpoint/drain: map/line/history and the original uncompressed mode were preserved; intake continues. Compression uses one thread; J4125 speed, endurance and power loss remain unaccepted.

Tray and recording sizes, 2026-10-25: [report](../validation/tray-20261025.json), [contract/colors](TRAY.md). Passed: 51 Rust tests, 13 tool tests and 18 native checks: icon registration, sizes, cached-frame changes without GDI/USER growth, an open menu beyond watchdog timeout, TaskbarCreated recovery, hiding/revealing the same process, crash/hang/restart budget and independent raw-journal recount. Model checks separately reject false success pulses for pending/error/old status/boot changes, test low-space thresholds and tolerate normal small interpreter delay. Only shell was replaced in the live bundle: core/source/writers retained PIDs, map/line settings stayed unchanged and intake continued; icon and both sizes are visible. Green proves primary raw-journal progress, not CSV/backup fsync. No J4125/Windows10/macOS/24–72h/power-loss resource acceptance.

Single contextual entry and compact catalog, 2026-10-24: [report](../validation/compact-workspace-20261024.json). Checks cover four ⋮ contexts, removed gears, both collapsible thematic lists, search/preview/transfer/undo, blocking dependency removal and preserving calibration on re-add. End-to-end calculations/CSV/backup/restart/restore remain covered; 15 catalog scenarios, 28 editor/settings and nine chart checks. At 1280×720, rows are 25px with 14px text, both panes and numeric header values fit; map IDs/order are independent of display grouping. Charts alone was upgraded; read-only live preserved map/preferences while five modules/30 channels continued intake. No physical/resource/long-duration acceptance.

Global settings and appearance, 2026-10-24: the [report](../validation/app-settings-20261024.json) ties charts to 47 Rust tests, 13 tool tests, 28 editor/settings/scroll checks and nine earlier chart interactions. Checks cover three sliders, live preview/cancel/reset, profile save and reload, authorization/bounds, concurrent-editor conflicts and refusing to overwrite corrupt files. Live acceptance covers six gears and the IM2480 link to the existing form; preferences/map remain unchanged while five modules/30 channels continue intake. The window fits 1280×720. Forms remain built into the host; no resource or long-duration acceptance.

Track gradient separation and dashed grid, 2026-10-24: the [report](../validation/track-gradients-20261024.json) ties the new charts binary to 21 editor/scroll checks and nine chart interactions. Real canvas pixels confirm a 9–15/255 red-channel difference across adjacent edges at five rows. Checks cover seven cached gradients reused during scrolling, resize invalidation, 5/5 CSS-pixel dashes and stable shades on 168 cells. Replacing charts alone preserved other processes, map and configuration; read-only live confirmed five modules/30 fresh channels and growing intake. Short visual acceptance is not resource acceptance.

Catalog/presets/interpreter and tiles, 2026-10-24: the [report](../validation/parameter-presets-20261024.json) records 81 definitions, seven presets, full 59-parameter contents, custom versions and a recoverable calculation graph. Passed: 46 Rust tests, 13 tool tests, eight end-to-end groups and 11 new browser checks, 21 editor/scroll checks and nine earlier chart interactions. Independent checks cover load, flow, volume, rate, CSV CRC, backup and rate-window restart recovery. Tiles: seven opaque shades, 168 cells retain their shade while moving, no short repeated rows. Mock-canvas timing is not a GPU measurement. A coordinated component upgrade preserved working data; final charts replacement preserved other processes, map and configuration. Read-only live: five modules/30 fresh channels, growing intake, opening presets does not alter the map. Earlier reports below retain their original binary scope. Calculation/time/catalog boundaries: [PARAMETERS](PARAMETERS.md).

IM2480 Modules screen on 2026-10-24: the [report](../validation/im2480-modules-20261024.json) binds current binaries/runtime sources to 9 management groups and 13 browser checks. Coverage includes drag/disconnect/output fanout, preserved points, a full 1–100 scan with continuing acquisition and bounded status, settings without a PID change, busy-port rollback, external-config conflicts, history and statistics reset. Passed: 38 Rust tests, 13 tool tests, 17 COM scenarios, 18 core checks, 6 pipeline groups, 20 editor checks and 9 previous chart interactions; fmt/clippy/release. A controlled working-bundle upgrade preserved config/maps/raw prefix; secondary writers committed the confirmed boundary before stopping. The core opened accumulated history in 1.843 s and the interpreter caught up. A read-only browser confirmed 5 modules/30 fresh channels and advancing intake. This is a short virtual check; physical devices, low-end machines and endurance/resource acceptance remain open. Control/local-history limits: [IM2480](IM2480.md).

The calibration grid is now coordinate-anchored: the [check](../validation/calibration-grid-20261024.json) intercepts actual canvas commands and confirms grid strokes/equal-valued labels move 65px/35px with the curve. Passed: 20 editor scenarios, 9 chart scenarios, an independent calculation and release build. Replacing charts alone preserved the working map/revision and other processes while acquisition continued.

Calibration graph navigation on 2026-10-24: the [report](../validation/calibration-view-20261024.json) covers left-button panning, +/− on both axes, Fit reset, viewport reset on signal-unit change and pointercancel capture release. Navigation leaves points, draft and core map unchanged. Passed: 19 editor/scroll checks, 9 previous chart interactions, 6 transport groups, 2 Rust tests and an independent calculation. Replacing charts alone preserved the working map/revision and other processes; a live smoke test confirmed six advancing graphs over 12s. Binary/source hashes identify the tested revision; resource and endurance acceptance remain open.

Parameter editor and scrolling on 2026-10-24: the [report](../validation/parameter-settings-20261024.json) binds the binary and runtime sources to 15 new browser-scenario checks, 9 previous chart interactions, an independent calibration calculation and 6 transport groups. Coverage includes V↔code, draft/save/activate, cancel, import/export, duplicate signals, external map revisions and a 1280×720 dialog. Only charts was replaced in the working profile: acquisition continued and maps were unchanged; a read-only browser confirmed six advancing graphs over 12s. This is not resource or physical input-scale reacceptance.

Charts transport fix on 2026-10-24: accepted HTTP streams explicitly enter blocking mode with timeouts; text errors declare UTF-8. [Separate report](../validation/charts-transport-20261024.json): two regressions failed before the fix and pass afterwards; six packaged-host checks include 32 fragmented requests on four workers and an incomplete-request timeout. Only charts was replaced in the running prototype while raw acquisition continued; the browser confirmed six advancing graphs over 12 seconds without errors. Previous reports retain their own hashes and do not constitute reacceptance of this revision.

## End-to-end redb / calibration / uPlot prototype

New slice: [launch and contract](PROTOTYPE.md). **33 Rust tests**, 13 tool tests, fmt/clippy/release passed. The [end-to-end report](../validation/prototype-0.1.0.json) covers an independent 1000→0 / 4900→0.5 / 8800→1 oracle, historical maps during backlog, activation, retries/incorrect-result rejection, separate CSV/backup, forced core termination, restoration without the original database and exact event comparison. The live emulator supplied 5 modules, 10 batches, 60 raw samples, 30 channels and six parameters; emulator settings were unchanged. Browser checks cover vertical tracks, intervals, flags, right click, outline cursor and map editing.

[Managed launch](../validation/prototype-managed-0.1.0.json): OS thread suspension stalled a real worker, intake continued, the core restarted its owned interpreter and caught up. A CSV crash produced no duplicate rows; explicit stop disabled restart. Testing exposed JSON f64 parsing drift: float_roundtrip is enabled, with a bitwise regression over 65,536 codes. [18 prior raw checks on the current core](../validation/raw-with-prototype-0.1.0.json) confirm the KJN slice; older reports below apply to their own revisions.

[A short resource observation](../validation/prototype-resources-0.1.0.json): 5 seconds of live intake and six parameters, core working set ≈13.4 MiB. No browser chart viewer was attached for this measurement; browser/GPU were not measured. This is not low-end/endurance acceptance. Reports contain binary hashes and a normalized runtime-tree hash (Rust/Cargo/web/manifests/test map); private profiles/keys are not published.

Not accepted: Windows10/low-end PC/macOS, physical RS-485/sensors, 24–72h/power loss, full C2–C6, R2 import, ordinary/fast writer periods and a final secondary-writer drain protocol. CSV/backup confirm their own prefix; the primary redb history may be newer. The historical first-KJN-slice report follows below.

Historical report of the initial headless slice, before the shell. Date: 2026-10-23. Platform: **Windows 11, 10.0.22631**, Rust/Cargo 1.96.0. Windows 10, low-end machines and 24–72-hour runs are not accepted. This is the first end-to-end C0–C1 slice and selected C2 fault checks, not completion of the whole architecture.

## Reproduction

```powershell
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace --locked
cargo build --workspace --release --locked
python tools/validate_core.py
```

The validator creates its own target/qa/core-date-pid profiles/processes/sockets and saves report.json. It does not use working user profiles, COM or external projects. A Python decoder independently verifies sequence, zlib CRC and the deterministic value formula; the Rust reader is not the sole reference.

19 Rust tests and 18 end-to-end checks cover separate sources, stable slots, exact u64 transport, duplicate/conflicting batches, invalid samples, staleness without input, settings revisions, IPC bounds, exclusive profiles, independent CRC reading, recovered quality, forced core death, CRC startup refusal, separate recovery copies, preserved incomplete tails, another recovery restart and responsive status after disk failure. The deterministic portion produced **27 batches / 459 samples**.

Disk failure is simulated by blocking creation of the next segment. A Rust test also checks writer poisoning on write failure. This is not physical disk removal or proof of every partial sync failure. Byte-by-byte final-record truncation tests verify the intact prefix and unchanged original.

## Preliminary resources

| Metric | Result |
|---|---:|
| Release kern-core.exe | 1,025,024 bytes, 1001 KiB |
| Release kern-demo.exe | 465,408 bytes, 454.5 KiB |
| Core working set after test input, five seconds idle | 4,481,024 bytes, about 4.3 MiB |
| Same process private bytes | 974,848 bytes, about 0.9 MiB |
| CPU increment over those five seconds | Zero at GetProcessTimes resolution |

CPU is per process as a share of one full CPU core. A short zero reading does not mean literally no consumption. GPU counters were not measured; this slice creates no graphics context. Executable size is not RAM usage. These are observations from one run, not universal budgets.

## Still outstanding

- Windows 10 x64 on the low-end laptop, confirming its exact Intel model; 2012 Mac/macOS later.
- Long runs, multiple-source rates/scaling, disk usage and large-history recovery.
- Complete C2 fault matrix: real/partial sync failures, power loss, missing segments and interrupted recovery boundaries. Some structural failures currently stop safely rather than automatically continue.
- Per-plugin permissions, subscriptions, supervision/bounded restart; current sources are launched explicitly and not automatically restarted.
- Interpreter/maps/activation, physical parameters, working formats, backup, mandatory menus and charts.

A build, passing tests and production readiness are different results. The next UI component builds on the current contract without hiding these limits.

[Machine-readable report and source fingerprint](../validation/core-0.1.0.json).

A separate short run used two six-channel sources with a 100 ms sleep after each acknowledged batch: 200 batches/1200 values. During five observed live seconds the core working set was 4,444,160 bytes (about 4.2 MiB), with zero CPU increment at counter resolution; this is not peak load. [Report](../validation/core-resources-0.1.0.json).

## Native shell addendum

After shell integration, 20 Rust tests, the existing 18 raw scenarios and 14 desktop scenarios passed. `python tools/validate_desktop.py` exercises real Windows controls, settings, package start/stop, UI-process crash/thread hang, bounded restart/safe mode, normal closure and explicit reopening; an independent reader checks recorded batch counts. [Shell report](../validation/desktop-0.1.0.json), [raw rerun](../validation/raw-with-desktop-0.1.0.json), [contract/plan](PLUGINS.md).

The resource numbers above belong to the previous source fingerprint, not to core plus shell. The desktop report includes new executable sizes; GPU, weak hardware and endurance remain unaccepted. Initial shell supervision is implemented; general processing-plugin supervision remains ahead.

An additional short observation showed about 10.8 MiB shell working set and 4.7 MiB for the core in desktop mode; shell CPU increased by zero at counter resolution over five seconds. This is idle on this Windows11 host, not a budget/GPU/weak-machine guarantee. [Raw metrics](../validation/desktop-idle-0.1.0.json).

## im2480 source

Six driver tests (26 Rust total), including identical-batch retry after an uncertain acknowledgement, and 17 end-to-end checks against an independent COM peer additionally passed: types/CRC/loss/recovery, address isolation, stable expansion, busy-port refusal and release. The already-running emulator separately supplied 5 modules / 30 channels / 10 batches / 60 samples confirmed by an independent reader. See [IM2480](IM2480.md) for contract/reports/limits. Core/state protocol were unchanged; physical/endurance acceptance remains ahead.

The working backup now uses hourly-v2/Zstd1: accumulated history is31.6MB versus the retained former1.73GB file. A private copy verified723140 result recipes and blocks containing16165 full snapshots across51files. Catch-up and continuing intake were confirmed; this is not month-long size acceptance.
