use log::{Level, LevelFilter, Metadata, Record};
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

/// Custom logger that writes to both console and file
pub struct AppLogger {
    file: Mutex<Option<File>>,
    level: LevelFilter,
}

impl AppLogger {
    pub fn new(log_path: Option<PathBuf>, level: LevelFilter) -> Self {
        let file = if let Some(path) = log_path {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            
            OpenOptions::new()
                .create(true)
                .append(true)
                .open(path)
                .ok()
        } else {
            None
        };

        Self {
            file: Mutex::new(file),
            level,
        }
    }

    pub fn init(log_path: Option<PathBuf>, level: LevelFilter) -> Result<(), log::SetLoggerError> {
        let logger = Box::new(AppLogger::new(log_path, level));
        log::set_boxed_logger(logger)?;
        log::set_max_level(level);
        Ok(())
    }
}

impl log::Log for AppLogger {
    fn enabled(&self, metadata: &Metadata) -> bool {
        metadata.level() <= self.level
    }

    fn log(&self, record: &Record) {
        if !self.enabled(record.metadata()) {
            return;
        }

        let timestamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        let level = record.level();
        let target = record.target();
        let message = record.args();

        let log_line = format!("[{}] {} [{}] {}\n", timestamp, level, target, message);

        // Write to console (stderr for errors, stdout for others)
        if level <= Level::Error {
            eprint!("{}", log_line);
        } else {
            print!("{}", log_line);
        }

        // Write to file if available
        if let Ok(mut file_opt) = self.file.lock() {
            if let Some(ref mut file) = *file_opt {
                let _ = file.write_all(log_line.as_bytes());
                let _ = file.flush();
            }
        }
    }

    fn flush(&self) {
        if let Ok(mut file_opt) = self.file.lock() {
            if let Some(ref mut file) = *file_opt {
                let _ = file.flush();
            }
        }
    }
}

/// Initialize logging with default settings
pub fn init_default_logger(log_dir: &std::path::Path) -> Result<(), log::SetLoggerError> {
    let log_path = log_dir.join("zed_v1.log");
    
    // Use Info level for production, Debug for development
    #[cfg(debug_assertions)]
    let level = LevelFilter::Debug;
    
    #[cfg(not(debug_assertions))]
    let level = LevelFilter::Info;
    
    AppLogger::init(Some(log_path), level)
}
