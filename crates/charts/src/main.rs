//! Compatibility CLI for older isolated/headless chart tests. Desktop manifests
//! are interpreted as renderer declarations and never spawn this executable.
fn main() -> std::process::ExitCode {
    kern_ui_host::execute(kern_ui_host::HostMode::StandaloneCharts)
}
