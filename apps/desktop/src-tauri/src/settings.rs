use std::fs;
use std::path::PathBuf;

use directories::ProjectDirs;

use crate::models::AppSettings;

pub(crate) struct LoadedSettings {
    pub settings: AppSettings,
    pub path: Option<PathBuf>,
    pub loaded_from_disk: bool,
    pub error: Option<String>,
}

pub(crate) fn load_settings() -> LoadedSettings {
    let path = match settings_path() {
        Ok(path) => path,
        Err(error) => {
            return LoadedSettings {
                settings: AppSettings::default(),
                path: None,
                loaded_from_disk: false,
                error: Some(error),
            };
        }
    };

    let contents = match fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return LoadedSettings {
                settings: AppSettings::default(),
                path: Some(path),
                loaded_from_disk: false,
                error: None,
            };
        }
        Err(error) => {
            return LoadedSettings {
                settings: AppSettings::default(),
                path: Some(path),
                loaded_from_disk: false,
                error: Some(error.to_string()),
            };
        }
    };

    match serde_json::from_str::<AppSettings>(&contents) {
        Ok(settings) => LoadedSettings {
            settings,
            path: Some(path),
            loaded_from_disk: true,
            error: None,
        },
        Err(error) => LoadedSettings {
            settings: AppSettings::default(),
            path: Some(path),
            loaded_from_disk: false,
            error: Some(error.to_string()),
        },
    }
}

pub(crate) fn save_settings(settings: &AppSettings) -> Result<PathBuf, String> {
    let path = settings_path()?;
    let directory = path
        .parent()
        .ok_or_else(|| "Settings path did not resolve to a parent directory.".to_string())?;
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;

    let payload = serde_json::to_vec_pretty(settings).map_err(|error| error.to_string())?;
    fs::write(&path, payload).map_err(|error| error.to_string())?;

    Ok(path)
}

pub(crate) fn settings_path() -> Result<PathBuf, String> {
    let project_dirs = ProjectDirs::from("com", "FlowFree", "FlowFree")
        .ok_or_else(|| "Failed to resolve a writable settings directory.".to_string())?;

    Ok(project_dirs.config_dir().join("settings.json"))
}

#[cfg(test)]
mod tests {
    use crate::models::AppSettings;

    #[test]
    fn uses_clipboard_paste_as_native_safe_default() {
        assert_eq!(AppSettings::default().insertion_mode, "clipboard-paste");
    }
}
