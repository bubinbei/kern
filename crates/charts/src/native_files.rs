//! Bounded, owned helper. OS calls remain in kern-shell, never in engine/core.
use serde_json::{Value, json};
use std::{
    io::{self, Read, Write},
    process::{Command, Stdio},
    time::{Duration, Instant},
};
pub fn call(value: &Value) -> io::Result<Value> {
    let exe = std::env::current_exe()?;
    let folder = exe
        .parent()
        .ok_or_else(|| io::Error::other("Missing executable folder"))?;
    let mut shell = folder.join("kern-shell.exe");
    if !shell.exists() {
        shell = folder.join("../../kern-shell.exe");
    }
    let mut command = Command::new(shell);
    command
        .args(["--storage-helper", "1"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW; Explorer itself is visible on explicit action.
    }
    let mut child = command.spawn()?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| io::Error::other("Missing helper output"))?;
    let reader = std::thread::spawn(move || -> io::Result<Vec<u8>> {
        let mut data = vec![];
        stdout.take(64 * 1024 + 1).read_to_end(&mut data)?;
        Ok(data)
    });
    let result = (|| {
        let bytes = serde_json::to_vec(value)?;
        if bytes.len() > 64 * 1024 {
            return Err(io::Error::other("Native request limit"));
        }
        child
            .stdin
            .take()
            .ok_or_else(|| io::Error::other("Missing helper input"))?
            .write_all(&bytes)?;
        let start = Instant::now();
        loop {
            if child.try_wait()?.is_some() {
                break;
            }
            if start.elapsed() > Duration::from_secs(2) {
                return Err(io::Error::other("Native file helper timed out"));
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        let data = reader
            .join()
            .map_err(|_| io::Error::other("Helper reader failed"))??;
        if data.len() > 64 * 1024 {
            return Err(io::Error::other("Native response limit"));
        }
        let reply: Value = serde_json::from_slice(&data)?;
        if let Some(error) = reply["error"].as_str() {
            return Err(io::Error::other(error.to_owned()));
        }
        Ok(reply)
    })();
    if result.is_err() {
        let _ = child.kill();
    }
    let _ = child.wait();
    result
}
pub fn probe(paths: &[String]) -> Value {
    call(&json!({"operation":"probe","paths":paths}))
        .unwrap_or_else(|e| json!({"error":e.to_string()}))
}
