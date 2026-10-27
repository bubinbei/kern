# Profiles, IM2480 migration and startup — U5

2026-10-27. This is the source/release contract, not a working-installation deployment notice. [UI plan](UI_STATE_REPAIR_PLAN.md), [validation](CORE_VALIDATION.md).

## Plain-language model

The package contains replaceable executables, manifests and examples. **Your profile holds settings and measurements.** Updating a package must not overwrite the profile. Two profiles can share executables while retaining different ports, maps, layouts and startup policy. Two sources still cannot own the same physical COM port simultaneously.

Two actions now have distinct meanings:

| Action | Effective time | Persistence |
|---|---|---|
| Start with KERN, in ⋮ → Startup | Next full core start | Saves desired behavior; does not change current processes |
| Start/stop now | Current session | Changes current process/supervisor intent without changing startup policy |

Example: CSV startup is enabled. Stopping it now keeps it stopped through rescans and reopening the window. A full core stop/start enables it again. To keep it off next time, clear and save its startup checkbox.

The system shell is mandatory and cannot be disabled as an ordinary plugin. Closing its window leaves acquisition running. Crash recovery is limited to three launches in 60 seconds; safe mode does not rewrite desired startup.

## Profile selection and files

`kern-launch.exe --profile C:\KernData\well-01` explicitly selects a profile. A fresh installation without this argument uses `%LOCALAPPDATA%\Kern\profiles\default`. An existing `data/prototype` beside the older bundle, containing history or startup policy, remains in use **in place**: measurements are not copied automatically. Changing the working directory does not affect this default selection. An explicit relative `--profile` is relative to the caller's working directory; use absolute paths in shortcuts.

| Profile file | Purpose |
|---|---|
| `profile-schema.json` | Bootstrap metadata version and new/legacy classification |
| `startup-policy.json` | Schema 1, revision, new/legacy origin and desired startup per package ID |
| `plugins/im2480/config.json` | Authoritative saved IM2480 line configuration |
| `plugins/im2480/migration.json` | Durable completion marker, source and validated initial configuration |
| `im2480/config-history/*.json` | Existing bounded line-change history, not moved merely for naming consistency |
| `im2480/owner.lock` | Exclusive source ownership; also guards migration and stopped-process saves |

Primary history, backup, CSV, presentation and annotations retain their existing paths: [file inventory](DATA_FILES.md). New startup/IM2480 files appear there with the same validated Explorer actions.

The bootstrap marker is written **before** history and policy. After policy verification it records completed initialization: a missing initialized policy is a restoration error, not permission to recreate defaults. If interrupted after the marker but before policy, restart still recognizes a new profile and never imports legacy hardware startup. New headless profiles receive the same safe marker. A genuinely older profile with history imports previous launcher behavior once: processor, CSV, backup, charts and IM2480 enabled.

New profiles enable installed software processor/CSV/backup/charts, keep IM2480 disabled and never silently enable unknown packages. Missing packages are not substituted. Rescan neither starts a newly discovered package nor cancels an explicit stop. A subsequent full core start applies saved IDs. Opening the window no longer creates a test calibration: launcher does not call SaveCalibration or wait for a mandatory test map.

## Lossless IM2480 settings migration

1. First source start or explicit settings save checks profile and legacy package files. Old manifests with `--config config.json` remain supported. After replacing the manifest with one without that argument, standard package `config.json` still counts as a migration source.
2. The source must pass full IM2480 validation. It is published to the profile only when the destination is absent, then reread and compared. The original remains unchanged and is not deleted.
3. A durable `migration.json` follows successful verification. Before that marker, two different copies are a **conflict**, not permission to choose arbitrarily or open COM. Restart after interruption between copy and marker completes migration when copies match.
4. After the marker, profile configuration is authoritative. The old installation copy is archival and no longer compared with live edits. A missing migrated profile file is an explicit restoration problem, never silently replaced by the old copy.
5. A running source holds owner-lock, prohibiting migration/stopped-provider saves. Live apply/rollback stays in IM2480's process. Viewing the screen only reads configuration and never changes port/process/calibration revision.

A new-profile example may intentionally contain a blank port. It is previewed as an incomplete template, not published as active configuration or used to open COM. In Modules, use ⋮ → Modules and line settings, choose port/baud/modules, accept the draft and apply. With acquisition stopped, this saves the profile without opening a port. Then explicitly start acquisition and separately choose whether it should autostart. Unsaved line settings block starting; an already running source can still be stopped with a draft.

Conflicts, unsupported versions and damaged configuration preserve originals. Do not delete the marker to make migration restart. Stop the source, copy the profile, then deliberately repair/restore the chosen file. Automatic merging and a second IM2480 instance are outside this stage.

## Contract and implementation boundaries

Policy/marker are bounded JSON, 16 KiB; up to 32 IDs of 64 ASCII characters. Policy uses validation, `expected_revision`, a lock and atomic replacement. Unknown versions/corrupt existing files are never replaced by defaults. Unavailable policy prevents optional autostart while required shell exposes diagnostics and an available core continues acknowledging raw. If initial metadata cannot be created at all, bootstrap fails before history creation to avoid misclassifying a new profile as legacy on restart.

Migration uses temporary write + fsync and atomic no-replace publication through a hard link. The filesystem must support regular-file hard links; the validated Windows environment is NTFS. Failure does not fall back to non-atomic overwriting. Actual power loss, FAT/exFAT and network filesystems remain unaccepted.

Local presentation API: GET/POST `startup-policy`; POST accepts exactly `{expected_revision, plugins}`. GET `im2480/status` also returns saved configuration/origin/path; POST `im2480/configuration` accepts `{expected, config}` for a stopped source only. Presentation key, Host/Origin and body bounds remain enforced. Startup reuses the U1 form adapter: saved/draft, save/discard/stay, conflicts and GET reconciliation after lost replies without repeating POST.

IPC adds StartupPolicy/SaveStartupPolicy and PluginConfiguration/SavePluginConfiguration. These are management requests, not measurement events, handled by supervision outside the state actor/disk worker. The first built-in IM2480 bootstrap provider calls its safe Config library; no port opening/acquisition driver enters the core. This is not a universal provider SDK. Acquisition remains a separate Rust process. Package IDs and current PIDs are distinct; multiple COM instances are not introduced.

`kern-launch --action start|stop|status|check [--profile ...]` uses one profile resolver. Start launches the core if needed and opens mandatory kern-ui-host even with charts disabled; reopening never forces a plugin list or cancels a temporary stop. The ui-endpoint kind/PID is validated; stale endpoints are refused. Charts is a builtin renderer without PID; neither required shell is optional startup policy. Host crashes restart within a bounded budget independently of writers; exact timing/compatibility: [U6](UI_HOST.md).

The packager accepts `--output` for isolated QA bundles. New packages contain `config.example.json`, not mutable `config.json`. Older package configuration is preserved and excluded from the resource manifest. Packager `--config` selects a validated **example**, never changes an existing profile. Stop/status/check scripts use the same launcher resolver. Working deployment requires separate validation and a profile copy.

Startup/COM configuration remains outside measurement history. `.kbk` is not a complete backup of those files: transfer the whole profile for operator configuration. Raw/parameter/CSV/hourly-v2 format and cadence are unchanged.

## Validation

`python tools/validate_startup_profile.py` compiles a tiny synthetic probe without device APIs, builds an isolated QA package/profiles, and uses real core/supervisor/host/launcher/browser. The IM2480 ID runs the **probe**, not a hardware driver. Coverage includes two profiles/different cwd, old manifest/archival source, startup/stop/rescan/restart, retry limits, unknown policy, acknowledged raw, guarded forms/conflict/lost reply and unchanged calibration revision. Runtime assets match source; evidence includes seven executable hashes. Unit tests separately cover owner-lock, partial transfer, conflict, blank templates, unsupported files and interrupted bootstrap.

Real COM/live rollback needs a separate dedicated-stand validation. `validate_im2480_modules.py` still requires explicit test ports and is not run automatically here. Working profile/old dist, weak hardware, Windows10/macOS and endurance/hardware acceptance are unchanged. U6 extracted the mandatory host; U7 is accepted in a [separate bundle](DELIVERY.md). Working-profile migration/activation remains separate.
