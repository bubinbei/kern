//! Required web host supervision is independent of optional renderer state.
use kern_protocol::{PluginKind, PluginView, Reply, token};
use std::{
    collections::VecDeque,
    io::Write,
    path::{Path, PathBuf},
    process::Child,
    time::{Duration, Instant},
};
struct Lease {
    session: String,
    tick: u64,
    fresh: Instant,
    seen: bool,
}
impl Lease {
    fn new(session: String, now: Instant) -> Self {
        Self {
            session,
            tick: 0,
            fresh: now,
            seen: false,
        }
    }
    fn observe(&mut self, session: &str, tick: u64, now: Instant) -> bool {
        if session != self.session {
            return false;
        }
        if tick > self.tick {
            self.tick = tick;
            self.fresh = now;
            self.seen = true;
        }
        true
    }
}
pub(super) struct RequiredUi {
    exe: PathBuf,
    child: Option<Child>,
    lease: Lease,
    attempts: VecDeque<Instant>,
    retry_at: Instant,
    latched: bool,
    detail: String,
}
impl RequiredUi {
    pub fn new(exe: PathBuf) -> Self {
        let now = Instant::now();
        Self {
            exe,
            child: None,
            lease: Lease::new(String::new(), now),
            attempts: VecDeque::new(),
            retry_at: now,
            latched: false,
            detail: String::new(),
        }
    }
    pub fn tick(&mut self, profile: &Path) {
        let now = Instant::now();
        if let Some(child) = self.child.as_mut() {
            let result = child.try_wait();
            let stale = now.duration_since(self.lease.fresh) > Duration::from_secs(10);
            if !matches!(result, Ok(None)) || stale {
                if stale || result.is_err() {
                    super::kill_owned(child);
                }
                self.detail = if stale {
                    "UI host progress expired; raw acquisition/writers are unchanged".into()
                } else {
                    format!("UI host exited: {result:?}")
                };
                self.child = None;
                self.retry_at = now + Duration::from_secs(1);
                self.lease.seen = false;
            }
        }
        while self
            .attempts
            .front()
            .is_some_and(|t| now.duration_since(*t) > Duration::from_secs(60))
        {
            self.attempts.pop_front();
        }
        if self.child.is_none() && !self.latched && now >= self.retry_at {
            if self.attempts.len() >= 3 {
                self.latched = true;
                self.detail="UI host safe mode: 3 launches in 60 s; use the native shell to retry; raw continues".into();
                return;
            }
            self.attempts.push_back(now);
            let result = (|| {
                let session = token()?;
                let child = super::spawn(
                    &self.exe,
                    &["--session".into(), session.clone()],
                    profile,
                    self.exe
                        .parent()
                        .ok_or_else(|| std::io::Error::other("UI host folder missing"))?,
                )?;
                Ok::<_, std::io::Error>((session, child))
            })();
            match result {
                Ok((session, child)) => {
                    self.child = Some(child);
                    self.lease = Lease::new(session, now);
                }
                Err(e) => {
                    self.detail = e.to_string();
                    self.retry_at = now + Duration::from_secs(1);
                }
            }
        }
    }
    pub fn pulse(&mut self, session: &str, tick: u64) -> Reply {
        if self.child.is_some() && self.lease.observe(session, tick, Instant::now()) {
            if self.lease.seen {
                self.detail.clear();
            }
            Reply::Accepted
        } else {
            Reply::error("session", "Invalid UI-host supervisor session")
        }
    }
    pub fn retry(&mut self) {
        if self.child.is_none() {
            self.latched = false;
            self.attempts.clear();
            self.retry_at = Instant::now();
        }
    }
    pub fn view(&self) -> PluginView {
        PluginView {
            id: "kern.ui-host".into(),
            name: "Интерфейс KERN".into(),
            version: env!("CARGO_PKG_VERSION").into(),
            state: if self.latched {
                "failed"
            } else if self.child.is_some() && self.lease.seen {
                "running"
            } else {
                "starting"
            }
            .into(),
            pid: self.child.as_ref().map(Child::id),
            required: true,
            detail: self.detail.clone(),
            kind: PluginKind::System,
        }
    }
    pub fn shutdown(&mut self) {
        if let Some(mut child) = self.child.take() {
            if let Some(input) = child.stdin.as_mut() {
                let _ = input.write_all(b"stop\n");
            }
            let end = Instant::now() + Duration::from_secs(2);
            while matches!(child.try_wait(), Ok(None)) && Instant::now() < end {
                std::thread::sleep(Duration::from_millis(25));
            }
            if !matches!(child.try_wait(), Ok(Some(_))) {
                super::kill_owned(&mut child);
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repeated_pulses_do_not_hide_a_stalled_loop() {
        let t = Instant::now();
        let mut lease = Lease::new("owned".into(), t);
        assert!(lease.observe("owned", 1, t));
        assert!(lease.observe("owned", 1, t + Duration::from_secs(8)));
        assert_eq!(lease.fresh, t);
        assert!(!lease.observe("previous", 9, t + Duration::from_secs(9)));
        assert!(lease.observe("owned", 2, t + Duration::from_secs(9)));
        assert_eq!(lease.fresh, t + Duration::from_secs(9));
    }
}
