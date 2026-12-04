# Plugins and the required shell

## Minimum package and customer profile

The minimum package includes a driver for a supported instrument, raw recording, basic calibration with persisted results, and charts. A customer profile selects installed extensions, equipment settings and the parameters visible to the operator. The extensibility goal is to add another instrument or export format through a common interface without changing the core source. Acceptance for a second instrument requires both sources to be identifiable and one to keep recording when the other stops. The current launcher still has IM2480-specific rules, and forms are built into the UI host.

## Implementation status

U7: distinguish `plugin.json` schema1/2 (one plugin contract) from root schema2 `manifest.json` (delivery inventory/hashes). The latter neither loads plugins nor grants permissions; a separate tool verifies it. [Delivery/limits](DELIVERY.md). Arbitrary user files/profiles are not shipped resources.

U6 extracts mandatory `kern-ui-host` from charts. Shared screens/APIs/forms live in `crates/ui-host`; charts is an optional builtin API1 renderer without PID/exe, owning renderer/CSS/appearance form. Native schema1 manifests stay compatible; schema2 introduces `component` and loads no external JS. Profile preferences survive charts disable/removal. Host supervision and native-shell emergency access are independent of acquisition/writers. [Contract and explanation](UI_HOST.md). Working dist is unchanged; U7 remains.
U5 separates desired startup from current PID/stop/safe mode. Startup uses the U1 form adapter and single ⋮ entry, linked from every plugin settings section. IM2480 configuration moves into the profile with markers/conflict checks and can be saved while stopped without COM. [Contract and explanation](PROFILE_STARTUP.md).

U4: the built-in `files` system module supplies Data and files plus contextual settings. It is a read-only inventory of owner descriptions, not a writer. Backup/CSV reuse the same artifact rows. Native bridge permissions, accounting/cache, CSV disk-ack telemetry and limits: [DATA_FILES](DATA_FILES.md).

The sole general-settings entry is ⋮ in the upper-right header. Context comes from the unified built-in `ui-registry.js`: each module has an ID, titles, workspace, settings section, availability, form adapter and lifecycle hooks. Tabs, settings lists, navigation and management share this registry; there are no additional gears. charts supplies Charts, processor parameter setup, im2480 Modules, backup recovery backup, csv CSV recording, kern.shell the shell, and general plugin management/application settings. Modules without options explicitly say no configurable settings are available. Editing and calibration remain domain actions.

U3 adds independent backup, CSV and shell workspaces. Package presence differs from process state: absent packages are hidden; stopped/failed processes retain diagnostics; temporary catalog failure preserves the last known configuration. At initial catalog failure, built-in interfaces report unknown without unconfirmed start commands. Package removal preserves an open draft while disabling writes until the package returns. Background catalog polling is limited to once per five seconds; explicit refresh shares the same single in-flight request. Process start/stop require explicit buttons and the server allowlist; startup policy remains unimplemented. mount initializes local UI once, activate/deactivate start/stop selected-screen polling, scopes release timers/listeners/observers, and dispose releases the renderer without clearing profile data; reconnecting after dispose requires a UI reload. Shared health/snapshot and presentation-persistence services belong to the host and remain active across tab changes.

Charts provides three 0–100 sliders: left/right brightness and overall intensity. Defaults are 0/35/100; preview redraws coalesce over 32 ms without a network request for every pixel. Save writes only the selected section; Cancel discards its draft; X/Escape/dirty navigation offer Save/Discard/Stay. `profile/presentation-settings.json` v2 ≤64 KiB stores the three existing `charts` gradients and workspace with independent revisions under one lock; v1 upgrades after a successful save. Flags use a separate `chart-annotations.json` v1 ≤32 KiB with stable profile_id and verified raw anchors. Gradients save explicitly; the workspace autosaves after a 450 ms debounce. The core retains authoritative maps/measurements; these documents do not replace its measurement journal. Contract/restart acceptance: [U2](UI_STATE_REPAIR_PLAN.md#4-persistent-chart-workspace).

The UI registry is trusted and embedded in mandatory kern-ui-host. It never executes manifest-provided code/URLs: unknown native IDs receive text-only diagnostics. UI exceptions are contained per module; infinite loops on the shared JS thread are not isolated. A general SDK and external JS remain future work; U6 extracts the mandatory host. [U3 acceptance](../validation/ui-registry-20261027.json) uses a synthetic pipeline and simulated catalog/commands without opening COM.

The first [parameter catalog, presets and calculations](PARAMETERS.md) slice is implemented: processor definitions, preview/comparison and custom presets, manual values and predefined graph-v1 operations. The core owns working versions and the Rust interpreter executes them; UI is embedded in the current host, with a general SDK still future work. Further design: [plan](PARAMETER_PRESETS_PLAN.md).

The im2480 package now contributes a Modules tab to the shared host: this is a specific built-in extension gated by the core package registry, not a general web plugin loader. COM stays in a separate Rust process, which alone consumes a bounded local command mailbox. Parameter bindings are versioned core maps; line configuration currently has separate local history. Full contract: [IM2480](IM2480.md).

The first native Windows desktop slice is implemented: a separate `kern-shell` process, menus, core status, freshness setting, and listing/starting/stopping optional processes. Acquisition, tables and the mandatory journal remain in the core. A separate end-to-end prototype adds a Rust interpreter, uPlot host, CSV and backup; launch and limits: [PROTOTYPE](PROTOTYPE.md). The first COM source [im2480](IM2480.md) is a separate package; physical hardware is not accepted yet.

Approved: redb is an internal core dependency; uPlot is a library in a separate charts package with a Rust host. uPlot belongs to builtin `charts`; its resources are embedded in the mandatory Rust host with a restricted local HTTP bridge. Its window uses installed Edge/Chrome application mode; the final WebView and general web SDK remain undecided. Interpreter, working writers and independent backup are separate processes; the database is accessible only through the core. Three-dataset/history/recovery plan: [STORAGE_CHARTS_PLAN](STORAGE_CHARTS_PLAN.md).

The target boundary for Parameter settings is a separate parameter/map editing plugin. It is currently a separate parameter-settings.js web module inside the required UI host, not a separately installable package. The table, dependency graph, panning and zoom belong to this module; map validation/versioning and persistence remain with the core. Pan/zoom is local view state, not a calibration change.

Future network workstations reuse web screens: a browser or KERN client without sources/local authoritative calculation. A separate web gateway exposes a restricted API; it neither replaces the required system shell nor bypasses the core. Viewing and office service have different permissions; plugin installation is a separate permission. The current loader/IPC do not support these modes yet. Stages and boundaries: [NETWORK_PLAN](NETWORK_PLAN.md).

## Package installation

A plugin is a **directory**, not a DLL loaded into the core. For example:

```text
plugins/
  synthetic/
    plugin.json
    kern-demo.exe
    ... package resources
```

`plugins/synthetic/plugin.json` in the source tree is an example. Local packaging adds the executable; Git contains no binary. Copy a complete directory into `plugins` beside `kern-core.exe`, refresh the list, select it and start it. `run --plugins PATH` selects another directory. Stop a package before removing/updating it; running catalog entries remain until stopped and rescanned. Copying alone never starts code. Archive installation, downloading, package dependencies and persistent autostart are not implemented.

The manifest contains `schema`, stable `id`, readable `name`, `version`, compatible `protocol`, relative `executable`, and an `args` array. The core supplies `--profile`; packages cannot override it. One ID identifies one installed instance; multiple sources require distinct IDs and resources/ports. Packages are currently started and stopped manually; desired state is not persisted across core starts.

Limits: 32 directory entries, 16 KiB manifest, up to 16 arguments of 1024 bytes, relative `.exe` path confined to the package. Unknown fields, incompatible versions, escaping paths and duplicate IDs are rejected. Catalog errors do not stop raw journaling. These are format checks, **not a sandbox**: a native plugin is trusted local code with the user's permissions; the shared IPC token is not yet divided into capabilities. Do not install unreviewed code. Signatures and permission isolation are later work.

## Interface lifecycle

`kern-core run --profile PATH` starts the required adjacent `kern-shell.exe`. It appears as `kern.shell` and cannot be disabled using the optional-plugin stop button. Closing hides the window to the system tray; shell/heartbeat keep running. Click the icon to reveal it. kern-core shell --profile PATH starts an absent shell; an existing hidden window is revealed from the tray. Tooltip, file sizes and recording colors: [TRAY](TRAY.md). `serve` remains a separate headless mode for tests and future service operation. A missing required file causes a desktop startup error, without a silent substitute.

The shell polls once per second through an IPC worker; the window never waits for disk/network operations. Only changed text/lists are redrawn; there is no continuous graphics loop. It uses system Win32/GDI controls through official `windows-sys` bindings; no web runtime is included. The `unsafe` code is confined to OS boundaries: Win32 UI in `crates/shell/src/native.rs` and COM in `crates/im2480/src/native_port.rs`. Core, protocol, loader, demo and the IM2480 decoding library forbid unsafe. Full memory review, Windows10 and weak-hardware acceptance remain outstanding. DPI uses the system scale at startup, without custom dynamic rescaling between monitors.

The main UI handler generates heartbeats; expired heartbeat jobs are discarded. If the window crashes or a heartbeat is missing for over 10 seconds, supervision terminates only its owned shell process and retries after one second. At most three launches per 60 seconds, then latched safe mode until explicit opening/new startup. Hiding to the tray does not terminate or respawn the process. This is initial shell supervision, not a general correctness monitor for processing plugins.

The prototype adds bounded restart only for managed `processor`, `csv`, `backup`, including interpreter lease/progress supervision; explicit stop suppresses restart. This does not promise supervision of arbitrary packages. [Contract and limits](PROTOTYPE.md).

Optional processes receive `stop\n` on stdin and two seconds to exit; after that only the retained child process is terminated. The synthetic source implements this contract and closes its session. Forced termination of another plugin can leave a stale/occupied session: explicit close or core restart is required. Arbitrary descendant trees and job-object isolation are not supported yet. Stopping the core terminates processes it launched; this does not guarantee receipt of the last external hardware sample. Per-plugin details/errors are available in the IPC catalog; a full log viewer is not implemented.

Management IPC: `plugins` returns a list and diagnostics; `plugin_control {id, action:start|stop|rescan}` returns accepted/error; `shell_pulse` and `shell_closed` carry the particular launch session. The management queue holds 16 requests; a separate thread checks processes every 250 ms without blocking the state dispatcher. Catalog/process state is currently transient, separate from historical processing maps. Freshness settings use the existing revisioned journal event.

## Separate future direction: operator web environment

The goal is for a GTI operator without programming knowledge to assemble widgets and screens, with AI assistance when useful. Start with declarative descriptions: parameter, label, unit, range, and a formula from a restricted set; then an editor/templates and web components. This is planned work; the prototype already has local screens, while the operator builder and general web packages are not implemented yet.

Critical components—device acquisition, the main interpreter, mandatory journal and working-file writers—remain Rust processes. Web shell/widgets receive data through a versioned, bounded API; no internal-memory references or bypassing the core. Screen failure cannot stop acquisition. Settings undergo the same revision checks and core acknowledgement. JavaScript needs a contract that preserves u64 precision.

Sequence: redb/maps/replay → stabilize API/permissions/subscriptions → build a separate uPlot chart prototype → compare RAM/CPU/GPU/scrolling/failure behavior against native on the weak Windows laptop and later Mac2012/macOS → choose a host and web package format → develop W1 separately. The chart library is selected; WebView/Chromium/framework choices remain open. Token or resource savings are not guaranteed; a reusable SDK and templates should reduce repeated context.

## Slice validation

Run `cargo test --workspace --locked`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo build --workspace --release --locked`; then `python tools/validate_core.py` and, on Windows, `python tools/validate_desktop.py`. The latter exercises real native controls, durable setting changes, package startup/cooperative stop, crash and UI-thread suspension, restart limits, normal closure and independent journal reading. Only fresh synthetic `target/qa` profiles; no devices. [Desktop report](../validation/desktop-0.1.0.json). Endurance/hardware acceptance, power-loss and general plugin supervision remain incomplete.

The built-in backup plugin form now configures folder and compression profile with revision checks. These are separate profile preferences, not calibrations. Contract: [BACKUP](BACKUP.md).

Backup hourly-v2 is now the fresh-profile default. Its UI contribution is built into the mandatory UI host: backup-settings checks revision and layout enum (hourly_v2 / legacy). Layout changes cooperatively end the writer; supervision relaunches it with new settings under existing restart limits. Folders/compression/recovery: [BACKUP](BACKUP.md).
