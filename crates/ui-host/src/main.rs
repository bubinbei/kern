fn main() -> std::process::ExitCode {
    kern_ui_host::execute(kern_ui_host::HostMode::Managed)
}
