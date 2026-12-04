# Repairing KERN's interface, settings, and file overview

Status: **U0–U7 accepted on 2026-10-27 for the prototype**. Operational acceptance and working-profile migration remain separate. Prepared on 2026-10-26 against revision `b086bdf`. Basis: the [audit](AUDIT_2026-10-26.md) and the owner's report that settings are not retained and file locations are unclear.

Following the owner's U7 review, the next plan is [O1–O5: simple interface and connection wizard](OPERATOR_WORKFLOW_PLAN.md). All settings belong in one window; ordinary actions must not disable charts; an internal plugin need not have a workspace tab. These are new requirements for subsequent implementation, not completed changes. They supersede optional-renderer and service-tab decisions while preserving U0–U7 storage/state validation results.

Execution order for the next model: [OPERATOR_IMPLEMENTATION_PLAN](OPERATOR_IMPLEMENTATION_PLAN.md), starting with **O1.1**. It specifies changes, scope, tests and how to update obsolete U-test expectations.

This document deliberately specifies the order, boundaries, and validation for each step. The next implementer must complete one stage at a time, preserve the existing interface, and not declare success based on a successful build alone.

## Completed U7

A separate `dist/Kern-Prototype-0.1.0-U7` bundle is accepted with required UI host, optional renderer, forms/profile settings and schema2 resource manifest. Hash/inventory checks compare seven unique executables against release; packaging refuses occupied executables before writing and excludes user files/profiles. `Start-Prototype.cmd` and new `Stop-Prototype.cmd` select only new `data/isolated`, with IM2480 off. Launching does not depend on PATH executable discovery. The status row no longer covers curve titles, checked by element geometry. The running old installation and 4 GiB database are not replaced.

[U7 evidence](../validation/release-20261027.json): fmt/clippy/release, 88 Rust/17 Python, 17 integration suites and coverage of ten scenarios. The packaged launcher works from another cwd and retains native/IM/map/UI/backup/startup state across full restart; explicit stops/backlog preserve acknowledged raw. A real Windows read-only failure retains file/draft. The previous KERN executable creates only synthetic legacy data headlessly; a complete stopped copy is verified, only that copy is adopted, and the original remains unchanged. A separate existing Unicode path is accepted by Win32 without creating non-ASCII names; visual selection was not inspected. Some UI/HTTP/quota faults are injected, not physical full-volume acceptance.

The display portion of A10 is fixed: a bucket cannot draw continuity across repeated gaps. Its gap envelope is conservative, response stays within 5000 points and raw/archives are unchanged; 1024 quality patterns × 3 arrival orders. A10 long-query cost remains. Launch/verification/rollback and limits: [DELIVERY](DELIVERY.md). All U stages are accepted for the prototype; working migration/COM, weak hardware, GPU/72 hours/power loss, retention/drain/live-copy remain separate tasks.

## Completed U6

Mandatory `kern-ui-host` is physically extracted: common HTTP/API, tabs/navigation, settings forms, parameters, IM2480, file/writer views moved to the new crate. Charts retains renderer/CSS/gradient form; schema2 builtin_ui API1 enables it without exe/PID. Native/legacy schema1 stays readable; a validated old charts manifest becomes a renderer without spawning its old host. Trusted assets are embedded at build time; there is no external JS sandbox. Profile preferences survive Stop/package removal.

Required-host supervision uses a private session/accept-loop progress, 2 s pulse, 10 s lease, 1 s retry, three launches/60 s and manual retry in the native shell. Headless raw, acquisition and writers stay independent. Launcher opens ui-endpoint after kind/PID validation even with charts disabled. After host restart the old window must be reopened; its key is not transferred automatically. Contract and explanation: [UI_HOST](UI_HOST.md).

[U6 evidence](../validation/ui-host-20261027.json): real QA bundle, six synthetic channels, managed browser disable/removal/return/fault, retained forms/workspace/flags and stopped plot requests; then actual owned-host termination/suspension, restart/safe mode/retry, schema1, headless and missing exe. A discovered race is fixed: module_disabled during rescan must not permanently fault the renderer. 86 Rust/13 Python, fmt/clippy/release and targeted regressions passed. Working profile/COM/dist unchanged. Next is U7, not completion of the overall plan.


## Completed stage U0

The web interface now has an independent primary-recording status: disk/quota errors remain visible on every workspace and inside dialogs; settings notices cannot overwrite them. Lost connectivity retains the last disk fault until a new clean status; a stalled status expires on a monotonic 3.5-second timer. Snapshot/plot failures no longer imply lost core connectivity. Waiting for inputs, pending writes, newly acknowledged raw data and processing lag are distinct.

[U0 report](../validation/ui-health-20261027.json): six browser groups with API-boundary fault injection, 113 newly acknowledged synthetic batches during acceptance, 60 Rust tests, release/fmt/clippy and six transport groups. Parameter editing and previous chart interactions were rerun. The working profile/COM were not used; dist and the running application were not updated. This stage does not resolve database limit A01 or settings persistence U1/U2.

## Completed stage U1

Chart and backup settings now save through separate forms in the common dialog. The button identifies the selected section; saving/reloading one does not write another. Close, Escape, section changes, contextual entry and programmatic navigation offer Save/Discard/Stay for edited drafts. Explicit Cancel discards drafts and rolls back the preview. Closing the entire browser window also has a standard beforeunload guard.

Revision conflicts and write failures preserve the draft. After a lost POST response, GET verifies current contents without a second write. Late GETs cannot replace a newer saved revision. One unavailable form does not block another section or replace a damaged document with defaults. Backup shows separate saved/applied revisions and pending/error/unknown/not_running states; status polling leaves the draft intact. Calibration and IM2480 line editors retain their existing commands; moving them into the shared shell remains a later stage.

[U1 report](../validation/settings-forms-20261027.json): 10 browser groups, two windows, lost responses/late GETs and 462 newly acknowledged synthetic batches. 60 Rust/13 Python tests, fmt/clippy/release passed; U0 (6 groups), parameter editing (28), chart interactions (9) and backup (8) were rerun. The dirty-form departure scenario failed before the fix. Settings/file protocol schemas are unchanged; working profile/COM/dist were not updated. Next stage: U2.

## Completed stage U2

Tracks, curve membership/order, relative widths, interval, automatic scales and top-value mode now persist in the profile. Loading precedes the first layout. Missing parameter bindings retain their position with “Parameter unavailable”; an explicitly empty layout is not filled with defaults. Scrolling starts live. The UI supports one current view; a manager for multiple named views remains unimplemented.

`presentation-settings.json` is now v2, preserving all three v1 gradients. Appearance and workspace have independent revisions under one file lock: 450 ms workspace autosave never writes the appearance draft. A visible error remains until recovery; conflicts require “Load saved” or “Save my version.” GET reconciles lost responses without another POST. beforeunload guards pending writes; normal persistence follows actions rather than relying on window closure.

Flags reside in `chart-annotations.json`, reuse the stable backup profile_id and retain raw IDs as strings. The server verifies new/changed anchors against committed plot data; deletion does not require historical data to remain available. The limit is 80, without truncation. DOM updates are not reported as durable saves. Accessible legacy browser flags require explicit verified import; original localStorage is preserved. Malformed JSON/unknown versions are not overwritten; invalid localStorage cannot prevent startup. The browser cannot automatically read another old origin/port.

[U2 report](../validation/chart-workspace-20261027.json): isolated synthetic profile, actual host restart with a changed port and full pipeline restart, fresh browser contexts, two windows, independent scopes, failed/lost responses, an empty view, missing IDs and raw-anchor verification. 65 Rust/13 Python, fmt/clippy/release and U0/U1/editor/chart/backup regressions. Reading existing backup settings no longer acquires the writer lock; a test reproduces lock ownership. COM/working profile/dist are unchanged; A01 and U3–U7 remain. Next: U3.

## Completed stage U3

One built-in UI registry in `ui-registry.js` defines IDs, titles, screen/settings, availability and lifecycle. It supplies workspace tabs, settings sections, contextual ⋮ and the management list. U1 guards/scopes and U2 profile documents are preserved. Backup, CSV and the shell now have their own workspaces; chart controls appear only on Charts. Dense tables and domain editors are retained.

Package presence is distinct from process state: confirmed absent packages have no tab; installed stopped/failed processes retain their diagnostics screen. Unknown status is never reported as running. In headless mode without a package manager, local built-in interfaces remain accessible with unknown status; process controls require a confirmed catalog. Removing a package while its form is open preserves the draft and disables writing; the draft remains when the package returns.

`mount` runs once; `activate/deactivate` manage selected-screen polling/animation. Scopes release timers/listeners/observers; `dispose` releases the renderer while preserving profile data. Reconnection after dispose requires a UI reload; external JS hot-loading is unsupported. Shared health/snapshot and draft persistence remain host services. Render/settings exceptions stay within their module without blocking neighbors; this cannot contain an infinite loop on the shared JS thread. Unknown native IDs receive text-only diagnostic adapters; metadata script/HTML URLs are never loaded. The server command allowlist remains an independent authorization boundary, not a screen inventory.

[U3 report](../validation/ui-registry-20261027.json): nine browser groups on a synthetic stream, faults/package removal/unknown catalog, dirty-draft retention, no heavy inactive-screen polling, repeated activation/dispose and 1280×720. Catalog/process states and one start command are simulated at the API boundary; no real COM is opened. Passed: 65 Rust/13 Python, fmt/clippy/release and U0/U1/U2/editor/chart/backup regressions. Working profile/COM/dist unchanged. The host remains inside charts; extraction belongs to U6. Next: U4; A01 remains separate.

## Completed stage U4

The registry now includes the system Data and files screen; backup/CSV workspaces share its renderer and DTO. Active redb versus the entire manifest collection, `.kbk` + `.tail` versus current backup collection, known legacy archives, CSV, settings and logs are separate. Saved destination is distinct from the actual writer report. Sizes, volume/free capacity, measurement time, unknown and incomplete totals remain explicit. CSV publishes separate telemetry only after sync; data formats/cadence are unchanged.

One background worker starts measurements at most every five seconds; directory scans continue in steps of 400 entries/40 ms, depth four/queue 256. The native bridge accepts artifact ID + action only, resolves again and refuses missing/traversal/junction paths. Win32 Shell calls stay in the existing OS boundary and create nothing. QA-folder opening/CSV selection calls succeeded; visual selection was not inspected. Detailed explanation, API, limits and commands: [DATA_FILES](DATA_FILES.md).

[U4 report](../validation/file-inventory-20261027.json): eight browser/bridge groups with real synthetic writers; plugin catalog and UI faults use API injection. 78 Rust/13 Python, fmt/clippy/release, exact stationary collection accounting, incremental scans, safe path resolution and earlier UI/storage/CSV checks. Development defects in `.tail` naming and Windows Shell path spelling were fixed before final acceptance. Working profile/COM/dist remain unchanged; consistent-copy export, retention and U5–U7 remain. Next: U5 startup/profile migration.

## Completed stage U5

IM2480 configuration belongs to profile `plugins/im2480/config.json`. Migration validates Config, publishes a no-replace copy and then a marker; preserves the source, reports pre-marker conflicts and treats the profile as authoritative afterward. Old manifests and retained configuration after manifest replacement are supported. A running owner prevents migration; the stopped provider permits setup without COM. Live apply/rollback stays in IM2480.

`startup-policy.json` owns desired startup while supervision owns current processes. Saving neither starts nor stops them; stop does not change checkboxes; rescan/reopening cannot cancel stop; full restart reapplies policy. A marker before history distinguishes new profiles from legacy imports across interruption. New profiles never silently start IM2480 or create test calibration. Unknown/corrupt metadata is preserved and optional startup refused. Shell is mandatory; recovery is bounded to 3 launches/60 seconds.

Launcher uses explicit profile → existing portable `data/prototype` → LOCALAPPDATA for new installations. Packaging contains defaults, preserves older mutable configuration and excludes it from resources. Working dist is unchanged. Detailed files, explanation, API and limits: [PROFILE_STARTUP](PROFILE_STARTUP.md).

[U5 report](../validation/startup-profile-20261027.json): nine process groups and four browser groups in an isolated QA bundle, two profiles/different cwd, real supervisor/host/launcher and synthetic probe instead of IM2480. Covers stop/restart/safe mode, old/new manifests, repackaging, unknown policy with continued raw, conflicts/lost POST and reload; served assets/seven executable hashes. 84 Rust/13 Python, fmt/clippy/release and UI/desktop/storage/backup regressions. COM/live rollback, working profile/dist and hardware/endurance acceptance remain separate. Next U6; the whole plan is not complete.

## Separate A01 repair before U4

After U3 the owner prioritized primary-database stoppage at 4 GiB. A01 is the audit's primary-history lifecycle finding, not the compressed recovery file. [Segments without deletion and checkpoints](STORAGE_LIFECYCLE.md) are implemented; [acceptance](../validation/segmented-history-20261027.json) covers backlog, restart/crash and multi-segment restore. Source/release are updated, but working dist and the old profile are unchanged. Working acquisition is not claimed to have resumed. U4 remains the next UI stage; retention/deletion and coordinated drain are not implemented.

## The outcome the operator needs

The operator sees one main window. Each installed plugin has its own workspace tab and settings section. Examples: Charts, Parameters, IM2480, CSV recording, and Recovery backup. A writer's workspace is small: recording status, files, size, and lag. Plugins is the system screen for installation and status, rather than a screen the operator must visit for every setting.

There is one settings entry point: **⋮ in the upper-right corner**. From IM2480 it opens IM2480 settings; from Charts it opens chart settings. Sections appear on the left, the selected form on the right. Do not add other gears or duplicate menus. Calibrating a selected parameter remains a work action on the Parameters screen, not a second entry point to general settings.

The saved layout returns after closing the window and restarting KERN. The operator can see which profile is open, where its data resides, which file is being written now, how much space is occupied, and how much is free. Each location offers Open folder; an available individual file offers Show file.

## Rules that must be preserved

- Read `AGENTS.md`, run `python tools/project_context.py start core`, and inspect the current diff. Source references in this task describe b086bdf; verify the current files before editing.
- Do not delete or recreate the working profile, calibrations, JSON configuration, archives, or `localStorage`. Do not rewrite old archives. Run all tests first in a new `target/qa/...` profile with synthetic data.
- Do not change the raw-data contents, 10-second snapshot interval, algorithms, hourly-v2 format, or COM rules during UI work. Do not introduce candles, a general formula language, another database, React/Redux, or a broker merely to reorganize screens.
- Do not call a file successfully written to disk “applied” until its owner confirms application. An error, revision conflict, or unavailable component must not become a successful save.
- Do not store authoritative measurement or calibration settings in the browser. A web store holds a display copy and a draft; the server-side owner remains the sole authority.
- New file and directory names must be ASCII. Russian labels and text are allowed. Support external user-selected paths containing spaces or Cyrillic characters without renaming them.
- Preserve dense tables, a readable font around 14 px, rows around 25 px, the existing color theme, and keyboard operation. Do not replace tables with large cards.
- The working profile was found stopped at its 4 GiB quota. UI repairs **do not resume recording**. Audit item A01 is a separate mandatory task. Do not hide it by raising the limit or replacing the old profile with an empty one.

## 1. Established causes: do not start with guesses

This table records the b086bdf baseline before U0–U2; completed repairs are described above.

| Area | Current behavior | Required behavior |
|---|---|---|
| Tiles: three sliders | `presentation-settings.json`, revision/lock/atomic write; a unit test exists | Preserve this mechanism and extend it through schema versioning |
| Tracks, curves, their order and widths | JS `tracks` and DOM styles; recreated after reload | A profile-owned layout document and API |
| Interval, automatic scales, top values | JS/HTML defaults; no durable storage | Persistent chart preferences |
| Flags | `localStorage['kern-flags']`; the host uses a random port | A profile file exposed through an API, independent of browser origin |
| Maps, bindings, manual values | The core journal; saving and activation are separate | Do not duplicate them; display both revisions and disk errors |
| IM2480 line settings | Installation file `plugins/im2480/config.json`; history in the profile; Apply exists | Migrate to the profile; retain a distinct owner and application errors |
| Backup settings | `backup-settings.json`; actual path and `active_revision` in writer status | Preserve these; make desired and effective settings clearer |
| CSV | Path and behavior are fixed in code; no interval form | Honestly display fixed settings for now; do not imitate an unsupported setting |
| Plugin startup | Temporary `wanted` state and a fixed launcher startup list | A saved startup policy separate from the current PID/state |
| User presets | `parameter-presets/*.json`, with separate versions | Retain them and include them in the overview and future configuration export |
| Shared Save button | Appearance and backup are saved sequentially | Save only the current section, with its own result |

Start with: `crates/charts/web/app.js`, `app-settings.js`, `parameter-settings.js`, `im2480.js`; `crates/charts/src/presentation_settings.rs`, `backup_settings.rs`, `main.rs`; `crates/core/src/desktop.rs`; `crates/launch/src/main.rs`; `crates/im2480/src/management.rs`.

The owner's report that “plugin settings are not saved” has not been reproduced for every form. Before fixing a particular form, record: what changed → which button → API response → file/revision → behavior after reload and restart. Do not declare all JSON writers broken. For gradients, separately check whether a different profile or an old build is open. `localStorage` belongs to an origin, and the origin includes the port: [storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage), [origin](https://developer.mozilla.org/en-US/docs/Glossary/Origin).

## 2. Data ownership

| Data | Authoritative owner | Display/editor |
|---|---|---|
| Raw data, parameters, quality, active maps, and their history | Core dispatcher/journal | Read-only snapshot; commands through the core API |
| Source configuration | Instance configuration service plus the IM2480 process that applies it | IM2480 settings |
| Writer path, compression, and interval | The respective writer's settings service plus its applied status | That writer's settings section |
| Chart layout, tiles, and flags | Profile-owned presentation storage accessible through the UI host | Charts UI module |
| Tab order, selected tab, and startup policy | System profile service/plugin manager | General settings |
| Form draft, cursor/hover, and current animation | The individual UI module's memory | Do not save them as measurements |
| Process state, errors, actual files, and positions | Owning process/supervisor | Shared diagnostics, not a configuration copy |

A unified frontend store is acceptable as a small `saved/draft/status` registry keyed by module ID. All changes go through its actions. There is no need to `JSON.stringify` the entire window and write it every second. Do not move calibrations into `processor/config.json`: historical maps remain owned by the core.

A profile needs a stable ID independent of port, PID, launch path, or browser storage. Do not introduce a second inconsistent ID: backup already has a `profile_id`. When adding a shared registry, check the existing ID and migrate its association without renaming the archive. Do not save temporary IPC tokens or PIDs in user preferences.

## 3. A shared settings-form contract

Proposed service response: settle the names once in the protocol/DTO and reuse them.

```json
{
  "plugin_id": "backup",
  "instance_id": "backup",
  "schema_version": 1,
  "saved_revision": 7,
  "applied_revision": 6,
  "apply_state": "pending",
  "values": {},
  "error": null
}
```

This is the proposed common representation; connect existing APIs through adapters first. Do not break existing calls by mechanically renaming fields. For presentation-only settings, `applied_revision` equals saved after the owner successfully loads them. A stopped plugin reports an honest `not_running` state or an unknown applied revision.

Form lifecycle:

1. GET → validate → store `saved` → create a separate `draft` copy.
2. Editing a field changes only the draft. Tile preview is allowed, clearly indicated, and reversible.
3. Save sends **only the current section** and `expected_revision`; allow only one request in flight to prevent double submission.
4. The server validates the schema, bounds, and revision, writes atomically, and returns the canonical copy. The client replaces saved state only after the response.
5. If plugin operation changes, wait separately for applied status. “Saved, awaiting application” is a distinct state, neither an error nor “everything is already effective.”
6. Preserve the draft on error. On conflict, offer to reload or stay; do not overwrite configuration changed by another window.
7. A lost response leaves the outcome uncertain: reread the revision/operation ID instead of blindly issuing a new command. For calibrations, use the existing revision and activation mechanism.
8. Cancel restores saved state and reverts the preview. Leaving a dirty form for another section/screen offers Save, Discard, and Stay. Background refresh must not overwrite the draft.
9. Success messages have explicit scope: “Chart settings saved.” Saving one section makes no promise about another.

Input data and calibrations remain subject to the core journal and disk acknowledgment. Ordinary JSON requires a schema version, bounded size, expected revision, a lock, a temporary file in the same directory, sync, and atomic replacement that preserves the previous file on failure. Do not duplicate `atomic_json` implementations. When extracting a shared helper, remove the dependency of chart-setting persistence on the IM2480 crate. Do not replace an invalid or unknown file with defaults: show the error and preserve the original. Defaults are appropriate when a new profile has no configuration file.

## 4. Persistent chart workspace

Implemented U2 uses `presentation-settings.json` v2 and a separate `chart-annotations.json`; there is no second `charts-settings.json`. `revision` applies only to the three existing `charts` gradients; `workspace_revision` applies to the workspace. Reading v1 migrates in memory; the first successful save atomically persists v2. Unknown versions are not overwritten.

Example structure (illustrative IDs):

```json
{
  "version": 2,
  "revision": 3,
  "charts": {
    "tile_left": 0,
    "tile_right": 35,
    "tile_overall": 100
  },
  "workspace_revision": 7,
  "workspace": {
    "interval_seconds": 300,
    "auto_scale": true,
    "values_mode": "compact",
    "active_layout": "default",
    "layouts": [
      {
        "id": "default",
        "name": "Working",
        "tracks": [
          {
            "id": "track-1",
            "parameters": [
              "hook_weight"
            ],
            "width_weight": 1
          },
          {
            "id": "track-2",
            "parameters": [
              "pressure_in"
            ],
            "width_weight": 1
          }
        ]
      }
    ]
  }
}
```

Parameter identifiers here are examples; preserve existing IDs in the actual file. Initial limits: up to 16 named layouts, no more than six tracks and eight simultaneously displayed curves, matching the current limits; names ≤128 UTF-8 bytes; document ≤64 KiB. Widths are positive finite relative weights. Intervals must come from the UI's supported list. One layout with a stable ID is sufficient for the first step; a multiple-view manager is a separate extension.

Decisions the implementer must not guess:

- Load the saved workspace **before the first `layout()`**. Do not forcibly add the first six parameters when the map changes, as happens now. Create a default only when no workspace exists.
- If a parameter ID temporarily disappears from the map, preserve its layout binding and display “Parameter unavailable”; do not remove it on every refresh. Explicit removal belongs to the operator.
- After changing composition, widths, interval, automatic scales, or top-value display, perform bounded autosave 300–500 ms after the last action, with visible Saving/Saved/Error status. Do not write on every pixel of pointer movement. Do not describe window closure as safe while saving is incomplete; do not rely solely on `beforeunload` or `sendBeacon`.
- Save dialog sliders with an explicit button under the form contract. To avoid conflicts, background workspace saves must not overwrite the appearance draft: use separate server-side scopes/patches, or a coordinated queue in one store with expected revisions.
- Return time scrolling to live mode at startup. Do not persist cursor, hover, or popups. The last selected tab is a shell setting.
- A flag stores profile/parameter IDs, the original raw-event ID as a string, timestamp/value, and placement coordinates if needed; validate revision, schema, and bounds. Do not convert large u64 values to JS Number. Initially retain the current limit of 80 and do not silently truncate imports exceeding it.
- Add and remove flags immediately through a reliable API, with error reporting and reload. Changing only the DOM does not count as saving.
- Migrating presentation v1 preserves all three gradients. Do not overwrite an unknown version. Old origin-bound flags may be imported once from `localStorage` accessible to the current window, after validating profile/raw references; do not delete the source before confirmation. Data from another old port is not automatically accessible: do not promise the browser can discover it or collect the entire browser profile.


Implemented APIs (same presentation key): GET/POST `presentation-settings` retains its existing appearance response; GET/POST `chart-workspace` returns `{result, revision, workspace}` and accepts `{expected_revision, workspace}`. `workspace:null` represents an absent saved view only; a saved empty `tracks:[]` is deliberate. After v2, an older UI host must not open the same profile: no downgrade migration exists.

GET/POST `chart-annotations`: response `{result, revision, profile_id, legacy_imported, flags}`; POST `{expected_revision, profile_id, import_legacy, flags}`. Document v1 ≤32 KiB; each flag is `{id, raw, t, value}`, where `raw` is a canonical positive u64 string and `t` Unix milliseconds; IDs ≤64 ASCII. One collection ≤80; duplicate `(id,raw)` pairs are rejected. New-anchor validation has a two-second budget between bounded IPC calls; exceeding it never saves a partial collection. The browser queue allows ≤16 operations. Popup positions are recalculated from anchors. Failed writes retain the valid original and previous revision. Unacknowledged changes between the last action and persistence are not guaranteed under forced termination/power loss.

## 5. Screens, sections, and the system shell

First create one registry of **trusted built-in** UI modules: `id`, `title`, `screen`, `settings`, `availability`, `mount`, `activate`, `deactivate`, `dispose`. Use it for tabs, settings sections, and contextual ⋮ navigation. Avoid independent ID arrays in multiple JS/Rust files. A module without options still has a settings section showing status and an explicit “No configurable options yet.”

Installed, enabled, and running are different states. An absent package has no workspace tab. An installed but stopped package retains its tab with diagnostics, settings, and a start action. If a module fails, its screen displays the error while neighboring screens keep working. Switching tabs does not start or stop acquisition. `deactivate` stops polling/rendering without deleting saved preferences. `dispose` removes listeners/timers, not the profile.

An intermediate registry inside `kern-charts` is acceptable as a small, testable step. **Final boundary:** the shared web host belongs to the mandatory system shell; charts are an optional UI module. Stopping charts must not close IM2480, backup, or application settings.

For the extraction stage, use a separate `kern-ui-host` with minimal supervision as part of the mandatory shell, preserving the native `kern-shell` tray and headless core. Charts become a renderer module; a pure renderer does not need a dummy standalone process. Define the versioned manifest/component type and schema1 compatibility before changing packaging. Initially allow only verified built-in module IDs; do not allow arbitrary external JS/HTML, eval, or shared access to the core token. Do not launch a separate Chromium per tab. Leaving shared forms/navigation inside charts under a new name does not complete the separation.

Physically moving the host is a separate stage after state persistence. Do not rewrite the API, backup format, supervisor, and entire DOM simultaneously. A test that removes/disables charts while the system shell remains available is mandatory.

## 6. Profiles and plugin startup

The program package contains executables, manifests, resources, and defaults. The user profile contains settings, layouts, and data. Configuration paths must not depend on the current working directory. The target IM2480 path is `profile/plugins/im2480/config.json`; backup and presentation initially stay at their existing paths. A cosmetic mass relocation is unnecessary.

IM2480 migration: read/validate the old file → atomically create the new file only if absent → reread/compare → switch the resolver/launcher to the profile. Do not delete the old file. Before migration completes, two different files produce a diagnosable conflict rather than an arbitrary choice. Record completion with a durable migration marker after checking the new file. After that, the profile file is authoritative; the retained installation file is an archived source and is no longer compared as active configuration. A retry after a crash between writing the file and the marker must complete migration correctly. Do not change the port/process of a running source merely for UI migration. Applying saved configuration remains the responsibility of IM2480 and must retain rollback.

System configuration stores the desired startup policy; supervision stores actual PIDs, state, and errors. Distinguish Stop now from the Start with KERN switch: a temporary stop need not alter startup policy. The launcher reads the policy instead of enabling a hard-coded list on every launch. If an existing profile has no policy, import previous behavior once. Do not silently enable a hardware source in a new profile. Crash restarts are bounded; an explicit stop must not immediately respawn the plugin. The system shell is mandatory and cannot be disabled as an ordinary plugin.

Migration must be repeatable after a crash, preserve user edits, and not create a calibration revision merely because a window opened. Account for the distinction between package ID and instance ID now, but do not add multiple COM instances during this UI stage.

## 7. Data and files screen and Explorer actions

The system overview combines **descriptions** from owners. It does not write into their archives or become another writer. The same writer-specific row is also available on that writer's workspace tab.

| Row | Information to display |
|---|---|
| Core primary history | `measurements.redb`/future segments; actual size, threshold, recording/error state, committed position |
| Recovery backup | Actual active `.kbk` and `.tail`; size of the active pair and of the entire current collection separately; interval, compression, lag, volume |
| CSV | Active file, size, last acknowledged position/write, error; supported interval or “currently fixed” |
| Older retained archives | Separate category/available known locations; do not count them twice in the current collection or delete them automatically |
| Configuration/layouts | Exact files/profile directory, saved/applied revisions, error; do not expose secrets |
| Logs | Directory, size from an available bounded estimate, measurement time |

For each row: **purpose → actual path → size → state → actions**. For backup, distinguish Saved in settings from Currently writing when they differ. Do not label a configured path as the active file. Display sizes in KiB/MiB/GiB, with bytes on hover. Do not conflate file size, measurement volume, and the size of all files in a profile.

Measure disk/free space on the actual volume of each row; do not add the same volume's free space multiple times. For an unavailable external volume, show “unavailable,” the last known value/time, or “unknown,” not zero. Do not run a recursive scan on every refresh: use manifest counters/writer status, active-file metadata, and bounded background measurements every 5–10 seconds. Page large directories and show “calculating”; a missing file is an explicit state, not a UI crash.

Minimum artifact DTO: `artifact_id`, `owner_instance_id`, `kind`, `actual_path`, `configured_path`, `bytes`, `collection_bytes`, `volume_id`, `free_bytes`, `updated_at`, `state`, `error`, `can_reveal`. Do not use this DTO to control recording.

Opening Explorer:

- The button sends the local native bridge an **artifact ID**, not a shell command or arbitrary user-provided path.
- The bridge resolves the ID to a path known to the current profile and checks availability, the permitted scope, and type. An external directory selected by the operator and registered by a writer is allowed. Account for path changes/symlinks before performing the action.
- Open a directory or select a specific file. Use a Win32 shell API/process arguments without `cmd /c` or command-string concatenation. A suitable official API is [SHOpenFolderAndSelectItems](https://learn.microsoft.com/en-us/windows/win32/api/shlobj_core/nf-shlobj_core-shopenfolderandselectitems). Do not introduce another unsafe boundary in core/engine.
- Do not automatically create/delete anything when the path does not exist. A future remote client must not try to open a server-side `C:\...` as a local path; this action is native-only, otherwise offer Copy path or mark it unavailable.
- Opening the active backup directory does not create a ready-to-transfer consistent copy: `.kbk` and `.tail` must be preserved together consistently. Exporting a consistent copy is a separate command/task.

## 8. Implementation order and completion criteria

Each stage requires a bounded diff → relevant tests → updated RU/EN pair → a record of results and limitations. Do not jump to attractive menus and omit persistence.

| Stage | Files/boundary | Verifiable outcome |
|---|---|---|
| U0. Establish defects and truthful status | `app.js`, health display; synthetic fixture | Disk error visible everywhere; original settings untouched. Each reported defect has a reproducible scenario |
| U1. One-section form | `app-settings.js`, adapters for current APIs | Save affects only the selected section; Cancel, dirty navigation, conflicts, and failed application tested; refresh does not lose drafts |
| U2. Persistent workspace/flags | `presentation_settings.rs`, `app.js`, separate annotations endpoint | Layout, widths, interval, scales, tiles, and flags survive browser and host restarts with a changed port; v1 migrates without loss |
| U3. Unified UI registry | JS modules, `index.html`, `app-settings.js` | One ⋮; every installed module has a screen/settings section; absent/failed modules do not break their neighbors |
| U4. Files and paths | Storage-status DTO, writer status, native shell bridge | All size categories are understandable; open-folder/select-file actions work; no continuous full-disk traversal |
| U5. Profile and startup policy | `desktop.rs`, `launch`, IM2480 resolver, packaging | Settings outside the package; migration/restart/two-profile behavior tested; explicit stop and automatic startup remain distinct |
| U6. Extract mandatory UI host | New `kern-ui-host`, plugins/protocol/launcher/packaging | Disabling charts leaves the shell, IM2480, parameters, backup, and statuses available; legacy manifest accepted; core writes raw data without UI |
| U7. Integration and delivery | Validators, docs, manifest | All scenarios below; source/binary/profile verification; no claim that A01 is fixed without separate storage acceptance |

Do not start U6 before U1/U2 pass acceptance. Primary-history rotation A01 proceeds as a separate end-to-end stage; do not hide a storage rewrite in U0. Removing duplicate LATEST storage, reformatting all JS, and moving manual values to new event types are also separate tasks.

Mandatory U7 scenarios:

1. Change every supported setting, receive acknowledgment, close and reopen the window, and restart the host/core on a synthetic profile: values and layout match. Test a different launch working directory and two distinct profiles.
2. Two windows edit the same revision: the first saves, the second receives a conflict, and the other window's changes are retained. An old GET must not replace a newer saved revision or overwrite a draft.
3. Read-only file/directory, a full test volume/injected failure, corrupted JSON, unknown schema, and lost HTTP response: no false “Saved,” the original is preserved, and the UI explains what to do.
4. Leave a dirty form through ⋮, a tab, the close button, Escape, and a programmatic link. All paths follow the same save/discard/stay rules; saving one section never silently resets another.
5. Widths, gradients, and flags survive a changed port. Invalid `kern-flags` JSON does not prevent the whole application from starting. Old storage is not silently cleared.
6. Remove a parameter from the map and restore it: the workspace does not destroy its binding; a calibration change does not replace the user's curves with the first six parameters.
7. Stop charts, processor, and backup separately: the shell remains available; raw acquisition continues where storage permits; status and backlog remain truthful. An explicitly stopped plugin does not respawn unexpectedly.
8. Explorer: an existing file, a directory, a path containing spaces/Cyrillic, a missing file, an external volume, an unavailable volume, and an unknown artifact ID; no arbitrary command execution.
9. Configure another backup directory: configured and actual paths remain visible until application; total size is not double-counted; quota status is red regardless of IPC availability.
10. At 1280×720, tables/buttons remain accessible, there is one general-settings entry point, and no unnecessary popups/flicker. A hidden tab stops heavy polling/rendering. The synthetic stream does not lose acknowledged events during configuration. Multiple gaps in one display bucket must not turn into a continuous line; display aggregation must not change the archive.

Baseline commands: `cargo test --workspace --locked`, `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `python -m unittest discover -s tests -v`, `python tools/docs_sync.py check`, `python tools/project_context.py check`. Extend relevant validators (`validate_backup_settings`, `validate_parameter_settings`, `validate_desktop`, and a new workspace/registry scenario); read their arguments before running them. Do not automatically run COM/live-profile checks. UI/process acceptance must test the binaries actually built, not an old dist copy.

Before updating the working bundle, preserve the profile/configuration consistently, validate the new bundle separately, provide a rollback path, and do not replace executables while they are running. Packaging must not overwrite settings. Each stage's result states what changed, why, which revision was tested, which tests passed, and what remains untested. Commit/publication must follow the current assignment, without force-push.

## Ready-to-use assignment for the next implementer

> Work from the KERN repository root. Read AGENTS.md, start core, docs/AUDIT_2026-10-26.md, and docs/UI_STATE_REPAIR_PLAN.md. Start with the first unfinished stage U0–U7 and preserve user changes. Do not rewrite the application or change the archive, algorithms, or recording frequency. Use a synthetic profile. First reproduce the specific problem, then make the smallest repair and run relevant checks, including persistence after restart. Record the result and limitations in documentation/context. Do not claim the whole plan is complete after one stage. If the working profile is still stopped at its quota, report that; the UI must not mask the stoppage. Primary-database rotation A01 is a separate task, and data must not be deleted.

The handoff aims for working, tested boundaries and predictable persistence, not simply relocated buttons.
