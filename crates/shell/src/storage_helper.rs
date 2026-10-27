//! Safe input/type validation shared by the native helper and unit tests.
use std::{
    fs, io,
    path::{Component, Path, PathBuf},
};
pub fn checked(path: &Path) -> io::Result<PathBuf> {
    if !path.is_absolute()
        || path.components().any(|c| matches!(c, Component::ParentDir))
        || path
            .as_os_str()
            .to_string_lossy()
            .chars()
            .any(char::is_control)
    {
        return Err(io::Error::other("Expected an absolute filesystem path"));
    }
    for p in path.ancestors() {
        let m = fs::symlink_metadata(p)?;
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes() & 0x400 != 0 {
                return Err(io::Error::other("Reparse point is not allowed"));
            }
        }
        if m.is_symlink() {
            return Err(io::Error::other("Symbolic link is not allowed"));
        }
    }
    fs::canonicalize(path)
}
pub fn target(path: &Path, operation: &str) -> io::Result<PathBuf> {
    let path = checked(path)?;
    let m = fs::metadata(&path)?;
    match operation {
        "open_folder" if m.is_dir() => Ok(path),
        "open_folder" if m.is_file() => checked(
            path.parent()
                .ok_or_else(|| io::Error::other("Missing parent folder"))?,
        ),
        "show_file" if m.is_file() => Ok(path),
        _ => Err(io::Error::other("Unsupported action or artifact type")),
    }
}
/// Win32 filesystem canonical paths use a device prefix; Shell PIDLs expect the
/// normal drive/UNC spelling. This conversion never chooses another target.
pub fn shell_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    if let Some(p) = text.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{p}")
    } else {
        text.strip_prefix(r"\\?\").unwrap_or(&text).to_owned()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn paths_are_existing_typed_and_never_commands() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../target/qa")
            .join(format!("file-helper-{}", kern_protocol::token().unwrap()));
        fs::create_dir_all(&root).unwrap();
        let root = fs::canonicalize(root).unwrap();
        let file = root.join("space ; & test.txt");
        fs::write(&file, b"test").unwrap();
        assert_eq!(
            target(&file, "open_folder").unwrap(),
            fs::canonicalize(&root).unwrap()
        );
        assert_eq!(
            target(&file, "show_file").unwrap(),
            fs::canonicalize(&file).unwrap()
        );
        assert!(target(&root, "show_file").is_err());
        assert!(target(&root.join("missing"), "open_folder").is_err());
        assert!(target(Path::new("https://example.org"), "open_folder").is_err());
        assert!(target(&file, "execute").is_err());
        assert!(checked(&root.join("../escape")).is_err());
    }
    #[test]
    fn shell_spelling_preserves_unicode_and_unc() {
        assert_eq!(
            shell_path(Path::new(r"\\?\C:\данные\test.csv")),
            r"C:\данные\test.csv"
        );
        assert_eq!(
            shell_path(Path::new(r"\\?\UNC\host\share\test.csv")),
            r"\\host\share\test.csv"
        );
    }
}
