# U7 — validation and a separate KERN bundle

This stage integrates U0–U6 into one verifiable bundle. It accepts a prototype on synthetic data, not replacement of a working recorder without preparation. New directory: `dist/Kern-Prototype-0.1.0-U7`; previous `dist/Kern-Prototype-0.1.0` and its profile remain separate. The delivery archive ends in `-U7.zip`.

## Opening the new interface

Open **Start-Kern-Isolated.cmd** in the new directory. It selects only this bundle's `data/isolated`: old measurements/settings are not attached. A new profile has no calibration map and keeps IM2480 disabled. Choose parameters in the interface; no COM opens until the source is explicitly configured and started. This is an empty exploration profile, not synthetic measurements substituted for existing records. Runtime needs neither Python, Rust nor internet; installed Edge/Chrome is required.

Root `Start-Prototype.cmd` / `Stop-Prototype.cmd` now select this same isolated profile. Matching commands are **Stop-Kern-Isolated.cmd**, **Status-Isolated.cmd**, **Check-Isolated.cmd**; check data after stopping. Closing the browser does not stop the core. Ordinary `Start-Kern.cmd` retains the LOCALAPPDATA/portable resolver, so use the Isolated commands for first exploration of this delivery.

U7 changes neither raw/CSV/`.kbk` format, recording cadence nor calibration events. Screens/plugins/files/preferences: [UI_HOST](UI_HOST.md), [PROFILE_STARTUP](PROFILE_STARTUP.md), [DATA_FILES](DATA_FILES.md).

## What the manifest proves

For new builds, rustup selects Rust 1.96.0 from rust-toolchain.toml. The source fingerprint includes this file and the uPlot JavaScript and CSS embedded in the UI host.

Schema2 `manifest.json` lists **only shipped resources**, their relative paths, byte lengths and SHA-256. Profiles, old package `config.json`, an archival `kern-charts.exe` and unrelated retained files never become shipped resources. It also records git revision, dirty-worktree state and a source fingerprint/file scope. A source fingerprint alone does not prove executable provenance; U7 validation binds a build, tests and executable comparisons.

From the source checkout:

```powershell
python tools/bundle_manifest.py dist/Kern-Prototype-0.1.0-U7 --source --release
```

These delivery tools use Windows and Python 3.12+ (including junction recognition). Verification compares resources and seven unique executables with tested `target/release`; CSV/backup writer copies must match. Changed/missing files, unsafe paths, links/aliases and unknown schemas are refused. Extra user files are not deleted. Hashes detect accidental mismatch; they are not publisher signatures.

Before its first bundle change the packager checks existing executables and refuses occupied/unwritable files. This Windows safeguard is not a transactional updater. Deliver into a fresh directory beside the old installation rather than overwriting a running application.

## Previous installation and rollback

At U7 entry the old core reported intake stopped at the 4 GiB quota, with IM2480/interpreter stopped. U7 does not change those processes/files/settings. Delivering a new bundle does not resume old intake. A01 was accepted separately on synthetic segments; this stage does not migrate the actual 4 GiB working database.

For a real transition first stop the old core, wait for its writers to exit and close the interface window. Save the **entire profile** and separately configured external backup directories. Active `.kbk` needs its neighboring `.tail`. Copying live redb or an inconsistent `.kbk`/`.tail` pair is not an accepted recovery copy. A path in settings does not include that external directory in the profile.

Run new executables only against a **different copy**, retaining original data and executables. Explicitly review hardware autostart and file destinations first; a saved external path may still target old backup data. Never open a migrated copy with old executables. Rollback means old executables plus untouched old profile/external archives; new measurements made after the transition are not automatically merged back.

U7 implements neither coordinated live-copy/drain nor automatic working-installation migration. Activation remains a separate operator action. U7 tests the previous installed **KERN** executable headlessly using only new synthetic data, stops all processes, verifies a full copy byte-for-byte and opens only that copy with the new core and explicitly disabled hardware autostart. Original synthetic data is hashed again afterward.

## Repeatable acceptance

```powershell
python tools/validate_release.py --bundle dist/Kern-Prototype-0.1.0-U7
```

The suite runs fmt/clippy/Rust/Python/release-build, then packaging and packaged integration, followed by U0–U6 and relevant regressions. Sources/executables must remain unchanged during the run. Evidence includes commands, logs/results with hashes and coverage of ten mandatory scenarios. [U7 evidence](../validation/release-20261027.json).

| Plan scenario | Validation | Evidence boundary |
|---|---|---|
| 1. Settings, restart, cwd, two profiles | ui_delivery, parameter_settings, startup_profile, chart_workspace | Real saves/restarts; IM configuration saves with its driver disabled |
| 2. Conflict and late GET | settings_forms, chart_workspace, startup_profile | Two browser contexts and controlled HTTP delays |
| 3. Write failure, corrupt JSON/schema, lost response | ui_delivery, core, settings_forms, chart_workspace | Real Windows read-only file; some quota/HTTP faults are injected |
| 4. Dirty navigation and independent forms | settings_forms, ui_registry | Save/discard/stay across all listed exits |
| 5. Widths, tiles, flags, port and browser storage | chart_workspace | Fresh browser contexts and actual host/core restarts |
| 6. Removed/restored parameter ID | chart_workspace | Binding and width survive |
| 7. Independent stop and backlog | ui_delivery, ui_host | Real processes; raw continues; explicit stop suppresses respawn |
| 8. Explorer and safe paths | file_inventory + native supplement | Win32 QA folder/file actions; a separate existing Windows path with Cyrillic and spaces was accepted by the selection API. Visual selection was not inspected. No non-ASCII filename was created |
| 9. Backup paths, sizes, quota | file_inventory, backup_settings, ui_health | Real directory/codec changes; red quota independent of IPC liveness |
| 10. Density, hidden polling, raw and gaps | ui_delivery, ui_registry, parameter_settings, Rust plot tests | 1280×720, controlled inputs; geometry prevents the status row from covering curve titles. No weak-hardware resource claim |

`validate_prototype_managed.py` is an older manual hardware test, **excluded** from this suite. It requires `--allow-live-emulator` and separate COM authorization. Automated acceptance uses synthetic input and separate `target/qa` profiles; all new filenames are ASCII.

## Gaps during plot reduction

The audit found that a bucket could retain only its first missing value and draw a continuous line across later gaps. Only that display algorithm is fixed. It now retains gap-envelope boundaries and conservatively omits interior points between first/last gaps; zoom in for detail. Clean buckets retain endpoints/extrema. The response stays bounded to 5000 points; archives are unchanged.

The test enumerates all 1024 quality patterns for ten points and three arrival orders: adjacent non-null response points must never hide a missing input between them. This does not close all of A10: long-history query cost and resource measurement remain separate work.

Not accepted here: real sensors/COM, Windows 10, J4125/Mac2012/macOS, GPU, 24–72 hours, power loss, monthly volume, retention, coordinated drain or live-copy. Weak-hardware manual validation remains necessary; U7 does not replace it.
