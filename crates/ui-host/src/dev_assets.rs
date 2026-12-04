//! Optional source-backed UI. Only the same named assets shipped by this host are served.
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::io;
use std::path::{Path, PathBuf};

pub(super) struct Asset {
    pub route: &'static str,
    pub kind: &'static str,
    file: &'static str,
    pub embedded: &'static [u8],
}

macro_rules! asset {
    ($route:literal, $kind:literal, $file:literal) => {
        Asset {
            route: $route,
            kind: $kind,
            file: $file,
            embedded: include_bytes!(concat!("../../../", $file)),
        }
    };
}

pub(super) static ASSETS: &[Asset] = &[
    asset!(
        "/",
        "text/html; charset=utf-8",
        "crates/ui-host/web/index.html"
    ),
    asset!(
        "/screen-layout.js",
        "text/javascript; charset=utf-8",
        "crates/charts/web/screen-layout.js"
    ),
    asset!(
        "/log-charts.js",
        "text/javascript; charset=utf-8",
        "crates/charts/web/log-charts.js"
    ),
    asset!(
        "/log-charts.css",
        "text/css",
        "crates/charts/web/log-charts.css"
    ),
    asset!(
        "/app.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/app.js"
    ),
    asset!(
        "/ui-registry.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/ui-registry.js"
    ),
    asset!(
        "/app-files.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/app-files.js"
    ),
    asset!(
        "/app-health.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/app-health.js"
    ),
    asset!(
        "/im2480.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/im2480.js"
    ),
    asset!(
        "/parameter-settings.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/parameter-settings.js"
    ),
    asset!(
        "/parameter-catalog.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/parameter-catalog.js"
    ),
    asset!(
        "/app-settings.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/app-settings.js"
    ),
    asset!(
        "/parameter-library.js",
        "text/javascript; charset=utf-8",
        "crates/ui-host/web/parameter-library.js"
    ),
    asset!(
        "/app-workspace.js",
        "text/javascript; charset=utf-8",
        "crates/charts/web/app-workspace.js"
    ),
    asset!(
        "/chart-renderer.js",
        "text/javascript; charset=utf-8",
        "crates/charts/web/chart-renderer.js"
    ),
    asset!(
        "/chart-settings.js",
        "text/javascript; charset=utf-8",
        "crates/charts/web/chart-settings.js"
    ),
    asset!("/app.css", "text/css", "crates/ui-host/web/app.css"),
    asset!("/chart.css", "text/css", "crates/charts/web/chart.css"),
    asset!(
        "/uplot.js",
        "text/javascript",
        "third_party/uplot-1.6.32/uPlot.iife.min.js"
    ),
    asset!(
        "/uplot.css",
        "text/css",
        "third_party/uplot-1.6.32/uPlot.min.css"
    ),
];

pub(super) fn root() -> io::Result<Option<PathBuf>> {
    std::env::var_os("KERN_DEV_ROOT")
        .map(|root| {
            let root = PathBuf::from(root).canonicalize()?;
            for asset in ASSETS {
                fs::metadata(root.join(asset.file))?;
            }
            Ok(root)
        })
        .transpose()
}

pub(super) fn revision(root: &Path) -> io::Result<String> {
    let mut hash = DefaultHasher::new();
    for file in ASSETS
        .iter()
        .map(|asset| asset.file)
        .chain(["crates/ui-host/web/kern-dev.js"])
    {
        let info = fs::metadata(root.join(file))?;
        info.modified()?.hash(&mut hash);
        info.len().hash(&mut hash);
    }
    Ok(format!("{:016x}", hash.finish()))
}

pub(super) fn read(root: &Path, asset: &Asset) -> io::Result<Vec<u8>> {
    if asset.route == "/" {
        let version = revision(root)?;
        let html = fs::read_to_string(root.join(asset.file))?;
        let tag = format!(
            r#"<script defer data-version="{version}" src="/kern-dev.js"></script></head>"#
        );
        return Ok(html.replacen("</head>", &tag, 1).into_bytes());
    }
    fs::read(root.join(asset.file))
}
