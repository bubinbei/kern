//! Appearance and chart workspace share one document, with independent revisions.
use crate::profile_files as files;
use serde_json::{Value, json};
use std::{io, path::Path};
const LIMIT: usize = 64 * 1024;

fn defaults() -> Value {
    json!({"version":2,"revision":0,"charts":{"tile_left":0,"tile_right":35,"tile_overall":100},"workspace_revision":0,"workspace":null})
}
fn invalid() -> io::Error {
    io::Error::other("Invalid presentation settings")
}
fn validate_charts(value: &Value) -> io::Result<()> {
    let fields = ["tile_left", "tile_right", "tile_overall"];
    if !files::fields(value, &fields)
        || fields
            .iter()
            .any(|k| value[k].as_u64().is_none_or(|n| n > 100))
    {
        return Err(invalid());
    }
    Ok(())
}
fn workspace_valid(v: &Value) -> bool {
    if !files::fields(
        v,
        &[
            "interval_seconds",
            "auto_scale",
            "values_mode",
            "active_layout",
            "layouts",
        ],
    ) || !matches!(
        v["interval_seconds"].as_u64(),
        Some(30 | 60 | 300 | 600 | 900 | 1800 | 3600 | 14400 | 43200)
    ) || !v["auto_scale"].is_boolean()
        || !matches!(
            v["values_mode"].as_str(),
            Some("normal" | "compact" | "hidden")
        )
    {
        return false;
    }
    let Some(layouts) = v["layouts"]
        .as_array()
        .filter(|a| (1..=16).contains(&a.len()))
    else {
        return false;
    };
    let mut ids = std::collections::BTreeSet::new();
    for layout in layouts {
        if !files::fields(layout, &["id", "name", "tracks"])
            || layout["id"]
                .as_str()
                .is_none_or(|id| !files::id(id) || !ids.insert(id))
            || layout["name"]
                .as_str()
                .is_none_or(|s| s.is_empty() || s.len() > 128 || s.chars().any(char::is_control))
        {
            return false;
        }
        let Some(tracks) = layout["tracks"].as_array().filter(|a| a.len() <= 6) else {
            return false;
        };
        let mut track_ids = std::collections::BTreeSet::new();
        let mut curves = 0;
        for track in tracks {
            if !files::fields(track, &["id", "parameters", "width_weight"])
                || track["id"]
                    .as_str()
                    .is_none_or(|id| !files::id(id) || !track_ids.insert(id))
                || track["width_weight"]
                    .as_f64()
                    .is_none_or(|n| !n.is_finite() || n <= 0. || n > 1_000_000.)
            {
                return false;
            }
            let Some(parameters) = track["parameters"]
                .as_array()
                .filter(|a| !a.is_empty() && a.len() <= 8)
            else {
                return false;
            };
            let mut pids = std::collections::BTreeSet::new();
            if parameters.iter().any(|p| {
                p.as_str()
                    .is_none_or(|id| !files::id(id) || !pids.insert(id))
            }) {
                return false;
            }
            curves += parameters.len();
        }
        if curves > 8 {
            return false;
        }
    }
    v["active_layout"]
        .as_str()
        .is_some_and(|id| ids.contains(id))
}
fn load(profile: &Path) -> io::Result<Value> {
    let file = profile.join("presentation-settings.json");
    let mut v = if file.exists() {
        files::read(&file, LIMIT)?
    } else {
        defaults()
    };
    if v["version"] == 1 && files::fields(&v, &["version", "revision", "charts"]) {
        validate_charts(&v["charts"])?;
        v["version"] = json!(2);
        v["workspace_revision"] = json!(0);
        v["workspace"] = Value::Null;
    }
    if v["version"] != 2
        || !files::fields(
            &v,
            &[
                "version",
                "revision",
                "charts",
                "workspace_revision",
                "workspace",
            ],
        )
        || v["revision"].as_u64().is_none()
        || v["workspace_revision"].as_u64().is_none()
        || (!v["workspace"].is_null() && !workspace_valid(&v["workspace"]))
    {
        return Err(invalid());
    }
    validate_charts(&v["charts"])?;
    Ok(v)
}
fn reply(v: &Value) -> Value {
    json!({"result":"presentation_settings","revision":v["revision"],"charts":v["charts"]})
}
fn workspace_reply(v: &Value) -> Value {
    json!({"result":"chart_workspace","revision":v["workspace_revision"],"workspace":v["workspace"]})
}
pub fn get(profile: &Path) -> io::Result<Value> {
    load(profile).map(|v| reply(&v))
}
pub fn get_workspace(profile: &Path) -> io::Result<Value> {
    load(profile).map(|v| workspace_reply(&v))
}
pub fn save(profile: &Path, body: &[u8]) -> io::Result<Value> {
    update(profile, body, false)
}
pub fn save_workspace(profile: &Path, body: &[u8]) -> io::Result<Value> {
    update(profile, body, true)
}
fn update(profile: &Path, body: &[u8], workspace: bool) -> io::Result<Value> {
    if body.len() > LIMIT {
        return Err(invalid());
    }
    let request: Value = serde_json::from_slice(body)?;
    let field = if workspace { "workspace" } else { "charts" };
    let revision_field = if workspace {
        "workspace_revision"
    } else {
        "revision"
    };
    if !files::fields(&request, &["expected_revision", field]) {
        return Err(invalid());
    }
    if workspace {
        if !workspace_valid(&request[field]) {
            return Err(invalid());
        }
    } else {
        validate_charts(&request[field])?;
    }
    let expected = request["expected_revision"].as_u64().ok_or_else(invalid)?;
    let _lock = files::lock(profile, "presentation-settings.lock")?;
    let mut v = load(profile)?;
    let revision = v[revision_field].as_u64().ok_or_else(invalid)?;
    if expected != revision {
        return Err(files::conflict());
    }
    v[revision_field] = json!(revision.checked_add(1).ok_or_else(invalid)?);
    v[field] = request[field].clone();
    // The atomic writer appends one newline; files we create must pass the read bound.
    if serde_json::to_vec(&v)?.len() + 1 > LIMIT {
        return Err(invalid());
    }
    files::write(&profile.join("presentation-settings.json"), &v)?;
    Ok(if workspace {
        workspace_reply(&v)
    } else {
        reply(&v)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    fn workspace() -> Value {
        json!({"interval_seconds":600,"auto_scale":false,"values_mode":"compact","active_layout":"default","layouts":[{"id":"default","name":"Working","tracks":[{"id":"track-1","parameters":["missing-parameter","weight"],"width_weight":1.5}]}]})
    }
    #[test]
    fn migration_and_scoped_revisions_preserve_other_scopes_and_invalid_originals() {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("workspace-{}", kern_protocol::token().unwrap()));
        fs::create_dir_all(&p).unwrap();
        let file = p.join("presentation-settings.json");
        let legacy = json!({"version":1,"revision":8,"charts":{"tile_left":17,"tile_right":83,"tile_overall":51}});
        fs::write(&file, serde_json::to_vec(&legacy).unwrap()).unwrap();
        let before = fs::read(&file).unwrap();
        assert!(get_workspace(&p).unwrap()["workspace"].is_null());
        assert_eq!(fs::read(&file).unwrap(), before);
        save_workspace(
            &p,
            &serde_json::to_vec(&json!({"expected_revision":0,"workspace":workspace()})).unwrap(),
        )
        .unwrap();
        assert_eq!(get(&p).unwrap()["charts"], legacy["charts"]);
        assert_eq!(get(&p).unwrap()["revision"], 8);
        let appearance = json!({"expected_revision":8,"charts":{"tile_left":5,"tile_right":20,"tile_overall":99}});
        save(&p, &serde_json::to_vec(&appearance).unwrap()).unwrap();
        assert_eq!(get_workspace(&p).unwrap()["workspace"], workspace());
        assert_eq!(get_workspace(&p).unwrap()["revision"], 1);
        assert!(
            save_workspace(
                &p,
                &serde_json::to_vec(&json!({"expected_revision":0,"workspace":workspace()}))
                    .unwrap()
            )
            .is_err()
        );
        let _lock = files::lock(&p, "presentation-settings.lock").unwrap();
        assert_eq!(
            save(&p, &serde_json::to_vec(&appearance).unwrap())
                .unwrap_err()
                .kind(),
            io::ErrorKind::WouldBlock
        );
        drop(_lock);
        let unknown = json!({"version":999,"revision":0,"charts":legacy["charts"]});
        fs::write(&file, serde_json::to_vec(&unknown).unwrap()).unwrap();
        let bytes = fs::read(&file).unwrap();
        assert!(
            save_workspace(
                &p,
                &serde_json::to_vec(&json!({"expected_revision":0,"workspace":workspace()}))
                    .unwrap()
            )
            .is_err()
        );
        assert_eq!(fs::read(&file).unwrap(), bytes);
    }
    #[test]
    fn workspace_bounds_keep_unknown_bindings_and_refuse_silent_truncation() {
        let w = workspace();
        assert!(workspace_valid(&w));
        for field in [
            "interval_seconds",
            "auto_scale",
            "values_mode",
            "active_layout",
        ] {
            let mut bad = w.clone();
            bad[field] = json!("wrong");
            assert!(!workspace_valid(&bad));
        }
        let mut bad = w.clone();
        bad["layouts"][0]["tracks"][0]["parameters"] = json!(["same", "same"]);
        assert!(!workspace_valid(&bad));
        bad = w.clone();
        bad["layouts"] = json!(vec![w["layouts"][0].clone(); 17]);
        assert!(!workspace_valid(&bad));
        bad = w.clone();
        bad["layouts"][0]["tracks"][0]["width_weight"] = json!(0);
        assert!(!workspace_valid(&bad));
        bad = w.clone();
        bad["layouts"][0]["tracks"] = json!([]);
        assert!(workspace_valid(&bad));
    }
    #[test]
    fn preferences_persist_validate_and_refuse_stale_or_corrupt_overwrites() {
        let profile = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("appearance-{}", kern_protocol::token().unwrap()));
        assert_eq!(get(&profile).unwrap()["charts"], defaults()["charts"]);
        let request = json!({"expected_revision":0,"charts":{"tile_left":70,"tile_right":10,"tile_overall":50}});
        let saved = save(&profile, &serde_json::to_vec(&request).unwrap()).unwrap();
        assert_eq!(saved["revision"], 1);
        assert_eq!(get(&profile).unwrap(), saved);
        let file = profile.join("presentation-settings.json");
        let original = fs::read(&file).unwrap();
        assert!(save(&profile, &serde_json::to_vec(&request).unwrap()).is_err());
        for bad in [
            json!({"tile_left":101,"tile_right":0,"tile_overall":50}),
            json!({"tile_left":-1,"tile_right":0,"tile_overall":50}),
            json!({"tile_left":0.5,"tile_right":0,"tile_overall":50}),
            json!({"tile_left":0,"tile_right":0,"tile_overall":50,"unknown":0}),
        ] {
            assert!(
                save(
                    &profile,
                    &serde_json::to_vec(&json!({"expected_revision":1,"charts":bad})).unwrap()
                )
                .is_err()
            );
        }
        assert_eq!(fs::read(&file).unwrap(), original);
        fs::write(&file, b"{broken").unwrap();
        assert!(get(&profile).is_err());
        assert!(save(&profile, &serde_json::to_vec(&request).unwrap()).is_err());
        assert_eq!(fs::read(&file).unwrap(), b"{broken");
    }
}
