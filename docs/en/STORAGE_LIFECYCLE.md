# A01: primary history and its segments

A01 is the first critical finding in the [audit](AUDIT_2026-10-26.md). Previously, all primary history occupied one `measurements.redb`. At 4 GiB the core stopped accepting data even with free disk space remaining. The same boundary prevented restoring a large backup.

This repair takes priority over interface convenience: registration must continue after one file fills. Increasing the limit or deleting the database would only defer the problem or risk history loss. A segmented collection is now implemented **without automatic deletion**, in source and a validated release build. This stage does not update the working profile or dist. [Validation results](../validation/segmented-history-20261027.json).

## Plain explanation

Think of a journal in several volumes. When one fills, open the next while retaining continuous record numbers. The new volume starts with the confirmed system state: sources, maps, latest values, processing positions and accumulated windows. Startup can therefore recover current state without reading every old volume.

The interpreter or backup may fall behind. Old volumes remain available through the same API until consumers catch up. Plugins never select physical redb files; the core handles that.

| Store | Purpose |
|---|---|
| Primary `.redb` collection | Complete authoritative events, indexes and state checkpoints |
| Recovery `.kbk` backup | Independent portable copy under [hourly-v2](BACKUP.md): all raw input, 10-second parameter snapshots and verified recipes for other results |
| CSV | Separate parameter recording with the writer's own confirmed position |

These are not independent authorities. The core acknowledges primary storage first; external writers may catch up later. The backup size target does not cap total primary-history size. A01 does not change backup contents, compression or cadence.

## Profile files

```text
profile/
  measurements.redb                 first segment, compatible with the former database
  history-manifest.json             version 1, CRC and segment order
  history/
    segment-00000002.redb
    segment-00000003.redb            the last is active
    pending-<token>.redb             possible interrupted preparation artifact
```

The manifest stores collection identity, target size and consecutive segment numbers. Sealed entries have final positions, file sizes and result-time ranges; the active entry has its checkpoint position. Paths are derived from numbers, never arbitrary manifest paths. The collection identity is also stored inside redb, preventing substitution by another collection's same-numbered segment. This identifies a history stream, **not a second user-profile ID**; the existing backup `profile_id` is unchanged.

The first file is not renamed. The first working launch adopts a legacy single database by binding its collection identity and creating the manifest. Events are neither rewritten nor renumbered. If binding persisted before manifest creation was interrupted, reopening reuses it. Inspecting legacy databases with `check/dump` does not create a manifest or perform adoption. Opening redb can perform its own recovery of internal pages after a crash.

The normal target remains **4 GiB per segment**, rather than per collection. This is a rotation threshold, not an exact file-size cap: page allocation may cross it in one transaction. A segment whose checkpoint already exceeds a small test threshold still receives at least one event before rotating again.

## Rotation

1. Prepare a separate new file containing confirmed state, global position and collection identity. Validate the checkpoint, persist with `Durability::Immediate`, then close the file.
2. Give it the next segment number. Close the old active database cleanly; readers finish short operations before the switch.
3. Write and sync a temporary manifest, then replace the old manifest atomically. **This is the sole activation point.**
4. Write the next globally numbered event into the new active file. Publish state and acknowledge the source only after durable storage.

A failure is never reported as a successful write: the writer latches an error until restart and the core reports the disk failure. Previously acknowledged events remain in history. An empty next-number file left by interrupted preparation is reused only after identity and complete checkpoint equality checks. Unexpected events in that file are ambiguous: continuation is refused without deleting the file. `pending-*` artifacts remain for inspection; there is no automatic data cleanup.

Checkpoints preserve map versions, sources/sessions, counters, the last result and `processing_context`. Rotation does not require a running interpreter. Source/channel numbers and interpreter positions are preserved; old raw jobs remain available. Maps and formulas are never replaced with current defaults.

## Reads and startup

History, event lookup, raw scheduling and plots read across segment boundaries. Existing reply limits remain: History ≤64 events/200 KiB; Plot ≤8 parameters with one global budget of 200,000 visited results/two seconds per request. Sealed time ranges skip irrelevant files. Display aggregation is not redesigned; separate gap defect A06 remains open.

Startup checks manifest CRC/structure, referenced-file presence and sizes, then the active checkpoint and tail. It does not rescan every old event on each boot. Work depends on the catalog and bounded active tail rather than months of events; first adoption of a legacy database still replays it fully. Weak-machine startup speed remains unaccepted.

**Fast startup does not replace a complete archive check.** Old event identities/CRCs are checked when accessed. Offline `check` traverses all segments and validates continuity/events; `dump` emits the full stream with original IDs. A corrupt manifest, missing file or invalid reference refuses opening. Corrupt old events are never silently skipped during reads. Files are not replaced with an empty database.

Bounds: ≤4096 segments, manifest ≤1 MiB, checkpoint ≤16 MiB, 16 MiB active database cache and one 2 MiB historical read-only cache. Full history is not loaded into RAM. Rotation and current readers can temporarily retain additional objects. The tray totals the manifest collection rather than only its first file, without recursively scanning the profile.

## Commands and deployment

Normal launch needs no new option:

```powershell
kern-core serve --storage redb --profile data/prototype
kern-core check --profile data/prototype
kern-core dump --profile data/prototype
kern-core restore --input path/to/backup --profile path/to/new-profile
```

`check/dump/restore` are offline; restore requires a new directory. KBK, hourly-v2 and JSONL restore use the same rotation while retaining original event IDs and the initial baseline of a standalone interval.

For **new synthetic fixtures**, not the working profile, `serve/run/restore` accept `--segment-bytes 65536`. Valid range: 65,536…4,294,967,296 bytes; the manifest persists the choice. Reopening rejects a different explicit threshold. Omitting the option uses the saved value. The redb option does not apply to KJN.

Working deployment requires stopped components, a consistent copy of the **entire profile**, validation on that copy and a rollback path. Never transfer only `measurements.redb`: the manifest, every segment and configuration are needed together. Older binaries do not understand the collection and may see only its first file; never run them against a migrated profile. Rollback restores the full original copy rather than replacing one executable.

The working installation is unchanged in this stage; its previous stoppage is not claimed to be repaired in place. Next UI stage: U4, file overview and Explorer actions.

## Remaining work

Automatic segment deletion, retention periods, coordinated writer drain, physical power loss, 72-hour operation and J4125 acceptance remain outstanding. A finite disk can still fill. Deletion must depend on verified independent backup and all consumers' confirmed positions; a lagging interpreter/backup must retain its inputs. For now all files remain and actual disk failures are explicit.
