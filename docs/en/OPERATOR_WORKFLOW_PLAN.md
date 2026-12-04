# KERN: a simple path from connection to charts

Status: **owner requirements and implementation plan, 2026-10-27; the interface has not been changed yet**. Based on feedback after U7. The persistence and state guarantees validated in U0–U7 remain the foundation; their acceptance did not establish operator usability. The new requirements supersede ordinary chart disabling and automatic workspace tabs for every internal component. Historical U6/U7 evidence remains unchanged.

On 2026-10-28, the [implementation program with 14 tickets, files and acceptance criteria](OPERATOR_IMPLEMENTATION_PLAN.md) was prepared. Start with O1.1; no ticket is implemented yet. Automatic baud cycling is deferred in the first wizard: use saved baud/9600 and manual selection under Advanced.

## 1. What should be clear without instructions

An operator needs to understand three things: **where measurements come from, what they mean, and whether they are being saved**. They should not start the source, interpreter, and chart module separately or understand PIDs, renderers, and startup policies.

The normal path is **connect modules → choose parameters → check readings → work**. Subsequent launches use confirmed settings. A failure shows its cause and one relevant action, with details on demand. The wizard is a sequence of existing settings, not another settings store.

There is no need to rewrite the core or abandon plugins. A plugin remains an independent internal mechanism; a workspace tab exists only for a distinct operator task. Writers and the shell do not need their own workspace tabs.

## 2. Findings verified now

Source revision `f88fe50`. The [diagnostic snapshot](../validation/operator-readonly-20261027.json) was obtained read-only on 2026-10-27 at 23:34 UTC+04.

| Check | Result and meaning |
|---|---|
| New U7 profile | 0 batches, 0 active sources, no primary disk error |
| Saved IM2480 connection | Empty `port`; default template available, configuration not prepared yet |
| IM2480 startup policy | Enabled; process stopped by the three-launches-in-60-seconds limiter |
| U7 interpreter | Connected, but there are no inputs |
| Previous installation | Separate running core instance; acquisition previously stopped at the 4 GiB database quota |

Therefore U7 has no saved COM1 connection. This does not establish that COM1 is faulty or busy: no serial port was opened during this investigation. The reason the user's selection did not become saved configuration was not reproduced. The old stopped database must not be confused with the new installation's state.

Sources of complexity found in code:

- `crates/ui-host/web/ui-registry.js`: `renderUINavigation` exposes almost every component; `renderUIModuleState` displays technical `detail`; `uiProcessButton` adds the chart-disable button.
- `crates/core/src/desktop.rs`: `Built-in renderer; no native process` is an internal explanation incorrectly exposed in the workspace. Hiding a button with CSS does not remove the server's disabling capability.
- `crates/ui-host/web/app-settings.js`: `settingsLink` closes settings and navigates elsewhere. Parameter and IM2480 line configuration actually live outside settings.
- `crates/ui-host/web/im2480.js`: selecting a port, applying, starting, and scanning are separate operations. Available ports come from running IM2480 state; discovery requires an already running process.
- `crates/im2480/src/lib.rs` requires a nonempty COM port and at least one module. First discovery of unknown addresses needs an explicit discovery mode, not a fabricated module.
- `crates/ui-host/web/app-health.js` distinguishes the core from recording, but does not yet explain the complete path from port to individual parameter.

## 3. Workspace tabs and general settings

The first layout has Charts, Parameters and Equipment workspaces. The operator will evaluate the layout in the prototype. Service screens are available in the More menu.

Charts shows readings, curves, history and recording status. On Parameters the operator selects a sensor and edits its calibration points, can check the charts and return to the draft. Equipment handles physical modules, the port and channels. Folders, appearance and startup belong in general settings.

The sole general entry is **⋮ at the top right**. It opens settings for the current task, chart settings when viewing charts. A short list on the left selects content on the right:

| Section | Contents |
|---|---|
| Connection | Wizard, connected sources, port, discovered modules, connection check. Baud/timeout/addresses under Advanced |
| Parameters | Link to the workspace with the parameter table, presets and calibration |
| Charts | Tracks, displayed parameters, scales, tiles and appearance |
| Data and recording | Folders, sizes, free space, primary history/backup/export, Open folder. Extra formats and compression within each writer |
| Extensions | Installed packages and available capabilities. Required working dependencies start automatically |
| Diagnostics | Data-path check, recent events, details and service actions |

Each plugin retains its registered settings section, organized by task: IM2480 under Connection, the interpreter under Parameters, writers under Data and recording. Multiple sources/writers become subsections, not duplicate configuration. The shell owns navigation and plugins supply forms. Arbitrary third-party JS remains unsupported; retain U3/U6's trusted-UI boundary.

Retain dense rows and tables. Do not replace them with large cards or shrink legible fonts for density. Hide process internals during normal operation. A failure gets one conspicuous line; color always has accompanying text.

**Charts cannot be disabled through ordinary actions**, including startup policy or the desktop component-control API. History browsing does not stop acquisition or recording; Now returns to live data. Minimized windows must not redraw continuously. Returning shows current state. Renderer failure preserves history and displays an error, with bounded UI recovery; endless restart loops are forbidden. Headless core operation remains supported.

## 4. Quick wizard inside settings

### Step 1 — connection

The operator chooses **IM2480 → COM port → Connect**. Ports with readable device names are listed even while the source is stopped; enumeration opens no COM handle. Highlight the last successfully saved port; do not probe other ports without the operator selecting them.

KERN checks the selected line and discovers modules. Show progress, found addresses and per-module outcomes; discovery is cancellable. Try known addresses and saved baud first; a new source uses documented plugin defaults. Offer expanded address or supported-baud search after failure. Bound its duration/attempts, make it cancellable and restrict it to the selected port. Do not write device settings or scan every COM port.

A port always has one owner. IM2480 performs discovery in an explicit mode without requiring an existing module map; discovery creates no fabricated raw channels and never renumbers stored slots. Checks on an active line go through its existing owner. UI-host must not open a competing serial client.

After modules are selected, the command saves validated configuration, starts acquisition and verifies actual replies and the first durably saved inputs. Enable reconnection at next launch only for accepted configuration. Offline preparation remains a separate option labelled Prepared, connection not verified; it is not a green success. Empty configuration must not launch a process or consume the supervisor's three attempts.

### Step 2 — parameters and bindings

Before applying a preset, show **names, units, sensor/manual/calculated entries and missing dependencies**. Entries can be added/removed and saved as a custom preset. Offer existing valid bindings again; never infer Hook load for an unknown sensor from its channel number.

For a sensor, the operator assigns a module/channel, sees the live signal and selects a verified calibration or enters points. Display volts only when the analog-input conversion is known; frequencies and counters retain their units. A test calibration does not validate physical measurements. Calculated parameters show their dependencies and required manual inputs; they need no invented COM channel.

Parameter setup can be deferred: raw acquisition continues, and the wizard says Signals are being saved; parameters are not configured yet.

### Step 3 — verification and work

Show selected measurements and a short summary: responding modules, ready parameters, unresolved parameters and reasons, primary-history and backup locations. Preserve existing folders; offer standard defaults for a new profile. Do not require selecting internal databases, revisions or compression algorithms.

Open charts remains available with partial readiness and visible outstanding issues. Ready requires confirmed stages: fresh real replies, durable raw, required parameters computed with the accepted map, charts receiving those results, and known states for enabled writers. Verify committed data, not merely a process or folder existing. Without inputs, say Waiting for data, not Recording verified.

Do not force the wizard on subsequent starts. After failure, resume at the first incomplete step with saved values rather than restarting from scratch.

## 5. Understandable self-diagnostics

Internal verification path:

```text
Configuration → COM → module replies → durable raw
                                           ↓
                                  map → results → charts
                                           ↓
                                      backup / export
```

Backup also receives raw and map changes independently of results. This is a diagnostic diagram, not a storage-format change.

| Confirmed condition | Message and primary action |
|---|---|
| Port not saved | Connection is not configured → Set up connection |
| Port absent from OS | COM1 was not found → Select port |
| OS refuses opening | Cannot open COM1: access denied; possible causes include contention or permissions → Check connection. Do not claim another application owns it without evidence |
| Open port, no replies | Modules are not responding → Find modules; then power, cabling, addresses/baud or emulator virtual pair |
| Partial module replies | 2 of 3 respond; module 29 unavailable → Check that module |
| Raw saved, channel unassigned | Hook load: select sensor input → Relevant parameter row |
| Channel assigned, calibration missing | Hook load requires calibration → Map editor |
| Processing delay | Measurements are being saved; calculations are catching up, with lag age and bounded automatic recovery |
| Primary storage fault | Recording stopped: … → Disk/folder status. Do not send the operator to change COM |
| Backup/export lag | Primary data is saved; backup is behind → Specific writer status |
| Data ready, display failure | Cannot refresh charts; recording continues only when recording is independently confirmed → UI recovery |

Use evidence rather than a changing number: constant load with fresh samples is healthy. Old `status.json`, another PID/session/profile or a previously green indicator do not prove current connectivity. Each stage has its last confirmation time, age and reason for unknown state. Historical viewing is explicitly distinct from current acquisition.

Introduce stable reason codes across plugin/core/UI-host boundaries; generate Russian user messages from those codes. Raw OS text and logs belong in details. Build the overview from authoritative statuses without another persisted configuration copy. Routine checks reuse incoming statuses at a bounded frequency; no disk, COM or history scans on every frame.

Automatic recovery does not change calibrations, addresses, sensor assignments or folders, erase data or remove limits. Restarts are bounded; repeated failures produce a cause and targeted action. Before changing an active port, show that this source's connection will be interrupted. Other sources and committed data are preserved.

## 6. Persistence without new inconsistencies

- Preserve existing owners: profile services own IM2480 configuration, the core owns maps, existing versioned stores own presentation/workspace, and writer services own their settings. A common UI does not imply one giant file.
- Each draft has one form and one save path. Wizard and regular pages use the same commands with expected revisions. Back retains drafts; another window's conflict requires reloading/reconciling, never silent overwrite.
- Save line → start → verify replies → accept startup policy has an operation ID and observable stages. Retrying a lost reply creates no second process or duplicate map activation. Multi-store partial success is explicit; do not claim atomicity without a shared transaction.
- Cancelling discovery releases only its owned probe. Cancelling later pages does not delete saved raw or disable an established working line. Accepted changes are distinct from the remaining draft.
- An old desktop `charts:false` requires explicit versioned policy migration to always-available charts; preserve all other settings and source startup choices. Renderer disposal for tests/emergency recovery remains internal, not a user switch.

## 7. Implement small complete stages

| Stage | Outcome | Required acceptance |
|---|---|---|
| O1 — explain absent data | Data-path overview and reason codes; unprepared IM2480 never starts; actionable failures | Empty new profile, absent/busy port, no replies, partial replies, disk fault, stale status. No real COM access without a separate task |
| O2 — unified navigation | One settings window with actual forms; remove service tabs/buttons; charts always available in desktop | No user chart disabling in UI/startup/API; retain headless; migrate old false; preserve U1 drafts/conflicts |
| O3 — one-action connection | Enumerate while stopped, single-owner discovery, save/acquire/verify/reconnect | Synthetic serial bench: unknown addresses, cancellation, lost command reply, retries, restart between steps, timeouts, stable slots, other source unaffected |
| O4 — complete wizard | Preset contents, live bindings, calibrations, dependencies, preview and recording | Raw survives without a map; no false physical values; visible calculation dependencies; folders/settings retained; subsequent startup resumes without wizard |
| O5 — operator acceptance and delivery | Separate new bundle and a person testing without verbal hints | Port-to-charts via wizard; person identifies a failure and next action; preserve U0–U7 scenarios; weak-hardware measurement separately |

Start with O1: a polished wizard without a trustworthy failure reason would strand the operator again. O2 moves existing forms rather than rewriting computation and calibration. O3/O4 connect them into a workflow. Distinguish implemented and proposed behavior in every delivery.

Initial files: `crates/ui-host/web/{ui-registry,app-settings,app-health,im2480}.js`, `index.html`, `crates/ui-host/src/im2480_web.rs`, `crates/core/src/desktop.rs`, `crates/im2480/src/{lib,main,management,profile_config,native_port}.rs`, `crates/charts/web/chart-renderer.js`, and corresponding validators in `tools/`. Establish status/policy contracts before changing UI.

This round changed documentation only and recorded read-only evidence. Runtime code, running processes, COM, profile settings, archives and the U7 bundle were not changed. Safe activation of an old-profile copy, drain/retention, 72-hour and resource validation remain separate required tasks; UI simplification does not complete them.
