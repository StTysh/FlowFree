use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use directories::ProjectDirs;
use serde_json::json;

use crate::models::ClientLogEvent;

pub(crate) fn log_path() -> Result<PathBuf, String> {
    let project_dirs = ProjectDirs::from("com", "FlowFree", "FlowFree")
        .ok_or_else(|| "Failed to resolve a writable log directory.".to_string())?;

    Ok(project_dirs.config_dir().join("logs").join("desktop.log"))
}

pub(crate) fn append_client_log(event: &ClientLogEvent) -> Result<PathBuf, String> {
    let path = log_path()?;
    let directory = path
        .parent()
        .ok_or_else(|| "Log path did not resolve to a parent directory.".to_string())?;
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;

    let payload = json!({
        "timestamp": event.timestamp,
        "level": event.level,
        "area": event.area,
        "message": event.message,
        "detail": event.detail,
    });

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|error| error.to_string())?;
    file.write_all(payload.to_string().as_bytes())
        .map_err(|error| error.to_string())?;
    file.write_all(b"\n").map_err(|error| error.to_string())?;

    Ok(path)
}

pub(crate) fn append_runtime_log(
    level: &str,
    area: &str,
    message: &str,
    detail: Option<String>,
) -> Result<PathBuf, String> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis()
        .to_string();

    append_client_log(&ClientLogEvent {
        level: level.to_string(),
        area: area.to_string(),
        message: message.to_string(),
        detail,
        timestamp: Some(timestamp),
    })
}
