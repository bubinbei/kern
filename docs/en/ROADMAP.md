# Stages and acceptance

Next operator-facing slice: [O1–O5: understandable connection, unified settings and wizard](OPERATOR_WORKFLOW_PLAN.md), based on owner feedback after U7. Start with O1: evidence-based reasons for missing data and preventing unprepared IM2480 startup. This plan is not implemented; keep it separate from working-profile migration, archive changes and hardware acceptance. The following sections retain earlier completed stages and remaining obligations.

Concrete change program: [14 tickets O1.1–O5.2](OPERATOR_IMPLEMENTATION_PLAN.md). The first unfinished ticket is **O1.1**; implement and validate sequentially while preserving U0–U7 guarantees.

U4 completed on 2026-10-27: [file inventory/bridge](DATA_FILES.md), [report](../validation/file-inventory-20261027.json). U5 is complete: [profile/migration/startup](PROFILE_STARTUP.md), [report](../validation/startup-profile-20261027.json). U6 is complete: [mandatory UI-host/optional charts](UI_HOST.md). U7 is complete for the prototype: [separate new bundle](DELIVERY.md), [combined acceptance](../validation/release-20261027.json). The old installation is retained; next are safe working-copy activation and resource validation. Earlier stage results below are historical.

## Stabilization priority following the 26 October 2026 audit

The [prototype audit](AUDIT_2026-10-26.md) retains Rust/redb/uPlot, but prioritizes A01 primary-database rotation and restore beyond one segment, A02 honest recording-failure display, then [U0–U7: settings, persistent layouts, plugin screens and file inventory](UI_STATE_REPAIR_PLAN.md), coordinated drain and archive compatibility. At the read-only inspection, the working database had reached 4 GiB and the core reported stopped acquisition. The audit changed no runtime code; recommendations are not implemented features.

The next implementer starts with the first unfinished instruction stage, verifies persistence after restart on a synthetic profile and keeps UI refactoring separate from archive-format changes. Then measure the whole application including browser on J4125 and run 72-hour acceptance. Existing C/R/N stages below retain their criteria; this refines the immediate work order.

U0 was implemented on 2026-10-27 in source and the validated release binary: [report](../validation/ui-health-20261027.json). U1 is also complete: [forms/drafts](../validation/settings-forms-20261027.json). U2 is complete: [workspace/flags and restarts](../validation/chart-workspace-20261027.json). U3 is complete: [one UI registry](../validation/ui-registry-20261027.json). U4 is also complete (files, sizes and Explorer); the working bundle has not been updated. After U3, A01 first implements [segments/checkpoints/restore without deletion](STORAGE_LIFECYCLE.md), with [acceptance](../validation/segmented-history-20261027.json). U5–U7 are accepted in a separate bundle; working-profile activation, retention/deletion and coordinated drain remain outstanding.

## Overall stages

Target plan; current completion and limits are in [CORE_VALIDATION](CORE_VALIDATION.md). The first C0–C1 raw slice and selected C2 checks are implemented on Windows 11; target Windows 10 is not accepted. Each extension repeats the shared fault regression. Start with an isolated synthetic profile; do not touch real instruments or working data without a separate task.

The approved redb/uPlot implementation order is **R1 storage/raw → R2 offline import → R3 maps/interpreter/replay → R4 API/uPlot prototype → R5 writers/backup → R6 low-end hardware and integration**. This refines C2–C6 rather than replacing completed checks. The first end-to-end [prototype](PROTOTYPE.md) connects selected R1/R3/R4/R5 parts; R2, writer periods, endurance/hardware acceptance and full C2 remain ahead. Three-dataset contracts and per-step acceptance: [STORAGE_CHARTS_PLAN](STORAGE_CHARTS_PLAN.md).

Future network direction: N0 account for the shared client contract now → N1 reusable local web screens → N2 LAN viewing from browsers/desktop clients → N3 restricted internet viewing → N4 office service with permissions/audit/control handover. Workstations include operator, supervisor, rig master, drilling-fluid service, directional drilling and customer. Networking is not being implemented now and does not change R1–R6 order; details and acceptance: [NETWORK_PLAN](NETWORK_PLAN.md).

| Stage | Deliverable | Acceptance |
|---|---|---|
| C0 | Minimal Rust workspace, message contract, deterministic test source | Windows 10 x64 build/run; reference IDs/values/quality |
| C1 | Headless core, registry, bounded intake, raw journal and status CLI | Inputs are recorded/read after restart without UI/interpreter |
| C2 | Disk/process/IPC failures, damaged tails and overflow | Acknowledged prefix matches an independent reference; gaps/loss are explicit and memory bounded |
| C3 | Standard interpreter, maps/activation boundaries and replay | Crash/live heartbeat with stalled worker; historical maps during backlog; no duplicate or reordered effects |
| C4 | Own working format and CSV, ordinary/fast streams | Independent reading of schemas/periods/subsets/values; restart and catch-up |
| C5 | First hardware source, then another type and multiple instances | One COM per instance, reserved addresses; one source failure leaves others running |
| C6 | Minimal shell, then charts/widgets | UI failure/closure leaves acquisition alive; hidden/idle avoids extra work |

Required checks: gap-free snapshot/subscribe; stale revisions/repeated request IDs; crashes between save/load/activate; late replies from old sessions; truncation/CRC/sync failure; live intake during replay; three equal values with different freshness; 18+20→24+20 channels without renumbering.

Measure core, plugins and shell separately: CPU, GPU, RAM, disk, queues and latency. Scenarios include idle, live, 24-hour history, scrolling, hidden/minimized UI, failure and catch-up. A successful build proves neither speed nor resilience. Set numerical budgets after C0–C2.

User's manual test machines: a low-end Windows Intel “4125” laptop (verify exact model during testing); a 2012 Mac running macOS at a later stage. Windows 10 x64 is the first required platform; macOS is not supported yet. Plan 24–72-hour recording after short fault tests. These machines have not been tested.

A selected C6 slice is implemented ahead of the interpreter: the required native shell, menus/settings and manual package management; shell crash/hang leaves raw journaling active. Next complete C2 and develop C3 contracts. A separate future W1 direction is an operator web environment/widget builder without programming; critical plugins remain Rust. See [PLUGINS](PLUGINS.md) for sequence and engine-selection criteria. The owner requested a detailed core guide, which is maintained now; changing-UI help and cosmetic work remain deferred.

The first selected C5 slice is the **im2480** plugin: configurable COM/addresses/permanent slots, six raw channels per module, 17 virtual-pair failure checks and a short existing-emulator run. Physical/endurance C5 acceptance is not complete. Contract: [IM2480](IM2480.md).
