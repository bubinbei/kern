//! Profile-owned annotations. New anchors are verified against committed plot data.
use crate::profile_files as files;
use kern_protocol::*;
use serde_json::{Value as Json, json};
use std::{
    collections::BTreeSet,
    io,
    path::Path,
    time::{Duration, Instant},
};
const LIMIT: usize = 32 * 1024;

#[derive(Debug, PartialEq)]
pub struct Anchor {
    pub parameter: String,
    pub raw: String,
    pub time: i64,
    pub value: f64,
}
fn invalid() -> io::Error {
    io::Error::other("Invalid chart annotations")
}
fn anchors(value: &Json) -> io::Result<Vec<Anchor>> {
    let values = value
        .as_array()
        .filter(|v| v.len() <= 80)
        .ok_or_else(invalid)?;
    let mut seen = BTreeSet::new();
    let mut result = Vec::new();
    for v in values {
        if !files::fields(v, &["id", "raw", "t", "value"]) {
            return Err(invalid());
        }
        let id = v["id"]
            .as_str()
            .filter(|s| files::id(s))
            .ok_or_else(invalid)?;
        let raw = v["raw"].as_str().ok_or_else(invalid)?;
        let number = raw.parse::<u64>().map_err(|_| invalid())?;
        if number == 0 || number.to_string() != raw || !seen.insert((id, raw)) {
            return Err(invalid());
        }
        let time = v["t"]
            .as_i64()
            .filter(|t| (0..=253_402_300_799_999).contains(t))
            .ok_or_else(invalid)?;
        let value = v["value"]
            .as_f64()
            .filter(|v| v.is_finite())
            .ok_or_else(invalid)?;
        result.push(Anchor {
            parameter: id.into(),
            raw: raw.into(),
            time,
            value,
        });
    }
    Ok(result)
}
fn identity(profile: &Path) -> io::Result<String> {
    std::fs::create_dir_all(profile)?;
    // Reuse the existing stable identity. Never derive it from a PID, URL or port.
    let settings = kern_backup::read_settings(profile)?;
    if !settings.profile_id.is_empty() {
        return Ok(settings.profile_id);
    }
    Ok(kern_backup::ensure_settings(profile)?.profile_id)
}
fn load(profile: &Path, id: &str) -> io::Result<Json> {
    let path = profile.join("chart-annotations.json");
    let v = if path.exists() {
        files::read(&path, LIMIT)?
    } else {
        json!({"version":1,"revision":0,"profile_id":id,"legacy_imported":false,"flags":[]})
    };
    if !files::fields(
        &v,
        &[
            "version",
            "revision",
            "profile_id",
            "legacy_imported",
            "flags",
        ],
    ) || v["version"] != 1
        || v["profile_id"] != id
        || v["revision"].as_u64().is_none()
        || !v["legacy_imported"].is_boolean()
    {
        return Err(invalid());
    }
    anchors(&v["flags"])?;
    Ok(v)
}
fn reply(v: &Json) -> Json {
    json!({"result":"chart_annotations","revision":v["revision"],"profile_id":v["profile_id"],"legacy_imported":v["legacy_imported"],"flags":v["flags"]})
}
pub fn get(profile: &Path) -> io::Result<Json> {
    let id = identity(profile)?;
    load(profile, &id).map(|v| reply(&v))
}
pub fn save(profile: &Path, endpoint: &Endpoint, body: &[u8]) -> io::Result<Json> {
    save_checked(profile, body, |anchor| {
        let response = call(
            endpoint,
            Request::Plot {
                from_ms: anchor.time.saturating_sub(1),
                to_ms: anchor.time + 1,
                pixels: 1024,
                parameters: vec![anchor.parameter.clone()],
            },
        )?;
        match response {
            Reply::Plot {
                series,
                truncated: false,
            } if series.iter().any(|s| {
                s.id == anchor.parameter
                    && s.points.iter().any(|(t, v, raw)| {
                        *t == anchor.time && *v == Some(anchor.value) && raw == &anchor.raw
                    })
            }) =>
            {
                Ok(())
            }
            _ => Err(io::Error::other(
                "Флажок не подтверждён исходными данными текущего профиля",
            )),
        }
    })
}
fn save_checked(
    profile: &Path,
    body: &[u8],
    mut verify: impl FnMut(&Anchor) -> io::Result<()>,
) -> io::Result<Json> {
    if body.len() > LIMIT {
        return Err(invalid());
    }
    let request: Json = serde_json::from_slice(body)?;
    if !files::fields(
        &request,
        &["expected_revision", "profile_id", "flags", "import_legacy"],
    ) || !request["import_legacy"].is_boolean()
    {
        return Err(invalid());
    }
    let next = anchors(&request["flags"])?;
    let id = identity(profile)?;
    if request["profile_id"] != id {
        return Err(io::Error::other("Annotation profile identity mismatch"));
    }
    let _lock = files::lock(profile, "chart-annotations.lock")?;
    let mut v = load(profile, &id)?;
    let revision = v["revision"].as_u64().ok_or_else(invalid)?;
    if request["expected_revision"].as_u64() != Some(revision) {
        return Err(files::conflict());
    }
    if request["import_legacy"] == true && v["legacy_imported"] == true {
        return Err(io::Error::other("Legacy flags have already been imported"));
    }
    let old = anchors(&v["flags"])?;
    let started = Instant::now();
    for anchor in &next {
        if !old.contains(anchor) {
            if started.elapsed() > Duration::from_secs(2) {
                return Err(io::Error::other(
                    "Annotation validation time limit; nothing saved",
                ));
            }
            verify(anchor)?;
        }
    }
    v["revision"] = json!(revision.checked_add(1).ok_or_else(invalid)?);
    v["flags"] = request["flags"].clone();
    if request["import_legacy"] == true {
        v["legacy_imported"] = json!(true);
    }
    files::write(&profile.join("chart-annotations.json"), &v)?;
    Ok(reply(&v))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn profile() -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("annotations-{}", token().unwrap()))
    }
    #[test]
    fn profile_revision_validation_corruption_and_legacy_source_are_explicit() {
        let p = profile();
        let initial = get(&p).unwrap();
        let flag =
            json!({"id":"weight","raw":"18446744073709551615","t":1700000000000_i64,"value":1.25});
        let mut request = json!({"expected_revision":0,"profile_id":initial["profile_id"],"import_legacy":true,"flags":[flag]});
        let saved = save_checked(&p, &serde_json::to_vec(&request).unwrap(), |a| {
            assert_eq!(a.raw.parse::<u64>().unwrap(), u64::MAX);
            Ok(())
        })
        .unwrap();
        assert_eq!(saved["revision"], 1);
        assert_eq!(get(&p).unwrap(), saved);
        assert_eq!(
            kern_backup::read_settings(&p).unwrap().profile_id,
            initial["profile_id"]
        );
        let path = p.join("chart-annotations.json");
        let original = std::fs::read(&path).unwrap();
        assert!(save_checked(&p, &serde_json::to_vec(&request).unwrap(), |_| Ok(())).is_err());
        request["expected_revision"] = json!(1);
        request["import_legacy"] = json!(false);
        request["flags"][0]["value"] = json!(2.);
        assert!(
            save_checked(&p, &serde_json::to_vec(&request).unwrap(), |_| Err(
                invalid()
            ))
            .is_err()
        );
        assert_eq!(std::fs::read(&path).unwrap(), original);
        request["profile_id"] = json!("another-profile");
        assert!(save_checked(&p, &serde_json::to_vec(&request).unwrap(), |_| Ok(())).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), original);
        request["profile_id"] = initial["profile_id"].clone();
        request["flags"] = json!([]);
        save_checked(&p, &serde_json::to_vec(&request).unwrap(), |_| {
            panic!("Delete must not revalidate old history")
        })
        .unwrap();
        let mut unknown = get(&p).unwrap();
        unknown.as_object_mut().unwrap().remove("result");
        unknown["version"] = json!(999);
        std::fs::write(&path, serde_json::to_vec(&unknown).unwrap()).unwrap();
        let original = std::fs::read(&path).unwrap();
        assert!(get(&p).is_err());
        assert!(save_checked(&p, &serde_json::to_vec(&request).unwrap(), |_| Ok(())).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), original);
        std::fs::write(&path, b"{broken").unwrap();
        assert!(get(&p).is_err());
        assert!(save_checked(&p, &serde_json::to_vec(&request).unwrap(), |_| Ok(())).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"{broken");
    }
    #[test]
    fn limits_and_exact_anchor_types_do_not_truncate_or_round() {
        let flag = json!({"id":"weight","raw":"9007199254740993","t":1,"value":0});
        assert_eq!(
            anchors(&json!([flag.clone()])).unwrap()[0].raw,
            "9007199254740993"
        );
        let mut eighty: Vec<_> = (0..80)
            .map(|i| {
                let mut item = flag.clone();
                item["raw"] = json!((i + 1).to_string());
                item
            })
            .collect();
        assert_eq!(anchors(&json!(eighty)).unwrap().len(), 80);
        eighty.push(flag.clone());
        assert!(anchors(&json!(eighty)).is_err());
        for raw in [
            json!(1),
            json!("01"),
            json!("0"),
            json!("18446744073709551616"),
        ] {
            let mut v = flag.clone();
            v["raw"] = raw;
            assert!(anchors(&json!([v])).is_err());
        }
        assert!(anchors(&json!([flag.clone(), flag])).is_err());
    }
}
