use rusqlite::Connection;
use std::path::Path;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum RecoveryError {
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Recovery failed: {0}")]
    Failed(String),
}

/// Check database integrity
pub fn check_database_integrity(conn: &Connection) -> Result<bool, RecoveryError> {
    let result: String = conn.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
    
    if result == "ok" {
        log::info!("Database integrity check passed");
        Ok(true)
    } else {
        log::error!("Database integrity check failed: {}", result);
        Ok(false)
    }
}

/// Attempt to recover a corrupted database
pub fn attempt_database_recovery(db_path: &Path) -> Result<(), RecoveryError> {
    log::warn!("Attempting database recovery for: {:?}", db_path);
    
    // Create a backup of the corrupted database
    let corrupted_backup = db_path.with_extension("db.corrupted");
    std::fs::copy(db_path, &corrupted_backup)?;
    log::info!("Corrupted database backed up to: {:?}", corrupted_backup);
    
    // Attempt to export recoverable data
    let temp_path = db_path.with_extension("db.recovery");
    
    // Scope the backup operation to ensure connections are dropped
    {
        let conn = Connection::open(db_path)?;
        let mut recovery_conn = Connection::open(&temp_path)?;
        
        // Try to copy schema and data
        let backup = rusqlite::backup::Backup::new(&conn, &mut recovery_conn)?;
        backup.run_to_completion(100, std::time::Duration::from_millis(100), None)?;
        // backup, recovery_conn, and conn are dropped here
    }
    
    // Replace original with recovered version
    std::fs::rename(&temp_path, db_path)?;
    
    log::info!("Database recovery completed");
    Ok(())
}

/// Graceful fallback when keychain is unavailable
pub fn keychain_fallback_warning() {
    log::warn!("OS keychain unavailable. API keys and encryption will not persist.");
    log::warn!("This is a degraded mode. Please ensure your OS keychain service is running.");
}

/// Check if database is accessible and healthy
pub fn verify_database_health(db_path: &Path) -> Result<bool, RecoveryError> {
    if !db_path.exists() {
        log::info!("Database does not exist yet, will be created");
        return Ok(true);
    }
    
    // Try to open the database
    let conn = match Connection::open(db_path) {
        Ok(c) => c,
        Err(e) => {
            log::error!("Failed to open database: {}", e);
            return Ok(false);
        }
    };
    
    // Check integrity
    check_database_integrity(&conn)
}

/// Perform startup health checks
pub fn startup_health_check(db_path: &Path) -> Result<(), RecoveryError> {
    log::info!("Running startup health checks...");
    
    // Check database health
    if !verify_database_health(db_path)? {
        log::warn!("Database health check failed, attempting recovery...");
        attempt_database_recovery(db_path)?;
        
        // Verify recovery worked
        if !verify_database_health(db_path)? {
            return Err(RecoveryError::Failed(
                "Database recovery failed. Please restore from backup.".to_string()
            ));
        }
    }
    
    log::info!("Health checks passed");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_check_database_integrity() {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("test.db");
        
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch("CREATE TABLE test (id INTEGER PRIMARY KEY)").unwrap();
        
        assert!(check_database_integrity(&conn).unwrap());
    }

    #[test]
    fn test_verify_nonexistent_database() {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("nonexistent.db");
        
        // Should return true for non-existent (will be created)
        assert!(verify_database_health(&db_path).unwrap());
    }

    #[test]
    fn test_verify_healthy_database() {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("test.db");
        
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch("CREATE TABLE test (id INTEGER PRIMARY KEY)").unwrap();
        drop(conn);
        
        assert!(verify_database_health(&db_path).unwrap());
    }
}
