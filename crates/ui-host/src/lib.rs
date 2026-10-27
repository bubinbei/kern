//! Local-only, capability-limited web presentation host. Never serves core IPC tokens.
mod backup_settings;
mod chart_annotations;
mod im2480_web;
mod native_files;
mod parameter_library;
mod presentation_settings;
mod profile_files;
mod storage_inventory;
use kern_protocol::*;
use std::{
    fs::{self, OpenOptions},
    io::{self, Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    thread,
    time::Duration,
};
const HTML: &[u8] = include_bytes!("../web/index.html");
const JS: &[u8] = include_bytes!("../web/app.js");
const APP_WORKSPACE: &[u8] = include_bytes!("../../charts/web/app-workspace.js");
const CHART_RENDERER: &[u8] = include_bytes!("../../charts/web/chart-renderer.js");
const CHART_CSS: &[u8] = include_bytes!("../../charts/web/chart.css");
const CHART_SETTINGS: &[u8] = include_bytes!("../../charts/web/chart-settings.js");
const UI_REGISTRY: &[u8] = include_bytes!("../web/ui-registry.js");
const APP_FILES: &[u8] = include_bytes!("../web/app-files.js");
const APP_HEALTH: &[u8] = include_bytes!("../web/app-health.js");
const PARAMETER_SETTINGS: &[u8] = include_bytes!("../web/parameter-settings.js");
const PARAMETER_LIBRARY: &[u8] = include_bytes!("../web/parameter-library.js");
const PARAMETER_CATALOG: &[u8] = include_bytes!("../web/parameter-catalog.js");
const APP_SETTINGS: &[u8] = include_bytes!("../web/app-settings.js");
const IM2480_UI: &[u8] = include_bytes!("../web/im2480.js");
const CSS: &[u8] = include_bytes!("../web/app.css");
const UPLOT: &[u8] = include_bytes!("../../../third_party/uplot-1.6.32/uPlot.iife.min.js");
const UPLOT_CSS: &[u8] = include_bytes!("../../../third_party/uplot-1.6.32/uPlot.min.css");
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum HostMode {
    Managed,
    StandaloneCharts,
}
#[derive(Clone)]
struct Services {
    files: storage_inventory::Cache,
    mode: HostMode,
}
impl Services {
    fn new(mode: HostMode) -> Self {
        Self {
            files: storage_inventory::Cache::default(),
            mode,
        }
    }
}
fn respond(s: &mut TcpStream, status: &str, kind: &str, data: &[u8]) -> io::Result<()> {
    let kind = if kind == "text/plain" {
        "text/plain; charset=utf-8"
    } else {
        kind
    };
    write!(
        s,
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'\r\n\r\n",
        data.len()
    )?;
    s.write_all(data)
}
fn handle(
    s: &mut TcpStream,
    e: &Endpoint,
    key: &str,
    host: &str,
    profile: &std::path::Path,
    stop: &AtomicBool,
    services: &Services,
) -> io::Result<()> {
    // Windows can inherit FIONBIO from the listener. Workers use blocking I/O
    // with timeouts; a partially arrived request must not become WSAEWOULDBLOCK.
    s.set_nonblocking(false)?;
    s.set_read_timeout(Some(Duration::from_secs(2)))?;
    s.set_write_timeout(Some(Duration::from_secs(3)))?;
    let mut bytes = vec![];
    let mut b = [0; 1];
    while !bytes.ends_with(b"\r\n\r\n") {
        if bytes.len() >= 8192 {
            return respond(
                s,
                "431 Request Header Fields Too Large",
                "text/plain",
                b"header limit",
            );
        }
        s.read_exact(&mut b)?;
        bytes.push(b[0]);
    }
    let head = std::str::from_utf8(&bytes).map_err(io::Error::other)?;
    let mut lines = head.split("\r\n");
    let request = lines.next().unwrap_or_default();
    let parts: Vec<_> = request.split_whitespace().collect();
    if parts.len() != 3 {
        return respond(s, "400 Bad Request", "text/plain", b"request");
    }
    let mut headers = std::collections::BTreeMap::new();
    for line in lines.filter(|l| !l.is_empty()) {
        let Some((k, v)) = line.split_once(':') else {
            return respond(s, "400 Bad Request", "text/plain", b"header");
        };
        if headers.insert(k.to_ascii_lowercase(), v.trim()).is_some() {
            return respond(s, "400 Bad Request", "text/plain", b"duplicate header");
        }
    }
    if headers.get("host").copied() != Some(host)
        || headers.contains_key("transfer-encoding")
        || headers
            .get("origin")
            .is_some_and(|v| *v != format!("http://{host}"))
    {
        return respond(s, "403 Forbidden", "text/plain", b"local origin required");
    }
    let path = parts[1];
    let method = parts[0];
    if method == "GET" {
        let asset = match path {
            "/" => Some(("text/html; charset=utf-8", HTML)),
            "/app.js" => Some(("text/javascript; charset=utf-8", JS)),
            "/app-workspace.js" => Some(("text/javascript; charset=utf-8", APP_WORKSPACE)),
            "/chart-renderer.js" => Some(("text/javascript; charset=utf-8", CHART_RENDERER)),
            "/chart-settings.js" => Some(("text/javascript; charset=utf-8", CHART_SETTINGS)),
            "/chart.css" => Some(("text/css", CHART_CSS)),
            "/ui-registry.js" => Some(("text/javascript; charset=utf-8", UI_REGISTRY)),
            "/app-files.js" => Some(("text/javascript; charset=utf-8", APP_FILES)),
            "/app-health.js" => Some(("text/javascript; charset=utf-8", APP_HEALTH)),
            "/im2480.js" => Some(("text/javascript; charset=utf-8", IM2480_UI)),
            "/parameter-settings.js" => {
                Some(("text/javascript; charset=utf-8", PARAMETER_SETTINGS))
            }
            "/parameter-catalog.js" => Some(("text/javascript; charset=utf-8", PARAMETER_CATALOG)),
            "/app-settings.js" => Some(("text/javascript; charset=utf-8", APP_SETTINGS)),
            "/parameter-library.js" => Some(("text/javascript; charset=utf-8", PARAMETER_LIBRARY)),
            "/app.css" => Some(("text/css", CSS)),
            "/uplot.js" => Some(("text/javascript", UPLOT)),
            "/uplot.css" => Some(("text/css", UPLOT_CSS)),
            _ => None,
        };
        if let Some((kind, data)) = asset {
            return respond(s, "200 OK", kind, data);
        }
    }
    let length = headers
        .get("content-length")
        .map_or(Ok(0), |v| v.parse::<usize>().map_err(io::Error::other))?;
    if length > 60 * 1024 {
        return respond(s, "413 Payload Too Large", "text/plain", b"body limit");
    }
    let mut body = vec![0; length];
    s.read_exact(&mut body)?;
    // Drain the bounded body before rejecting: unread bytes cause a TCP reset on Windows.
    if headers.get("x-kern-key").copied() != Some(key) {
        return respond(
            s,
            "403 Forbidden",
            "text/plain",
            b"presentation key required",
        );
    }

    if path == "/api/ui-host" && method == "GET" {
        let value = serde_json::json!({"result":"ui_host","schema":1,"pid":std::process::id(),"mode":if services.mode==HostMode::Managed{"managed"}else{"standalone_charts"},"builtin_api":1});
        return respond(
            s,
            "200 OK",
            "application/json; charset=utf-8",
            &serde_json::to_vec(&value)?,
        );
    }
    if (path == "/api/storage-status" && method == "GET")
        || (path == "/api/file-action" && method == "POST")
    {
        let value = if method == "GET" {
            services.files.get(profile, e)
        } else {
            storage_inventory::action(profile,&body).unwrap_or_else(|e|serde_json::json!({"result":"error","code":"file_action","message":e.to_string()}))
        };
        return respond(
            s,
            "200 OK",
            "application/json; charset=utf-8",
            &serde_json::to_vec(&value)?,
        );
    }
    if (path == "/api/backup-settings" && matches!(method, "GET" | "POST"))
        || (path == "/api/backup-folder" && method == "POST")
    {
        let result = if path.ends_with("folder") {
            backup_settings::pick(profile, stop)
        } else if method == "GET" {
            backup_settings::get(profile)
        } else {
            backup_settings::save(profile, &body)
        };
        let value=result.unwrap_or_else(|e|serde_json::json!({"result":"error","code":"backup_settings","message":e.to_string()}));
        return respond(
            s,
            "200 OK",
            "application/json; charset=utf-8",
            &serde_json::to_vec(&value)?,
        );
    }
    if matches!(
        path,
        "/api/presentation-settings" | "/api/chart-workspace" | "/api/chart-annotations"
    ) && matches!(method, "GET" | "POST")
    {
        let result = match (path, method) {
            ("/api/presentation-settings", "GET") => presentation_settings::get(profile),
            ("/api/presentation-settings", _) => presentation_settings::save(profile, &body),
            ("/api/chart-workspace", "GET") => presentation_settings::get_workspace(profile),
            ("/api/chart-workspace", _) => presentation_settings::save_workspace(profile, &body),
            ("/api/chart-annotations", "GET") => chart_annotations::get(profile),
            _ => chart_annotations::save(profile, e, &body),
        };
        let value =
            result.unwrap_or_else(|error| profile_files::error(error, "presentation_settings"));
        return respond(
            s,
            "200 OK",
            "application/json; charset=utf-8",
            &serde_json::to_vec(&value)?,
        );
    }
    if (method == "GET" && path == "/api/parameter-library")
        || (method == "POST" && path == "/api/parameter-presets")
    {
        let result = if method == "GET" {
            parameter_library::catalog(profile)
        } else {
            parameter_library::command(profile, &body)
        };
        let result=result.unwrap_or_else(|e|serde_json::json!({"result":"error","code":"parameter_library","message":e.to_string()}));
        return respond(
            s,
            "200 OK",
            "application/json; charset=utf-8",
            &serde_json::to_vec(&result)?,
        );
    }
    if (method == "GET" && path == "/api/im2480/status")
        || (method == "POST" && path == "/api/im2480/command")
    {
        let result = if method == "GET" {
            im2480_web::state(profile, e)
        } else {
            im2480_web::command(profile, e, &body)
        };
        let result = result.unwrap_or_else(
            |err| serde_json::json!({"result":"error","code":"im2480","message":err.to_string()}),
        );
        return respond(
            s,
            "200 OK",
            "application/json; charset=utf-8",
            &serde_json::to_vec(&result)?,
        );
    }
    let request = match (method, path) {
        ("GET", "/api/status") => Request::Status,
        ("GET", "/api/snapshot") => Request::Snapshot,
        ("GET", "/api/calibration") => Request::Calibration,
        ("GET", "/api/plugins") => Request::Plugins,
        ("GET", "/api/startup-policy") => Request::StartupPolicy,
        ("POST", "/api/startup-policy") => {
            let value: serde_json::Value = serde_json::from_slice(&body)?;
            if !profile_files::fields(&value, &["expected_revision", "plugins"]) {
                return respond(
                    s,
                    "400 Bad Request",
                    "text/plain",
                    b"Expected revision and startup plugins only",
                );
            }
            Request::SaveStartupPolicy {
                expected_revision: value["expected_revision"]
                    .as_u64()
                    .ok_or_else(|| io::Error::other("Startup revision required"))?,
                plugins: serde_json::from_value(value["plugins"].clone())?,
            }
        }
        ("POST", "/api/im2480/configuration") => {
            let value: serde_json::Value = serde_json::from_slice(&body)?;
            if !profile_files::fields(&value, &["expected", "config"]) {
                return respond(
                    s,
                    "400 Bad Request",
                    "text/plain",
                    b"Expected IM2480 configuration and draft only",
                );
            }
            Request::SavePluginConfiguration {
                id: "im2480".into(),
                expected: value["expected"].clone(),
                config: value["config"].clone(),
            }
        }
        ("POST", "/api/calibration") => {
            let v: serde_json::Value = serde_json::from_slice(&body)?;
            Request::SaveCalibration {
                expected_revision: v["expected_revision"]
                    .as_u64()
                    .ok_or_else(|| io::Error::other("revision required"))?,
                map: serde_json::from_value(v["map"].clone())?,
            }
        }
        ("POST", "/api/plot") => {
            if services.mode == HostMode::Managed
                && !matches!(call(e,Request::Plugins),Ok(Reply::Plugins{plugins,..})if plugins.iter().any(|p|p.id=="charts"&&p.kind==PluginKind::BuiltinUi&&p.state=="running"))
            {
                let value = serde_json::json!({"result":"error","code":"module_disabled","message":"Графики выключены или их состояние неизвестно"});
                return respond(
                    s,
                    "200 OK",
                    "application/json; charset=utf-8",
                    &serde_json::to_vec(&value)?,
                );
            }
            let v: serde_json::Value = serde_json::from_slice(&body)?;
            Request::Plot {
                from_ms: v["from_ms"]
                    .as_i64()
                    .ok_or_else(|| io::Error::other("from_ms"))?,
                to_ms: v["to_ms"]
                    .as_i64()
                    .ok_or_else(|| io::Error::other("to_ms"))?,
                pixels: v["pixels"]
                    .as_u64()
                    .and_then(|n| u16::try_from(n).ok())
                    .ok_or_else(|| io::Error::other("pixels"))?,
                parameters: serde_json::from_value(v["parameters"].clone())?,
            }
        }
        ("POST", "/api/control") => {
            let v: serde_json::Value = serde_json::from_slice(&body)?;
            let id = v["id"].as_str().unwrap_or_default();
            if ![
                "im2480",
                "processor",
                "csv",
                "backup",
                "charts",
                "kern.ui-host",
            ]
            .contains(&id)
            {
                return respond(
                    s,
                    "403 Forbidden",
                    "text/plain",
                    b"package not controllable by UI host",
                );
            }
            let action = match v["action"].as_str() {
                Some("start") => PluginAction::Start,
                Some("stop") => PluginAction::Stop,
                Some("rescan") => PluginAction::Rescan,
                _ => return respond(s, "400 Bad Request", "text/plain", b"action"),
            };
            Request::PluginControl {
                id: id.into(),
                action,
            }
        }
        _ => return respond(s, "404 Not Found", "text/plain", b"not found"),
    };
    let response = call(e, request).unwrap_or_else(|v| Reply::error("connection", v.to_string()));
    respond(
        s,
        "200 OK",
        "application/json; charset=utf-8",
        &serde_json::to_vec(&response)?,
    )
}
fn run(mode: HostMode) -> io::Result<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    validate_options(
        &args,
        if mode == HostMode::Managed {
            &["--profile", "--session"]
        } else {
            &["--profile"]
        },
    )?;
    let session = if mode == HostMode::Managed {
        Some(
            args.windows(2)
                .find(|v| v[0] == "--session")
                .ok_or_else(|| io::Error::other("Managed ui-host requires supervisor --session"))?
                [1]
            .clone(),
        )
    } else {
        None
    };
    let profile = PathBuf::from(
        args.windows(2)
            .find(|v| v[0] == "--profile")
            .ok_or_else(|| io::Error::other("--profile required"))?[1]
            .clone(),
    );
    let lock = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(profile.join("ui-host.lock"))?;
    lock.try_lock()
        .map_err(|_| io::Error::other("UI host already running for this profile"))?;
    let legacy_lock = OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(profile.join("charts.lock"))?;
    legacy_lock.try_lock().map_err(|_| {
        io::Error::other("Legacy charts host already owns this profile; stop it before upgrade")
    })?;
    let endpoint = load_endpoint(&profile)?;
    let listener = TcpListener::bind("127.0.0.1:0")?;
    listener.set_nonblocking(true)?;
    let host = listener.local_addr()?.to_string();
    let key = token()?;
    let ui = serde_json::json!({"schema":1,"kind":"ui_host","url":format!("http://{host}/#access={key}"),"pid":std::process::id()});
    for name in ["ui-endpoint.json", "charts-endpoint.json"] {
        kern_backup::atomic_json(&profile.join(name), &ui, false)?;
    }
    let stop = Arc::new(AtomicBool::new(false));
    let input = stop.clone();
    thread::spawn(move || {
        for line in io::stdin().lines() {
            if line.ok().as_deref() == Some("stop") {
                input.store(true, Ordering::Release);
                break;
            }
        }
    });
    let tick = Arc::new(AtomicU64::new(0));
    if let Some(session) = session {
        let endpoint = endpoint.clone();
        let tick = tick.clone();
        let stopping = stop.clone();
        thread::spawn(move || {
            while !stopping.load(Ordering::Acquire) {
                if matches!(call(&endpoint,Request::UiHostPulse{session:session.clone(),tick:tick.load(Ordering::Acquire)}),Ok(Reply::Error{code,..})if matches!(code.as_str(),"session"|"headless"))
                {
                    stopping.store(true, Ordering::Release);
                    break;
                }
                for _ in 0..20 {
                    if stopping.load(Ordering::Acquire) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
        });
    }
    let mut workers: Vec<thread::JoinHandle<()>> = vec![];
    let services = Services::new(mode);
    while !stop.load(Ordering::Acquire) {
        tick.fetch_add(1, Ordering::AcqRel);
        workers.retain(|w| !w.is_finished());
        match listener.accept() {
            Ok((mut stream, _)) if workers.len() < 8 => {
                let e = endpoint.clone();
                let key = key.clone();
                let host = host.clone();
                let profile = profile.clone();
                let stopping = stop.clone();
                let services = services.clone();
                workers.push(thread::spawn(move || {
                    if let Err(error) =
                        handle(&mut stream, &e, &key, &host, &profile, &stopping, &services)
                    {
                        let _ = respond(
                            &mut stream,
                            "400 Bad Request",
                            "text/plain",
                            error.to_string().as_bytes(),
                        );
                    }
                }));
            }
            Ok((mut s, _)) => {
                if s.set_nonblocking(false).is_err() {
                    continue;
                }
                let _ = s.set_write_timeout(Some(Duration::from_millis(100)));
                let _ = respond(
                    &mut s,
                    "503 Service Unavailable",
                    "text/plain",
                    b"worker limit",
                );
            }
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(20))
            }
            Err(e) => return Err(e),
        }
    }
    for worker in workers {
        let _ = worker.join();
    }
    for name in ["ui-endpoint.json", "charts-endpoint.json"] {
        fs::remove_file(profile.join(name))?;
    }
    Ok(())
}
pub fn execute(mode: HostMode) -> std::process::ExitCode {
    match run(mode) {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("KERN UI host: {e}");
            std::process::ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn fragmented_request_on_nonblocking_accepted_socket() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let (ready_tx, ready_rx) = mpsc::channel();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            // Reproduce inherited Windows mode deterministically on every platform.
            stream.set_nonblocking(true).unwrap();
            ready_tx.send(()).unwrap();
            let endpoint = Endpoint {
                version: VERSION,
                address,
                token: String::new(),
                pid: 0,
            };
            handle(
                &mut stream,
                &endpoint,
                "test",
                &address.to_string(),
                std::path::Path::new("."),
                &AtomicBool::new(false),
                &Services::new(HostMode::StandaloneCharts),
            )
        });
        let mut client = TcpStream::connect(address).unwrap();
        client
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        ready_rx.recv_timeout(Duration::from_secs(2)).unwrap();
        thread::sleep(Duration::from_millis(50));
        let request = format!("GET / HTTP/1.1\r\nHost: {address}\r\n\r\n");
        let mut send_error = None;
        for fragment in request.as_bytes().chunks(7) {
            if let Err(error) = client.write_all(fragment) {
                send_error = Some(error);
                break;
            }
            thread::sleep(Duration::from_millis(5));
        }
        let mut response = Vec::new();
        let received = client.read_to_end(&mut response);
        assert!(server.join().unwrap().is_ok(), "fragmented request failed");
        assert!(send_error.is_none());
        received.unwrap();
        let split = response.windows(4).position(|b| b == b"\r\n\r\n").unwrap();
        assert!(response.starts_with(b"HTTP/1.1 200 OK\r\n"));
        assert_eq!(&response[split + 4..], HTML);
    }

    #[test]
    fn unauthenticated_post_receives_403_without_an_unread_body_reset() {
        for _ in 0..8 {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let address = listener.local_addr().unwrap();
            let server = thread::spawn(move || {
                let (mut s, _) = listener.accept().unwrap();
                let e = Endpoint {
                    version: VERSION,
                    address,
                    token: String::new(),
                    pid: 0,
                };
                handle(
                    &mut s,
                    &e,
                    "test",
                    &address.to_string(),
                    std::path::Path::new("."),
                    &AtomicBool::new(false),
                    &Services::new(HostMode::StandaloneCharts),
                )
                .unwrap();
            });
            let mut client = TcpStream::connect(address).unwrap();
            client
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let body = "x".repeat(4096);
            write!(client,"POST /api/im2480/command HTTP/1.1\r\nHost: {address}\r\nContent-Length: {}\r\n\r\n{body}",body.len()).unwrap();
            let mut response = String::new();
            client.read_to_string(&mut response).unwrap();
            server.join().unwrap();
            assert!(response.starts_with("HTTP/1.1 403 Forbidden\r\n"));
        }
    }
    #[test]
    fn plain_text_error_declares_utf8_and_preserves_bytes() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let message = "Ошибка соединения: повторите запрос";
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            respond(
                &mut stream,
                "400 Bad Request",
                "text/plain",
                message.as_bytes(),
            )
            .unwrap();
        });
        let mut client = TcpStream::connect(address).unwrap();
        client
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        let mut response = String::new();
        client.read_to_string(&mut response).unwrap();
        server.join().unwrap();
        assert!(response.contains("Content-Type: text/plain; charset=utf-8\r\n"));
        assert!(response.ends_with(message));
        assert!(response.contains(&format!("Content-Length: {}\r\n", message.len())));
    }
}
