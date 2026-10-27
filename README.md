<p align="center"><strong>English</strong> · <a href="README.ru.md">Русский</a></p>

![KERN — Data under control. Capture, record, recover.](assets/hero-en.svg)

# KERN · Керн

**Independent drilling measurement recording. A small Rust core, replaceable plugins and preserved measurements.**

The first core slice 0.1.0 and a separate native Windows shell with menus, settings and package management are implemented: a separate process, raw-batch validation, CRC journal with disk acknowledgements, recovery, status and freshness settings. Hardware sources, the interpreter and working formats connect as separate components; the mandatory recovery journal keeps recording inputs when calculations or the interface fail.

**First end-to-end prototype:** IM2480 → redb → calibration → uPlot charts, CSV and backup. [Launch and limits](docs/en/PROTOTYPE.md). Locally, `Start-Prototype.cmd` / `Stop-Prototype.cmd` start/stop a new isolated U7 profile with hardware intake off. [New bundle, integrity and profile transfer](docs/en/DELIVERY.md). The previous installation is retained.

[Plain-language core guide](docs/en/CORE_GUIDE.md) · [Validation](docs/en/CORE_VALIDATION.md) · [Architecture](docs/en/ARCHITECTURE.md) · [Stages and acceptance](docs/en/ROADMAP.md) · [Style](docs/en/BRANDING.md) · [Material provenance](docs/en/MATERIALS.md)

| Component | Responsibility |
|---|---|
| Core | Channels, parameters, quality, configuration versions, journal and supervision |
| Source plugins | Their own hardware protocol; one COM port per instance |
| Interpreter | Raw inputs → parameters using historical calibration maps |
| Recording plugins | Working files, export and an additional backup copy |
| System shell | Mandatory separate process: menus, settings and status |
| Charts | Replaceable presentation; rendering load does not set acquisition frequency |

**Status: first end-to-end pre-alpha prototype.** On 27 October 2026, 88 Rust tests, 17 tooling tests and combined U0–U7 acceptance passed; previous process and browser checks are documented in the [reports](docs/en/CORE_VALIDATION.md). Physical devices, low-end PCs, endurance and a general SDK are not accepted yet. [Audit and immediate risks](docs/en/AUDIT_2026-10-26.md) · [Screen and settings persistence repair plan](docs/en/UI_STATE_REPAIR_PLAN.md) · [Packages and supervision](docs/en/PLUGINS.md).

Build: `cargo build --workspace --release --locked`. Run `target/release/kern-core.exe serve --profile runtime/first-test`, then `target/release/kern-demo.exe --profile runtime/first-test` in another window. `python tools/package_core.py` creates a local bundle with CMD launchers in `dist/Kern-Core-0.1.0/`.

At the owner's request, a detailed core guide explains the system for non-specialists; changing-UI help remains deferred until alpha. The shell is connected: run `Start-Kern.cmd` after packaging; `Start-Core.cmd` remains headless. An operator web widget builder without programming is separately planned; critical plugins remain Rust. The three-layer mark and Ember/Gruvbox are approved; full styling remains ahead. [Dependencies and notices](docs/en/DEPENDENCIES.md).


The first COM plugin **im2480** is connected: a separate process, six channels per module, CRC checks and independent missing data. The local bundle includes `plugins/im2480`; [contract and validation](docs/en/IM2480.md). Physical hardware is not accepted yet.

```powershell
python tools/project_context.py start core
python tools/docs_sync.py check
python tools/project_context.py check
python -m unittest discover -s tests -v
```

Context tools need Python 3.10+ and Git; U7 delivery/acceptance uses Windows and Python 3.12+. Python tools have no pip dependencies; browser checks use a separate Playwright development setup. The packaged application needs neither Python nor Rust. Open the repository root as an Obsidian vault. Russian originals and English translations share one branch.

[MIT](LICENSE) · [Working rules](AGENTS.md) · [Source](https://github.com/bubinbei/kern)
