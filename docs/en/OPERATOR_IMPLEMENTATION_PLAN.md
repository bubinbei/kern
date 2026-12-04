# KERN change program for step-by-step implementation

Date: **2026-10-28**. Baseline: `723dd01`, runtime code is accepted U7. **This is an instruction; none of the items below has been implemented.** Product intent and workflow: [OPERATOR_WORKFLOW_PLAN](OPERATOR_WORKFLOW_PLAN.md). This document specifies order and technical decisions; do not restart design from scratch.

## 0. Instructions for the implementer

The owner may request “implement O1.1” or “continue the change program.” In the latter case, complete **the first unfinished ticket** in the table, not the whole document. If an entire stage such as O1 is requested, complete its tickets sequentially. A completed ticket includes code, necessary validation, documentation and a local commit. A successful build alone is insufficient.

Before editing:

```powershell
git status --short
python tools/project_context.py start core --brief
```

Read `AGENTS.md`, the specified `kern-work` skill, this section, section 1, and only the selected ticket and its dependencies. Start searches at the named functions. Preserve other changes in a dirty tree; do not reset/clean. New paths are ASCII. Do not read the entire archive or import code from other projects.

**Constraints applying to all tickets:**

- Do not change working `dist/Kern-Prototype-0.1.0` or `dist/Kern-Prototype-0.1.0-U7`, their profiles or processes. The October 27 snapshot is historical evidence, not a current diagnosis.
- Tests create their own profile under `target/qa/<stage>-<timestamp>`. Stop only processes owned by the test. No real COM, including COM1, and no automatically chosen virtual pair.
- Preserve raw, redb/`.kbk` formats, the 10-second backup-result interval, calculation maps, address reservations and quality rules. Do not raise quotas, delete data or migrate a working profile.
- Do not add React/a new UI framework, database, event bus, second global store or wizard service. Use existing Rust/JS/HTML/CSS and libraries.
- Do not publish tokens, `#access` URLs, measurement contents or private paths. Do not add third-party application names.
- Ordinary user actions remain simple. Internal code and diagnostic details may carry technical complexity.

## 1. Decisions already made

### 1.1. Ownership and location

| Object | Owner / rule |
|---|---|
| Measurements, quality, active maps | Existing core; never move into the wizard |
| Saved COM/modules | IM2480 `profile_config`; UI holds only drafts |
| Parameter map | Existing revisioned core map; one activated version |
| Charts, flags | Existing presentation/workspace/annotations; never replace with localStorage |
| Backup, files | Existing writer and file-inventory services; retain post-sync recording acknowledgement |
| Navigation | Common shell; plugins provide forms but do not automatically get workspace tabs |
| Diagnostics | Derived evidence overview, not another source-of-truth store |
| Wizard | Controller for transitions and existing forms, not another calibration/port editor |

Charts, Parameters and Equipment are workspace tabs. Parameters contains the table and the calibration points editor. Equipment handles IM2480 connections. General settings can navigate to the corresponding workspace. Service settings cover connection, parameters, charts, recording, extensions and diagnostics. Plugin IDs remain stable.

Charts are mandatory in desktop, with no user Stop or startup=false. Headless `serve` must not start UI. Hidden-window drawing pauses while acquisition/recording continue. Service actions for sources/writers live in diagnostics; Disconnect source is an explicit connection-settings action. Viewing another tab does not control processes.

### 1.2. Diagnostic contract

Add UI-host `GET /api/diagnostics`: a server overview of existing statuses, without journal changes. Implement a pure classifier first, then evidence collection. Keep overview types in new `crates/ui-host/src/diagnostics.rs`; extend `kern-protocol` with compatible optional/default fields when new machine-readable causes must come from the core. Old responses without reasons mean unknown, not invented success.

Minimum overview fields: `schema:1`, profile ID from its existing owner, `core_boot`, observation time, `stages[]`, `issues[]`. If a stable ID has not been created, return null; do not create files from GET or derive another ID from a path. Stage fields: `id`, optional `source_id`/`parameter_id`, `state` (`ok`, `waiting`, `warning`, `error`, `unknown`), `reason_code`, last-evidence time/age, and `action` from a fixed list. Never include an arbitrary command/URL from error text. UI translates codes into Russian; technical `detail` is separately expandable.

Initial reason codes:

| Code | Evidence / action |
|---|---|
| `source_unconfigured` | No ready saved connection → connection settings |
| `source_config_invalid` | Corrupt/unsupported configuration → explain, preserve original file |
| `source_stopped`, `restart_limited` | Explicitly stopped or restart budget exhausted → targeted start/check |
| `port_missing`, `port_open_failed` | OS cannot find/open the port → select/check port |
| `no_module_replies`, `partial_module_replies` | No replies or only some selected modules reply → discover/check specified addresses |
| `raw_waiting`, `raw_durable`, `storage_failed` | No inputs / acknowledged input / primary recording failure |
| `binding_missing`, `calibration_missing`, `dependency_missing` | Specific parameter unready → its settings row |
| `processor_catching_up`, `processor_unavailable` | Calculation lag/unavailability; verify raw preservation independently |
| `writer_lagging`, `writer_failed` | Enabled backup/export problem, not automatically all acquisition |
| `status_stale`, `core_unavailable` | Stale evidence / core unavailable → state unknown |

Classification rules:

1. Do not recognize new causes by regex over English `detail`. Determine an empty port from configuration and a Windows failure from error kind/OS code. Access denied does not establish another application's ownership.
2. Core reachability, module response, durable raw and calculations are separate stages. Global `raw_batches` does not prove an individual source works. Use its session/sequence and channel quality from `SourceView`, comparing against acknowledged inputs.
3. An unchanged value with increasing sequence is fresh. An old PID, boot, session, late reply or status file never proves `ok`. A boot change invalidates earlier observations.
4. Multiple queries do not constitute a transactional snapshot. Check boot/version consistency; on mismatch return unknown and retry later, not contradictory readiness.
5. `disk_error` takes priority for stopped recording; a later network error cannot hide it. When disconnected, label it the last known error.
6. Collection: one in-flight collection per profile, cache at most one second, bounded execution; a timed-out fact becomes unknown. HTTP never waits for module discovery. No disk/history scans or COM opening. Hidden UI pages create no extra timers.

Rendering verification belongs to the browser: backend cannot prove a canvas displayed new points. UI adds its display error to the server overview without changing recording state. Current acquisition and historical viewing have separate labels.

### 1.3. Connection and first-version limits

Support the existing one IM2480 instance per profile. Do not simultaneously implement multiple new sources, networking or a third-party UI plugin installer. Preserve the core's existing independent sources.

Normal IM2480 still requires a nonempty port and 1–16 modules. Discovery uses a **separate** `DiscoveryConfig`: port, baud, timeout, addresses; no fabricated module and no `open_source`/`ingest`. Only the IM2480 process opens the port. Do not remove the library's `#![forbid(unsafe_code)]` to enumerate Windows devices.

The first wizard uses saved baud, otherwise 9600, 8N1. Quick discovery: known addresses then 1–100, excluding zero; full 1–247 is a separate explicit action. One pass without endless retries, no duplicate addresses. Verify identity and supported data order. Progress and cancellation are mandatory. Each search has a 60-second deadline; cancellation takes effect by the end of the current bounded query, at most two seconds plus 0.5-second allowance. On deadline show the checked range and partial result, not Search complete. At most 247 discovered addresses. Preserve the current minimum timeout for the selected baud.

**Defer automatic baud cycling**: provide a clear Advanced selection and retry. This narrows the first wizard's scope rather than leaving a forgotten requirement. Do not add device writes, automatic sensor assignment or automatically trusted calibrations.

## 2. Ticket queue

Every status below is Not started. On completion, record outcome/evidence; a commit SHA may be recorded in the next ticket rather than self-referencing a commit not yet created.

| Ticket | Depends on | Outcome | Status |
|---|---|---|---|
| O1.1 | — | Unprepared source never starts | Not started |
| O1.2 | O1.1 | Evidence-based diagnostic overview | Not started |
| O1.3 | O1.2 | Understandable on-screen cause/action | Not started |
| O2.1 | O1.3 | Mandatory desktop charts | Not started |
| O2.2 | O2.1 | Unified navigation/settings sections | Not started |
| O2.3 | O2.2 | Editors and drafts actually inside settings | Not started |
| O3.1 | O2.3 | Ports listed while driver is stopped | Not started |
| O3.2 | O3.1 | Separate discovery mode | Not started |
| O3.3 | O3.2 | Observable connection operation | Not started |
| O3.4 | O3.3 | Connect page without technical steps | Not started |
| O4.1 | O3.4 | Shared parameter forms in wizard | Not started |
| O4.2 | O4.1 | Recording verification, completion and restart resumption | Not started |
| O5.1 | O4.2 | Complete automated workflow validation | Not started |
| O5.2 | O5.1 | Separate delivery and operator acceptance | Not started |

## 3. Implementation tickets

### O1.1 — prevent useless start attempts

**Read:** `crates/core/src/desktop.rs`: `config_view`, `plugin_args`, automatic restart and `PluginControl::Start`; `crates/im2480/src/profile_config.rs`: `inspect`, `prepare`, `save_stopped`; `crates/im2480/src/lib.rs`: `Config::validate`; `crates/plugins/src/startup.rs`.

**Implement:** one read-only IM2480 readiness check before both launch paths and before `attempts.push_back`. Missing settings and damaged settings have different reasons. An empty template returns `source_unconfigured`, creates no config/marker, spawns no process, consumes no attempt and does not erase saved startup intent. Do not check every 100 ms: retry after successful save/rescan/explicit Start within the existing loop. Explicit Start works after valid saving; retain the real-crash restart limit.

**Do not:** silently substitute COM1, swallow `Config::validate`, or weaken module-count constraints. Manually changing a file does not validate the UI.

**Verify:** empty profile + IM startup=true gives zero child launches throughout the supervision window, no config/marker. Manual Start gives a machine-readable reason. Valid configuration starts a test probe once; corrupt/unknown files retain their bytes; another source continues raw. Add `tools/validate_operator_readiness.py` and relevant Rust tests. Fixture replaces IM with a launch counter; no real COM. Investigate the unsaved COM through a browser select → save → reopen scenario; fix a reproduced loss in this ticket rather than claiming yesterday's snapshot proves its UI cause.

### O1.2 — one data-path overview

**Read/change:** `crates/protocol/src/lib.rs` (`PluginView`, `Status`, `SourceView`), `crates/im2480/src/{main,management}.rs`, `crates/ui-host/src/{lib,im2480_web,storage_inventory}.rs`; create `diagnostics.rs`.

**Implement:** contract 1.2; reason codes at error origins, compatible report fields, pure classifier and bounded collector. Add endpoint inside existing authorized UI-host routing, preserving the access key. Preserve individual source/parameter causes. Return unknown for unavailable evidence and list those limits in the stage report.

**Verify:** table-driven inputs for all codes; one writing source and one silent source; constant value/new sequence; stale PID/session; unavailable core after disk fault; boot changes between queries; writer timeout does not stall endpoint. Reject unauthenticated HTTP and never expose core tokens. Extend `validate_operator_readiness.py` with real endpoint requests and labelled controlled injections.

### O1.3 — explanation instead of internal text

**Read/change:** `crates/ui-host/web/{app-health,ui-registry,app}.js`, `index.html`, `app.css`; new `tools/validate_operator_readiness_browser.cjs`.

**Implement:** one compact status line; a failure gets its cause and at most one primary action. Navigate to the relevant settings object. Details expand stages and original error. Hide normal `plugin.detail`, Built-in renderer, PIDs and individual green process rows. Success does not require moving curves. Keep critical errors visible inside open dialogs.

**Verify:** O1.2 responses produce appropriate Russian messages; failures remain visible in settings; empty configuration never says Connected. Late replies cannot replace newer state. Cursor movement neither flickers nor triggers per-mousemove diagnosis. This ticket is not the wizard or a rearrangement of every screen.

### O2.1 — charts cannot be accidentally disabled

**Read/change:** `crates/core/src/desktop.rs`, `crates/plugins/src/startup.rs`, `crates/protocol/src/lib.rs`, `plugins/charts/plugin.json`, `crates/charts/web/chart-renderer.js`, `crates/ui-host/web/{ui-registry,app-settings}.js`.

**Implement:** desktop requires installed trusted charts; `PluginControl Stop(charts)` returns `required` without changing state. Reject ordinary startup saves with charts=false. Existing schema1 profiles get an idempotent startup-policy schema2 migration: charts=true, revision+1, preserving all other values/IDs/origin. Migrate under the existing lock during bootstrap, never GET/read. Preserve the bootstrap marker; reject/preserve unknown or corrupt files. Headless reads new metadata without launching UI. Missing charts means an installation error, not package substitution.

Remove chart controls from ordinary UI/startup; retain internal renderer disposal for hidden/dispose/recovery. Bound error recovery according to U6 principles; no unlimited restart loops. Do not restart other explicitly stopped plugins.

Chart requiredness belongs to desktop policy and is reflected in `PluginView.required`; do not add unsupported fields to `plugin.json` or create a fake native process.

Test migration only on a test copy. Old executables must not open the upgraded profile; rollback uses the retained original copy, never a manual schema downgrade.

**Verify:** migration from false/true, repeated bootstrap without another revision, read-only failure, unknown schema, missing completed policy, direct API Stop, headless. Canvas error and host crash do not stop raw. **Update old expectations** in `validate_ui_host.py/_browser.cjs`, `validate_ui_delivery.py/_browser.cjs`, `validate_startup_profile.py/_browser.cjs`: replace allowed Stop(charts) with Stop rejection and independent renderer fault injection. Preserve the isolation assertion rather than deleting the test.

### O2.2 — registry does not equal workspace tabs

**Read/change:** `ui-registry.js`: `registerUIModule`, `renderUINavigation`, `renderPluginManager`, `setupUIModuleRegistry`; `app-settings.js`: `settingsContext`, `settingsLink`, `leaveSettingsFor`; `index.html`.

**Implement:** keep Charts, Parameters and Equipment as workspace tabs. Distinguish workspaces from service forms in the descriptor. Place the extensions list, diagnostics and service controls in settings. Preserve existing IDs, settings and section navigation.

**Verify:** one ⋮ entry, no shell/host/writer tabs; each installed plugin has exactly one accessible settings section/subsection. Absent/failed packages do not break neighboring forms. Deep links select the right section. Update registry tests from old tabs to sections while retaining lifecycle/error/timer-cleanup coverage.

### O2.3 — move actual forms, not links to them

**Read/change:** `app-settings.js`, `im2480.js`, `parameter-{settings,library,catalog}.js`, `app-files.js`, `index.html`, `app.css`; `crates/charts/web/{chart-renderer,chart-settings,app-workspace}.js`.

**Implement:** each form has one DOM and controller. Keep the table and points on Parameters and IM bindings on Equipment. Move the file overview and chart appearance into settings. Update each visible form according to its lifecycle. Preserve the points draft when switching workspace tabs.

Adapt IM-line and map drafts to U1 guards; when two objects change, expose partial save/conflicts. Do not retain a second independently editing `imMap`. The wizard will reuse these controllers. Clicking a curve header outside settings may only navigate to the correct settings section. Move track/right-click editing, autoscale, top-readings mode and legacy-flag import into settings. Saving status/flag count become text rather than meaningless buttons; retain visible save errors. Flags, interval, wheel and history stay on charts.

**Verify:** X/Escape/navigation/page reload, Save/Cancel, revision conflict, read-only failure, late GET, lost POST reply. One copy of each ID, no duplicate timers. Calibration grid/drag/zoom, catalog, IM wires and file bridge work in their new container. At 1366×768/100%, table font is at least 14 CSS px and working rows about 25 px; actions remain visible, long tables scroll inside panels. Screenshot and geometry checks are required.

### O3.1 — list ports without starting acquisition

**Read/change:** `crates/im2480/src/{main,native_port}.rs`, `crates/core/src/desktop.rs`, `crates/protocol/src/lib.rs`, `crates/ui-host/src/{lib,im2480_web}.rs`.

**Implement:** read-only IM2480 binary `ports` command with bounded JSON; use Windows enumeration, never OpenOptions on COM. UI-host `GET /api/im2480/ports` delegates to the core, which runs only the installed validated binary with a fixed argument. New protocol request `SourcePorts { id }`, initially only im2480 supported. Bound to one child, three-second timeout, 64 KiB/256-port reply and five-second cache. Never block supervision waiting for the child/stdout; bound the worker and end it with its owner. Resolve the executable from the validated package, never browser input. Show OS device names when available, otherwise honest COM numbers. Non-Windows returns unsupported.

**Verify:** stopped/empty source, empty list, OS error, oversized output, hung helper, repeated settings opens. Count fake-enumeration calls; zero serial-open attempts. Never spawn a helper per frame. Do not weaken the native library boundary.

### O3.2 — discover modules without a fabricated source

**Read/change:** IM2480 `main.rs`, `management.rs`, `control.rs`, `native_port.rs`, `lib.rs`; desktop child management. A pure state machine may be extracted into `crates/im2480/src/discovery.rs`.

**Implement:** `DiscoveryConfig` and discovery mode from 1.3. Test algorithms through the existing `Port` trait with fake transport. Discovery holds `owner.lock`, checks cancellation, has its own status/operation ID and publishes no raw. The core owns the child and rejects concurrent normal Start for that source. If normal IM already owns the chosen line, use its existing Scan mailbox command instead of a second owner. Selecting another port first requires explicit disconnection, not automatic disconnection when opening the wizard.

For a stopped source, the probe exits and releases port/lock after discovery; O3.3 then saves configuration and starts the normal process. Do not transfer OS handles between processes. Discovered addresses are candidates, not a committed map; assign slots on acceptance using reservation history. Cancel removes only the operation's own probe.

**Verify:** never query zero; wrong identity/order is not IM2480; address/time/response bounds, CRC/timeouts/cancel, duplicate searches, existing normal owner. Fake transport verifies read-only FC03. Create `tools/validate_source_connection.py`, extending it in O3.3/O3.4. Tests create no system virtual pair. A real dedicated pair is a separate hardware check, not required for automatic algorithm testing.

### O3.3 — connection operation with explicit stages

**Read/change:** `desktop.rs`, `profile_config.rs`, `control.rs`, `im2480_web.rs`, `kern-protocol`; extract operation logic from the large handler, for example into `crates/core/src/desktop/source_connection.rs`.

**Implement:** a server connection controller; the browser must not execute five independent saves. Stages: `validating → discovering → awaiting_selection → saving_configuration → starting → verifying → saving_startup → completed`; terminal `failed/cancelled/interrupted`. Core begin/accept/cancel/status commands carry client `operation_id`, expected configuration and startup revision; UI-host validates and delegates. Initial POST returns an ID promptly; poll discovery separately. Document new Request/Reply contracts before wiring UI.

One active operation per source. Persist a small receipt in `profile/im2480/connection-operation.json`: schema, ID, hashes of accepted begin/accept commands, expected/accepted revisions or fingerprints, completed steps and outcome. No second active config/map. Bound the file to 32 KiB, one current operation and up to 16 short terminal receipts; atomically write only on transitions. Same ID+action+contents returns the previous/current result; repeating an action with different contents conflicts. Begin and accept are distinct actions of one operation.

For bounded replay history, retain monotonic `high_water_seq`; status GET returns `next_operation_seq`. Begin accepts only the next number and persists it **before side effects**; ID comprises profile/source/sequence. Two windows using the same number are resolved by comparing requests, not creating two operations. A number at or below high-water whose receipt was evicted returns `operation_expired`, never re-executes. Numbers beyond next, overflow and corrupt receipts fail explicitly. Never reset high-water on restart. Test-only built-in processes must also pass through this controller.

A missing previously initialized receipt does not mean a new counter starting at zero: track initialization through a compatible extension of existing profile metadata and reject unexpected disappearance. Obtain the stable profile ID through its existing owner; first-time creation belongs only in the mutating begin command, never GET or a separate wizard identity algorithm.

After restart, incomplete discovery becomes interrupted and never secretly resumes. Reconcile completed steps against authoritative files/revisions rather than blindly replaying them. Enable startup only after verified acquisition. If startup saving fails after connection succeeds, report Connection active; reconnection settings not saved, without undoing acquisition. Preserve another window's changes on conflicts. Cancelling after a save does not delete accepted configuration/raw.

**Verify:** HTTP loss after every mutating step, repeated IDs, configuration/startup conflicts, two windows, crash after save before reply, read-only startup file, cancellation at every stage. One process/slot, no duplicate application; another source identity continues recording. This is the most sensitive ticket: keep it separate from O3.4 layout work.

### O3.4 — one understandable connection page

**Read/change:** `im2480.js`, `app-settings.js`, `app-health.js`, `index.html`/`app.css`; a new `connection-wizard.js` controller is acceptable without a configuration copy.

**Implement:** port selection, Connect, discovery progress, found-module selection and outcome. Collapse advanced fields. UI follows O3.3 IDs/stages; unavailable actions cannot run and repeated clicks cannot duplicate operations. Back retains the draft, Cancel search cancels only discovery, closing the page does not disable an accepted source. Disconnection explicitly states that this source's acquisition will stop.

**Verify:** empty-profile workflow without manual Apply → Start → Scan; zero replies never produce success; partial responses identify addresses; reopening/refresh resumes observing the operation. Raw is saved before parameters are chosen. Browser testing uses the real controller with a synthetic process, separately from route mocks.

### O4.1 — parameters without reimplementing the editor

**Read/change:** `parameter-{catalog,library,settings}.js`, O2.3's shared settings controller, existing server `parameter_library.rs`; add wizard transitions only.

**Implement:** step two previews preset contents, used/available groups and dependencies. Use the existing 81 definitions/seven presets; do not expand the catalog here. Keep custom parameters and saving presets. Live channel, binding and calibration points share the existing forms and one draft. Apply the map through one existing versioned action and check results against active_revision. Test/default calibrations are explicitly marked; never claim verified physical load without verification.

**Verify:** sensor/manual/calculated parameters, missing input/dependency, ready map, invalid points, unknown voltage conversion, map conflict, Cancel, preset after restart. Configure later keeps raw running and never replaces missing physical values with zero. Create `tools/validate_operator_workflow.py` and `_browser.cjs` for implemented steps, extending them in O4.2/O5.1.

### O4.2 — honest wizard completion

**Read/change:** O1.2 diagnostics, O3.4 wizard, `app-files.js`, `backup_settings.rs`, `presentation_settings.rs` only through existing APIs.

**Implement:** final step shows ready/unready parameters, paths, recording evidence and chart navigation. New profiles use standard folders; old ones retain saved folders; use the current native bridge for selection. Charts remain available with incomplete readiness and a visible reason. Do not add a third Apply for an already committed map. Existing enabled working dependencies start automatically under accepted policy; merely viewing a page does not restart a service explicitly stopped through diagnostics. Explicit connection completion may offer to start a required stopped service, describing that action.

Readiness comes from current evidence/revisions, not one `wizard_done=true`. On restart, reconnect under accepted policy without automatically opening the wizard; problems offer the relevant step. A small last-step pointer may use the existing UI store after a versioned extension, but never controls acquisition or copies settings.

**Verify:** no raw; raw without map; accepted map/lagging processor; primary disk failure; backup lag; intentionally disabled CSV; historical viewing during current acquisition; UI/full restart; two profiles. Ready never appears before required stages are confirmed. Chart points correspond to the accepted map.

### O5.1 — regression for new behavior

**Implement:** complete `tools/validate_operator_workflow.py` and `_browser.cjs` for full validation on an owned synthetic profile. Real core/host/processor/recorders and connection operation, with serial replaced by explicit test transport; no hidden production COM defaults. Cover section 4. Change old U expectations only where requirements changed, retaining persistence/isolation assertions. Add new suites to the release gate.

**Verify:** matching source, executable and served-asset revisions. Screenshots at 1366×768 and 1920×1080, no overlap or duplicate settings entry points. Distinguish UI injection, synthetic processes, virtual serial and physical hardware. Do not mark all 14 tickets complete without behavioral acceptance.

### O5.2 — delivery and human acceptance

**Implement:** new `dist/Kern-Prototype-0.1.0-O5` from a validated revision. Update `tools/{bundle_manifest,package_prototype,validate_release}.py` together: accept new stage O5 alongside readable U7; manifests exclude profiles/tokens. Never package without explicit `--output`. Verify ZIP/hashes/resources/clean start. Redirect root launchers only after new-bundle verification; retain the old folder and never automatically migrate the working profile.

**Human acceptance:** without verbal hints, the user connects an authorized bench, selects parameters, sees charts and finds files. They resolve a simulated failure using the program's explanation. Until then report Automated validation complete; operator acceptance pending. Never mark human/COM/J4125/72-hour acceptance on the user's behalf. On weak hardware, measure the whole process tree including browser; do not promise utilization percentages without measurement.

## 4. Required scenario matrix

| # | Action/failure | Observable outcome |
|---|---|---|
| 1 | New profile, no saved COM | Connection not configured, zero IM launches, other features available |
| 2 | Port selected, Save/POST fails | Draft retained, no success, retry preserves entered COM |
| 3 | Port absent / open refused / no replies | Three distinct reasons, no false Connected |
| 4 | Two of three modules reply | Missing address named, usable inputs continue recording |
| 5 | Constant value with fresh samples | Acquisition healthy; stationary curve not treated as failure |
| 6 | Discovery cancelled / two windows / lost HTTP reply | One owner/operation; confirmed steps never duplicated |
| 7 | Connected but parameter unassigned/no calibration | Raw continues; targeted action opens exactly the right form |
| 8 | Another window changes map | Visible conflict, no confirmed revision overwritten |
| 9 | Read-only folder / disk fault / writer lag | Primary and additional recordings distinguished; no false green state |
| 10 | Core/host/browser restart between steps | Saved settings persist; old boot/PID/replies cannot prove success |
| 11 | Attempt chart disable via UI/API/startup | No user switch, API rejects, headless remains functional |
| 12 | Canvas fault / hidden window / history | Raw independent; bounded recovery; hidden does not waste redraws |
| 13 | X/Escape/Cancel/section navigation | Guards apply; one editor/draft, no second store |
| 14 | Restart after wizard completion | Accepted line reconnects, charts open, wizard is not forced |

## 5. Validation commands and ticket completion

Run commands below **after implementation**, not as evidence that this instruction is implemented. Use existing Playwright under `target/browser-tools`, as U tests do; do not update dependencies without cause.

When Rust changes:

```powershell
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
cargo build --workspace --release --locked
```

Finish building before process/browser validators, then run those sequentially: Windows locks running executables. For each ticket run its new validator and affected old suites:

| Change | Existing regression entrypoints in `tools/` |
|---|---|
| O1/status | `validate_ui_health.py`, `validate_startup_profile.py` |
| O2/settings | `validate_settings_forms.py`, `validate_ui_registry.py`, `validate_parameter_settings.py`, `validate_parameter_presets.py`, `validate_file_inventory.py` |
| O2/charts and host | `validate_ui_host.py`, `validate_chart_workspace.py`, `validate_startup_profile.py` |
| O3/operation and restart | New `validate_source_connection.py` with fake transport/probe; `validate_startup_profile.py`, `validate_core.py` |
| O4/wizard | New `validate_operator_workflow.py`; forms/parameters/backup suites |
| O5/whole delivery | Updated `validate_release.py --bundle dist/Kern-Prototype-0.1.0-O5` |

New `validate_operator_readiness.py`, `validate_source_connection.py`, `validate_operator_workflow.py` **do not exist yet**; the corresponding ticket creates them. Do not substitute a test that merely searches source strings.

Never automatically run `validate_im2480.py`, `validate_im2480_modules.py`, `validate_im2480_live.py`, `validate_prototype_managed.py`: the first ones require an actual dedicated virtual pair and the latter use an emulator. A COM number in an old test is not authorization to use it. `validate_release.py` must remain synthetic-only.

After relevant checks pass, update Russian/English pairs, run `tools/docs_sync.py record --source <changed-Russian-file>`, then:

```powershell
python tools/docs_sync.py check
python tools/project_context.py check
git diff --check
```

Each ticket report records operator-visible behavior, contract changes, commands/new evidence, unverified limits, and **the exact next ticket ID**. Update table status, STATE≤2500 and one round through `project_context.py record` following `context/README.md`; never rewrite old reports. Before committing, stage only your files and run `git diff --cached --check` and `python tools/docs_sync.py check --staged`. Make a local commit; do not infer push or working-profile activation.

If acceptance fails, leave the ticket In progress, record reproduction and the first next step. Never advance to hide an unfinished defect. If current code differs from the instruction, check code and explain the ticket update; do not break existing contracts to follow a stale line literally.

## 6. Ready-to-use request for the next implementer

> Work from the KERN repository root. Read AGENTS.md, run `start core --brief` via tools/project_context.py and open the program sections specified by kern-work. Complete only the first unfinished ticket, currently O1.1. Do not touch real COM, working profiles or dist. Preserve raw/archive and U0–U7 guarantees. Add behavioral checks on your own synthetic profile, update RU/EN documentation and context, and make a local commit. Finish with the result, validation limits and next ticket. Do not replace implementation with another general plan.
