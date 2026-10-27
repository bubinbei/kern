//! One command starts the prototype using only core-managed plugin packages.
use kern_protocol::*;
use std::{
    fs::{self, OpenOptions},
    io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
fn rpc(e: &Endpoint, r: Request) -> io::Result<Reply> {
    for _ in 0..100 {
        match call(e, r.clone())? {
            Reply::Error { code, .. } if code == "busy" => thread::sleep(Duration::from_millis(50)),
            v => return Ok(v),
        }
    }
    Err(io::Error::other("Core remained busy"))
}
fn run() -> io::Result<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    validate_options(&args, &["--profile", "--open", "--action"])?;
    let root = std::env::current_exe()?
        .parent()
        .ok_or_else(|| io::Error::other("Executable directory missing"))?
        .to_path_buf();
    let profile = args
        .windows(2)
        .find(|v| v[0] == "--profile")
        .map(|v| PathBuf::from(&v[1]))
        .map(Ok)
        .unwrap_or_else(|| kern_plugins::startup::default_profile(&root))?;
    let action = args
        .windows(2)
        .find(|v| v[0] == "--action")
        .map_or("start", |v| v[1].as_str());
    if !matches!(action, "start" | "stop" | "status" | "check") {
        return Err(io::Error::other("action must be start/stop/status/check"));
    }
    if action != "start" {
        let output = Command::new(root.join("kern-core.exe"))
            .arg(action)
            .arg("--profile")
            .arg(&profile)
            .output()?;
        use std::io::Write;
        std::io::stdout().write_all(&output.stdout)?;
        std::io::stderr().write_all(&output.stderr)?;
        return if output.status.success() {
            Ok(())
        } else {
            Err(io::Error::other("Core command failed; inspect output"))
        };
    }
    fs::create_dir_all(&profile)?;
    let profile = profile.canonicalize()?;
    let started_core = !matches!(
        load_endpoint(&profile).and_then(|e| call(&e, Request::Status)),
        Ok(Reply::Status { .. })
    );
    if started_core {
        let log = OpenOptions::new()
            .create(true)
            .append(true)
            .open(profile.join("core-console.log"))?;
        let mut cmd = Command::new(root.join("kern-core.exe"));
        cmd.args(["run", "--storage", "redb", "--profile"])
            .arg(&profile)
            .arg("--plugins")
            .arg(root.join("plugins"))
            .stdin(Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        cmd.spawn()?;
    }
    let deadline = Instant::now() + Duration::from_secs(15);
    let endpoint = loop {
        if let Ok(e) = load_endpoint(&profile)
            && matches!(call(&e, Request::Status), Ok(Reply::Status { .. }))
        {
            break e;
        }
        if Instant::now() > deadline {
            return Err(io::Error::other(
                "Core did not start; inspect core-console.log",
            ));
        }
        thread::sleep(Duration::from_millis(100));
    };
    // Reopening the UI never replays a hard-coded start list or edits calibration.
    let Reply::StartupPolicy { policy } = rpc(&endpoint, Request::StartupPolicy)? else {
        return Err(io::Error::other(
            "Startup policy unavailable; core continues, inspect system shell",
        ));
    };
    let ui = profile.join("charts-endpoint.json");
    let deadline = Instant::now() + Duration::from_secs(10);
    let url = loop {
        let chart_pid = match rpc(&endpoint, Request::Plugins)? {
            Reply::Plugins { plugins, .. } => {
                if plugins
                    .iter()
                    .any(|p| p.id == "kern.shell" && p.state == "closed")
                {
                    let _ = rpc(
                        &endpoint,
                        Request::PluginControl {
                            id: "kern.shell".into(),
                            action: PluginAction::Start,
                        },
                    );
                }
                let pid = plugins
                    .iter()
                    .find(|p| p.id == "charts" && p.state == "running")
                    .and_then(|p| p.pid);
                if pid.is_none() && (!started_core || policy.plugins.get("charts") != Some(&true)) {
                    println!(
                        "KERN core running; chart host remains stopped. Profile: {}",
                        profile.display()
                    );
                    return Ok(());
                }
                pid
            }
            _ => None,
        };
        if let Ok(bytes) = fs::read(&ui)
            && let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes)
            && value["pid"].as_u64() == chart_pid.map(u64::from)
            && let Some(url) = value["url"].as_str()
        {
            break url.to_owned();
        }
        if Instant::now() > deadline {
            return Err(io::Error::other("Chart host did not start"));
        }
        thread::sleep(Duration::from_millis(100));
    };
    if args
        .windows(2)
        .find(|v| v[0] == "--open")
        .is_none_or(|v| v[1] != "0")
    {
        open_window(&profile, &url)?;
    }
    println!("KERN prototype running. Profile: {}", profile.display());
    Ok(())
}
fn open_window(profile: &Path, url: &str) -> io::Result<()> {
    let paths = [
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    ];
    let browser = paths
        .iter()
        .find(|p| Path::new(p).is_file())
        .ok_or_else(|| {
            io::Error::other(
                "Prototype window needs installed Edge or Chrome; kernel keeps recording",
            )
        })?;
    let mut cmd = Command::new(browser);
    cmd.arg(format!("--app={url}"))
        .arg(format!(
            "--user-data-dir={}",
            profile.join("ui-browser").display()
        ))
        .args([
            "--no-first-run",
            "--disable-background-mode",
            "--disable-extensions",
            "--window-size=1440,960",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.spawn()?;
    Ok(())
}
fn main() -> std::process::ExitCode {
    match run() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("KERN launch: {e}");
            std::process::ExitCode::FAILURE
        }
    }
}
