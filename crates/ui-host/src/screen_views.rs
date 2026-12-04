//! Profile-local display documents. Source names are labels, never filesystem paths.
use super::profile_files;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{collections::BTreeMap, io, path::Path};

#[derive(Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Library {
    revision: u64,
    views: BTreeMap<String, String>,
    selected: String,
    seconds: Option<u32>,
    bindings: BTreeMap<String, String>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    layouts: BTreeMap<String, Vec<Track>>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Track {
    kind: String,
    width: f64,
    rows: Vec<Curve>,
    auto: bool,
    log: bool,
    numbers: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Curve {
    name: String,
    label: String,
    unit: String,
    key: String,
    id: Option<String>,
    min: f64,
    max: f64,
    pen: u8,
    color: String,
    dash: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    height: Option<u8>,
    #[serde(default)]
    value_color: bool,
    #[serde(default)]
    name_color: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    digits: Option<u8>,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
enum Action {
    Import {
        name: String,
        text: String,
    },
    Select {
        name: String,
        seconds: u32,
    },
    Bind {
        key: String,
        id: String,
    },
    Layout {
        name: String,
        columns: Option<Vec<Track>>,
    },
}
#[derive(Deserialize)]
struct Edit {
    revision: u64,
    #[serde(flatten)]
    action: Action,
}

fn invalid() -> io::Error {
    io::Error::other("Некорректные настройки экрана или превышен лимит")
}

fn validate_layout(columns: &[Track]) -> io::Result<()> {
    if columns.is_empty() || columns.len() > 32 {
        return Err(invalid());
    }
    for track in columns {
        if !matches!(
            track.kind.as_str(),
            "time" | "depth" | "notes" | "gas" | "curves"
        ) || !(0.000001..=100.0).contains(&track.width)
            || track.rows.len() > 64
            || (track.kind != "curves" && !track.rows.is_empty())
        {
            return Err(invalid());
        }
        for row in &track.rows {
            if [&row.name, &row.label, &row.unit, &row.key]
                .iter()
                .any(|s| s.len() > 384 || s.chars().any(char::is_control))
                || row.id.as_deref().is_some_and(|id| !profile_files::id(id))
                || !row.min.is_finite()
                || !row.max.is_finite()
                || !(1..=4).contains(&row.pen)
                || row.dash > 4
                || row
                    .height
                    .is_some_and(|height| !(10..=76).contains(&height))
                || row.digits.is_some_and(|digits| digits > 6)
                || row.color.len() != 7
                || !row.color.starts_with('#')
                || !row.color.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
            {
                return Err(invalid());
            }
        }
    }
    Ok(())
}

pub(super) fn handle(profile: &Path, body: Option<&[u8]>) -> io::Result<Value> {
    let path = profile.join("log-chart-views.json");
    let _guard = body
        .map(|_| profile_files::lock(profile, "log-chart-views.lock"))
        .transpose()?;
    let mut library: Library = match profile_files::read(&path, 1024 * 1024) {
        Ok(v) => serde_json::from_value(v)?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => Library::default(),
        Err(e) => return Err(e),
    };
    if let Some(body) = body {
        let edit: Edit = serde_json::from_slice(body)?;
        if edit.revision != library.revision {
            return Err(profile_files::conflict());
        }
        match edit.action {
            Action::Import { name, text } => {
                if name.is_empty()
                    || name.len() > 384
                    || name.chars().any(char::is_control)
                    || text.len() > 32 * 1024
                    || text.contains('\0')
                    || (!library.views.contains_key(&name) && library.views.len() >= 64)
                {
                    return Err(invalid());
                }
                if library.views.get(&name) != Some(&text) {
                    library.layouts.remove(&name);
                }
                library.views.insert(name.clone(), text);
                library.selected = name;
            }
            Action::Select { name, seconds } => {
                if (!name.is_empty() && !library.views.contains_key(&name))
                    || !(30..=86400).contains(&seconds)
                {
                    return Err(invalid());
                }
                library.selected = name;
                library.seconds = Some(seconds);
            }
            Action::Layout { name, columns } => {
                if !name.is_empty() && !library.views.contains_key(&name) {
                    return Err(invalid());
                }
                if let Some(columns) = columns {
                    validate_layout(&columns)?;
                    library.layouts.insert(name, columns);
                } else {
                    library.layouts.remove(&name);
                }
            }
            Action::Bind { key, id } => {
                if key.is_empty() || key.len() > 512 || (!id.is_empty() && !profile_files::id(&id))
                {
                    return Err(invalid());
                }
                if id.is_empty() {
                    library.bindings.remove(&key);
                } else {
                    library.bindings.insert(key, id);
                }
                if library.bindings.len() > 512 {
                    return Err(invalid());
                }
            }
        }
        library.revision = library.revision.checked_add(1).ok_or_else(invalid)?;
        let value = serde_json::to_value(&library)?;
        if serde_json::to_vec_pretty(&value)?.len() > 1000 * 1024 {
            return Err(invalid());
        }
        profile_files::write(&path, &value)?;
    }
    Ok(json!({"result":"screen_views","library":library}))
}
