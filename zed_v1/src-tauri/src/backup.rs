use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Error, Debug)]
pub enum BackupError {
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Backup failed: {0}")]
    Failed(String),
}

/// Create a backup of the database file
pub fn create_backup(db_path: &Path, backup_dir: &Path) -> Result<PathBuf, BackupError> {
    // Ensure backup directory exists
    fs::create_dir_all(backup_dir)?;

    // Generate backup filename with timestamp
    let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let backup_filename = format!("zed_backup_{}.db", timestamp);
    let backup_path = backup_dir.join(backup_filename);

    // Copy database file
    fs::copy(db_path, &backup_path)?;

    log::info!("Database backup created: {:?}", backup_path);
    Ok(backup_path)
}

/// Restore database from a backup file
pub fn restore_backup(backup_path: &Path, db_path: &Path) -> Result<(), BackupError> {
    if !backup_path.exists() {
        return Err(BackupError::Failed(format!(
            "Backup file not found: {:?}",
            backup_path
        )));
    }

    // Create a safety backup of current DB before restoring
    if db_path.exists() {
        let safety_backup = db_path.with_extension("db.pre-restore");
        fs::copy(db_path, &safety_backup)?;
        log::info!("Created safety backup: {:?}", safety_backup);
    }

    // Restore from backup
    fs::copy(backup_path, db_path)?;

    log::info!("Database restored from: {:?}", backup_path);
    Ok(())
}

/// List all available backups in the backup directory
pub fn list_backups(backup_dir: &Path) -> Result<Vec<PathBuf>, BackupError> {
    if !backup_dir.exists() {
        return Ok(Vec::new());
    }

    let mut backups = Vec::new();
    
    for entry in fs::read_dir(backup_dir)? {
        let entry = entry?;
        let path = entry.path();
        
        if path.is_file() {
            if let Some(filename) = path.file_name() {
                if filename.to_string_lossy().starts_with("zed_backup_") 
                    && filename.to_string_lossy().ends_with(".db") {
                    backups.push(path);
                }
            }
        }
    }

    // Sort by filename (which includes timestamp)
    backups.sort();
    backups.reverse(); // Most recent first

    Ok(backups)
}

/// Delete old backups, keeping only the most recent N backups
pub fn cleanup_old_backups(backup_dir: &Path, keep_count: usize) -> Result<usize, BackupError> {
    let mut backups = list_backups(backup_dir)?;
    
    if backups.len() <= keep_count {
        return Ok(0);
    }

    let to_delete = backups.split_off(keep_count);
    let deleted_count = to_delete.len();

    for backup in to_delete {
        fs::remove_file(&backup)?;
        log::info!("Deleted old backup: {:?}", backup);
    }

    Ok(deleted_count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::io::Write;
    use tempfile::TempDir;

    #[test]
    fn test_create_backup() {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("test.db");
        let backup_dir = temp_dir.path().join("backups");

        // Create a dummy database file
        let mut file = File::create(&db_path).unwrap();
        file.write_all(b"test data").unwrap();

        // Create backup
        let backup_path = create_backup(&db_path, &backup_dir).unwrap();

        assert!(backup_path.exists());
        assert_eq!(fs::read(&backup_path).unwrap(), b"test data");
    }

    #[test]
    fn test_restore_backup() {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("test.db");
        let backup_path = temp_dir.path().join("backup.db");

        // Create original and backup files
        fs::write(&db_path, b"original").unwrap();
        fs::write(&backup_path, b"backup").unwrap();

        // Restore
        restore_backup(&backup_path, &db_path).unwrap();

        assert_eq!(fs::read(&db_path).unwrap(), b"backup");
    }

    #[test]
    fn test_list_backups() {
        let temp_dir = TempDir::new().unwrap();
        let backup_dir = temp_dir.path().join("backups");
        fs::create_dir_all(&backup_dir).unwrap();

        // Create some backup files
        fs::write(backup_dir.join("zed_backup_20240101_120000.db"), b"").unwrap();
        fs::write(backup_dir.join("zed_backup_20240102_120000.db"), b"").unwrap();
        fs::write(backup_dir.join("other_file.txt"), b"").unwrap();

        let backups = list_backups(&backup_dir).unwrap();

        assert_eq!(backups.len(), 2);
        assert!(backups[0].to_string_lossy().contains("20240102"));
    }

    #[test]
    fn test_cleanup_old_backups() {
        let temp_dir = TempDir::new().unwrap();
        let backup_dir = temp_dir.path().join("backups");
        fs::create_dir_all(&backup_dir).unwrap();

        // Create 5 backup files
        for i in 1..=5 {
            let filename = format!("zed_backup_2024010{}_120000.db", i);
            fs::write(backup_dir.join(filename), b"").unwrap();
        }

        // Keep only 3 most recent
        let deleted = cleanup_old_backups(&backup_dir, 3).unwrap();

        assert_eq!(deleted, 2);
        assert_eq!(list_backups(&backup_dir).unwrap().len(), 3);
    }
}
