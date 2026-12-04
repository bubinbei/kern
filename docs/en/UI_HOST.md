# Mandatory UI host and optional charts — U6

`kern-core run` retains mandatory native tray `kern-shell` and separately supervises `kern-ui-host`. Shared APIs/forms/navigation, IM2480, parameters, backup, CSV and file inventory belong to ui-host. Charts is an optional built-in renderer, not a dummy process. `kern-core serve` remains headless and records raw without either interface.

Manifest schema1 retains native executable/args fields. Legacy ID `charts` is validated and interpreted as built-in renderer API1; its old host is not spawned by supervision. Schema2 introduces `component`: `{"kind":"native"}` or `{"kind":"builtin_ui","module":"charts","api":1}`. Built-in UI components have no executable/args; the accepted API1 modules are charts and log-charts. Unknown versions/IDs/URLs/HTML/JS are never loaded. Native schema2 preserves schema1 path/argument checks. This contract precedes packaging changes.

Initially the trusted renderer is embedded/validated with ui-host; its sources remain in charts. The declarative package enables/disables it. This is neither arbitrary hot-loaded JS nor a separate JS sandbox. One browser serves all workspaces; disabling releases canvases/timers/chart cache and stops plot requests while retaining profile layout/annotations/colors.

Supervisor owns renderer state, applied through catalog polling. Mandatory components cannot be disabled through policy/Stop. Host reports a separate session and main-loop progress; lost progress restarts only the host within a bounded budget, never acquisition/writers. Core IPC token and supervisor session are never exposed to browsers. The new endpoint is `ui-endpoint.json`; `charts-endpoint.json` remains an alias for older local tools, not proof that charts is enabled.

The core is the recorder, `kern-ui-host` is the operator's desk, and charts is one tool on that desk. Removing charts leaves parameters, modules, files, backup, settings and recording status available. Closing the browser leaves both processes running. Reopening KERN uses the existing core and does not re-enable temporarily disabled charts. Native `kern-shell` remains an independent emergency entrance: required components reject Stop, while Start can explicitly retry a failed host after its automatic budget is exhausted. Headless `serve` launches neither interface.

U6 contract, 2026-10-27. Working dist is not deployed by this stage. Validation and limits are recorded below.

## Source and delivery boundary

`crates/ui-host` owns the local HTTP bridge, common page/navigation, UI registry, settings dialog/form adapters, parameter/IM2480 editors, file inventory and profile-settings APIs. `crates/charts/web` owns the uPlot renderer, chart CSS, gradient form and chart-preference service. The required host embeds these known resources at build time. The `plugins/charts/plugin.json` package enables a component rather than launching an exe. New bundles place `kern-ui-host.exe` beside the core and ship charts as a manifest-only folder.

`kern-charts` remains a small compatibility CLI shim for existing local validators, explicitly invoking the host library in `standalone_charts` mode. Supervision never launches it; new bundles do not ship it. Repackaging retains an old exe as an archival file, excludes it from shipped-resource manifests and never activates it automatically.

Legacy charts schema1 first passes the original path/argument/executable-existence checks, then becomes a builtin renderer. `Plugins.kind` is `native`, `builtin_ui` or `system`; charts has no PID. Native schema1/schema2 retain independent process semantics. Unknown components/APIs/modules, extra fields and external URLs are rejected; changed manifests require rescan before Start. Reserved `kern.shell` and `kern.ui-host` IDs cannot be installed from plugin folders. Wire version stays 1 through additive fields/supervision command; measurement events are unchanged.

## Enable, fault and recovery

The shared registry applies catalog state to tabs and settings. Disabling charts frees uPlot/canvases, caches, timers and deferred scrolling; an old plot response cannot recreate a disabled renderer. Managed plot API refuses requests while charts is disabled or its state is unknown. Saved workspace, flags and appearance remain on disk. Lightweight JS declarations, one ResizeObserver and the profile-preference service remain loaded until page close: this does **not** unload all chart code from memory.

Removing a package hides its tab while other screens continue. An open changed draft survives; saving stays unavailable until the package returns. Reappearance needs explicit enable. Renderer exceptions release its resources and offer a screen retry. Infinite loops on the common browser JS thread remain unisolated: no separate iframe/worker sandbox exists yet. The browser process/JS thread is not part of the Rust-host heartbeat.

Host supervision is outside the core disk actor. Each owned process receives a private random session. Every 2 s the host reports its accept-loop progress counter; identical counters do not refresh the lease, and old sessions are rejected. After 10 s without progress or process exit, the core terminates only its owned host and retries after 1 s. Three launches within 60 s latch failed state until explicit Start; the native shell can clear that retry budget. Required host Stop is refused. Once the new process confirms progress, its predecessor's failure no longer appears as current status.

A new host has a new PID, local port and browser-API key. Existing windows do not automatically reconnect to the new key: reopen KERN through the launcher. The launcher validates kind/PID in `ui-endpoint.json`, even with charts disabled. Reopening changes neither autostart, calibration nor writer processes. A missing host exe fails within the retry budget, leaving raw/core/native available. A full application shutdown still requires explicit core stop.

## Validation and limits

`python tools/validate_ui_host.py` creates only `target/qa` bundles/profiles and uses real core/supervisor/host/processor/CSV/backup with a six-channel synthetic source. Real IM2480 stays disabled; no COM is opened. The browser compares served assets with source and checks charts disable/enable/removal, stopped plot requests, forms/drafts, flags, bounded timers and renderer exceptions. The validator then kills and suspends only its owned host PID and checks restart, retry budget/explicit recovery, retained state, schema1 compatibility, headless mode and a missing exe. Evidence: [U6 acceptance](../validation/ui-host-20261027.json).

This extraction does not change archive/cadence, raw, redb, CSV or calibration events. Not accepted: working dist delivery/migration (U7), automatic reconnection of an old browser window, external JS plugins, real COM, power loss, weak hardware/GPU/macOS or endurance. Short QA does not establish resource use on the owner's hardware.

## Live updates during development

From the repository root run `python tools/kern_dev.py run --bundle "<bundle directory>"`. The first launch requires a built bundle with the current ui-host and a stopped `data/isolated` profile. Keep the watcher window open. Running `Stop-Kern-Isolated.cmd` also ends monitoring. To reopen a closed window while the core is running, use `Start-Kern-Isolated.cmd`.

- **Screen.** Existing HTML, CSS and JavaScript routes read from `crates/ui-host/web` and `crates/charts/web`. After a save the window reloads the page and restores the tab. An open dialog or unsaved calibration defers the reload. A normal launch uses the embedded files.
- **Python.** Edit `.py` files in the installed test package at `<bundle>/plugins/<directory>`. The watcher checks syntax, then asks the core to stop and start the changed process. A disabled plugin stays disabled. If editing a temporary copy, transfer verified changes to source before packaging again.
- **Rust.** After a successful `cargo build --release -p <package>`, the watcher finds the matching exe in `target/release`, waits for the old process to exit and installs the new file. For an explicit restart run `python tools/kern_dev.py restart <id> --bundle "<bundle directory>"`. Add `--binary "<path to exe>"` for an alternative build path. Changes to the core itself or to Rust ui-host handlers require rebuilding and restarting the corresponding process.
- **Scope.** Monitoring selects installed process packages at startup. After installing a new package, rescan plugins in KERN and restart monitoring. Replacing a driver can interrupt data from that device. Use an isolated profile and a separate bundle for experiments. Repackage verified sources for distribution.

Run `python tools/validate_dev_reload.py` to exercise a synthetic source, Python and Rust process updates, unchanged core and peer PIDs, raw recording and a real Chrome page reload.

## Second chart screen

The `log-charts` package adds the “Графики · Лента” tab. Enable it alongside `charts`. Each screen keeps its time span and browsing position. Only the visible tab requests history. The log screen reads processed series through `/api/log-plot` in batches of up to eight channels. Both screens share the core journal and calibration.

“Открыть .scr…” opens one or more text views. The reader accepts the `[main]` and `[осн]` variants in UTF-8 or Windows-1251. It handles column order and widths, declared curve rows, captions, units, per-curve linear scales in either direction, BGR colours and pen widths. Dormant rows in service columns are ignored. Time increases downwards. Depth comes from the bound channel and the notes column displays KERN flags. The gas composition column reports missing specialised data. Histograms and logarithmic scales are outside the verified set.

The active view, time span and channel bindings are stored in the profile’s `log-chart-views.json`. File names serve as labels and the originals are read-only. Automatic matching requires a unique parameter name or identifier and matching units. Use “Каналы” to set other bindings. Missing bindings and samples leave a gap. The repository parser fixtures use invented channels. Run `node tools/validate_screen_layout.cjs`.

The log screen displays compact rows with seven linear scale marks, aligned dashed time guides and coloured last-sample markers. The wheel over the plots and the right-hand arrow buttons scroll through time. The thumb covers the preceding 24 hours relative to the latest sample at the time history was entered. The toolbar shows the end of the selected interval. The ruler next to the thumb marks every six hours and shows the date at midnight. A coloured band marks the visible interval. Clicking a tick sets the end of that interval. “Сейчас” returns to live mode. The browser shifts cached points immediately while scrolling. History is prefetched around the visible interval, so short moves within the cache require no new requests.

Click a plot to select its column. “Колонки ⋯” adds a chart column, equalises chart widths and opens the selected column’s controls; the entire curve row opens a shared editor with preview. The editor controls the parameter, scale endpoints, stroke, height of all rows in the selected column from 10 to 76 pixels, and reading precision and colour. Bound curve names come from calibration. Compact rows shrink the scale labels first. The name and reading cover intersecting labels, with slight vertical compression at the minimum height. The name and reading can independently use the line colour. Light-coloured text gets a dark shadow with a transparent background. Drag a column divider or nudge it with the keyboard arrows. Edits are saved per view and can be reset to the imported layout. Double-click near a curve to flag the closest sample. Double-click the flag label to remove it. Flags are shared by both chart screens.

Two handles and exact numeric fields set the left and right scale endpoints. “Развернуть” swaps the endpoints and “Из калибровки” loads the parameter range. The preview updates immediately.
