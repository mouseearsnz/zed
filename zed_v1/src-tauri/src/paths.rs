use std::fs;
use std::path::PathBuf;

use directories::ProjectDirs;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum PathError {
    #[error("Could not determine app directories for this platform")]
    NoPlatformDirs,
    #[error("Failed to create directory {0}: {1}")]
    CreateDir(PathBuf, std::io::Error),
}

/// Canonical directory names derived from the Freedesktop / macOS / Windows conventions
/// via the `directories` crate.
///
/// qualifier = "com"
/// organization = "zed"
/// application = "zed_v1"
///
/// Linux:   ~/.local/share/zed_v1  |  ~/.config/zed_v1  |  ~/.cache/zed_v1
/// macOS:   ~/Library/Application Support/com.zed.zed_v1  | same  | ~/Library/Caches/com.zed.zed_v1
/// Windows: C:\Users\<user>\AppData\Roaming\zed\zed_v1\data  | …\config  | …\cache
pub struct AppPaths {
    /// Primary data: SQLite DB, encrypted attachments
    pub data_dir: PathBuf,
    /// Configuration: non-sensitive preferences
    pub config_dir: PathBuf,
    /// Cache: transient / expendable files
    pub cache_dir: PathBuf,
}

impl AppPaths {
    pub fn resolve() -> Result<Self, PathError> {
        let proj = ProjectDirs::from("com", "zed", "zed_v1").ok_or(PathError::NoPlatformDirs)?;

        let data_dir = proj.data_dir().to_path_buf();
        let config_dir = proj.config_dir().to_path_buf();
        let cache_dir = proj.cache_dir().to_path_buf();

        Ok(Self {
            data_dir,
            config_dir,
            cache_dir,
        })
    }

    /// Ensure all canonical directories exist on disk.
    pub fn ensure_dirs(&self) -> Result<(), PathError> {
        for dir in &[
            &self.data_dir,
            &self.config_dir,
            &self.cache_dir,
            &self.attachments_dir(),
            &self.backups_dir(),
            &self.cache_tmp_dir(),
        ] {
            fs::create_dir_all(dir)
                .map_err(|e| PathError::CreateDir(dir.to_path_buf(), e))?;
        }
        Ok(())
    }

    /// Path to the main SQLite database.
    pub fn db_path(&self) -> PathBuf {
        self.data_dir.join("zed.db")
    }

    /// Root directory for encrypted attachment files.
    pub fn attachments_dir(&self) -> PathBuf {
        self.data_dir.join("attachments")
    }

    /// Per-project attachment directory.
    pub fn project_attachments_dir(&self, project_id: &str) -> PathBuf {
        self.attachments_dir().join(project_id)
    }

    /// Backup directory.
    pub fn backups_dir(&self) -> PathBuf {
        self.data_dir.join("backups")
    }

    /// Temporary cache directory.
    pub fn cache_tmp_dir(&self) -> PathBuf {
        self.cache_dir.join("tmp")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_returns_paths() {
        let paths = AppPaths::resolve().expect("should resolve on any desktop OS");
        assert!(paths.data_dir.to_str().unwrap().contains("zed_v1"));
        assert!(paths.db_path().ends_with("zed.db"));
    }
}
