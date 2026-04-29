mod devices;
mod insertion;
mod logging;
mod models;
mod settings;

use std::time::Duration;

use serde_json::Value;

use crate::devices::enumerate_microphones;
use crate::insertion::insert_text as perform_native_insertion;
use crate::logging::{append_client_log, append_runtime_log, log_path};
use crate::models::{
    AppSettings, BootstrapPayload, ClientLogEvent, DiagnosticsMetric, DeviceOption,
    NativeInsertionRequest, NativeInsertionResult, NativeRuntimeInfo, ServiceBadge, ServiceRoute,
};
use crate::settings::{load_settings, save_settings as persist_settings};

const ASR_BASE_URL: &str = "http://127.0.0.1:58080";
const REWRITE_BASE_URL: &str = "http://127.0.0.1:58081";

#[tauri::command]
fn get_app_bootstrap() -> BootstrapPayload {
    let settings_bundle = load_settings();
    let available_microphones = enumerate_microphones();
    let settings = apply_runtime_defaults(settings_bundle.settings.clone(), &available_microphones);
    let service_badges = build_service_badges(available_microphones.len());
    let diagnostics = build_diagnostics_snapshot(
        available_microphones.len(),
        settings_bundle.loaded_from_disk,
    );
    let native_runtime = build_runtime_info(
        &settings_bundle,
        available_microphones.len(),
        settings.insertion_mode.as_str(),
    );

    BootstrapPayload {
        engine_state: "idle".into(),
        service_badges,
        available_microphones,
        settings,
        history: Vec::new(),
        diagnostics,
        partial_transcript: String::new(),
        final_transcript: String::new(),
        raw_transcript: String::new(),
        rewritten_transcript: String::new(),
        native_runtime,
    }
}

#[tauri::command]
fn list_microphones() -> Vec<DeviceOption> {
    enumerate_microphones()
}

#[tauri::command]
fn get_diagnostics_snapshot() -> Vec<DiagnosticsMetric> {
    let settings_bundle = load_settings();
    build_diagnostics_snapshot(
        enumerate_microphones().len(),
        settings_bundle.loaded_from_disk,
    )
}

#[tauri::command]
fn get_native_runtime_info() -> NativeRuntimeInfo {
    let settings_bundle = load_settings();
    let microphones = enumerate_microphones();
    let settings = apply_runtime_defaults(settings_bundle.settings.clone(), &microphones);

    build_runtime_info(
        &settings_bundle,
        microphones.len(),
        settings.insertion_mode.as_str(),
    )
}

#[tauri::command]
fn insert_text(input: NativeInsertionRequest) -> Result<NativeInsertionResult, String> {
    let mode = input.mode.clone();
    let target_application = input.target_application.clone();

    match perform_native_insertion(input) {
        Ok(result) => {
            let _ = append_runtime_log(
                "info",
                "insertion",
                "Native insertion command completed.",
                Some(format!(
                    "mode={mode}; status={}; target={}",
                    result.status,
                    target_application.as_deref().unwrap_or("none")
                )),
            );
            Ok(result)
        }
        Err(error) => {
            let _ = append_runtime_log(
                "error",
                "insertion",
                "Native insertion command failed.",
                Some(format!(
                    "mode={mode}; target={}; error={error}",
                    target_application.as_deref().unwrap_or("none")
                )),
            );
            Err(error)
        }
    }
}

#[tauri::command]
fn log_client_event(event: ClientLogEvent) -> Result<String, String> {
    append_client_log(&event).map(|path| path.display().to_string())
}

#[tauri::command]
fn save_settings(settings: AppSettings) -> Result<(), String> {
    let normalized = normalize_settings(settings);
    match persist_settings(&normalized) {
        Ok(path) => {
            let _ = append_runtime_log(
                "info",
                "system",
                "Native settings saved.",
                Some(path.display().to_string()),
            );
            Ok(())
        }
        Err(error) => {
            let _ = append_runtime_log(
                "error",
                "system",
                "Native settings save failed.",
                Some(error.clone()),
            );
            Err(error)
        }
    }
}

fn apply_runtime_defaults(
    mut settings: AppSettings,
    available_microphones: &[DeviceOption],
) -> AppSettings {
    let needs_microphone_default = match settings.microphone_device_id.as_deref() {
        Some(value) => value.is_empty(),
        None => true,
    };

    if needs_microphone_default {
        settings.microphone_device_id = available_microphones.first().map(|device| device.id.clone());
    }

    settings
}

fn normalize_settings(mut settings: AppSettings) -> AppSettings {
    if matches!(settings.microphone_device_id.as_deref(), Some("")) {
        settings.microphone_device_id = None;
    }

    if settings.push_to_talk_hotkey.key.trim().is_empty() {
        settings.push_to_talk_hotkey.key = "Space".to_string();
    }

    if settings.push_to_talk_hotkey.modifiers.is_empty() {
        settings.push_to_talk_hotkey.modifiers = vec!["ctrl".to_string(), "shift".to_string()];
    }

    if settings.vad.max_utterance_ms < settings.vad.min_speech_ms as u32 {
        settings.vad.max_utterance_ms = 30_000;
    }

    settings
}

fn build_service_badges(microphone_count: usize) -> Vec<ServiceBadge> {
    let (asr_badge, rewrite_badge) = probe_remote_service_badges();

    vec![
        ServiceBadge {
            id: "audio".into(),
            label: "Audio".into(),
            health: if microphone_count == 0 { "degraded" } else { "ready" }.into(),
            detail: if microphone_count == 0 {
                "No input devices were enumerated through CPAL.".into()
            } else {
                format!("{microphone_count} microphone(s) enumerated through CPAL.")
            },
        },
        asr_badge,
        rewrite_badge,
        ServiceBadge {
            id: "insertion".into(),
            label: "Insertion".into(),
            health: "degraded".into(),
            detail: "Native clipboard insertion is wired; simulated typing still falls back to the clipboard."
                .into(),
        },
    ]
}

fn build_diagnostics_snapshot(
    microphone_count: usize,
    settings_loaded_from_disk: bool,
) -> Vec<DiagnosticsMetric> {
    let service_probe = probe_remote_service_details();
    let audio_value = if microphone_count == 0 {
        "No microphones detected".to_string()
    } else {
        format!("{microphone_count} input(s) via CPAL")
    };

    vec![
        DiagnosticsMetric {
            id: "audio".into(),
            label: "Audio capture".into(),
            value: audio_value,
            target: "Native device enumeration".into(),
        },
        DiagnosticsMetric {
            id: "vad".into(),
            label: "VAD".into(),
            value: service_probe.vad_detail,
            target: "ASR health endpoint".into(),
        },
        DiagnosticsMetric {
            id: "asr".into(),
            label: "ASR".into(),
            value: service_probe.asr_detail,
            target: "Loopback HTTP ready".into(),
        },
        DiagnosticsMetric {
            id: "rewrite".into(),
            label: "Rewrite".into(),
            value: service_probe.rewrite_detail,
            target: "Loopback HTTP ready".into(),
        },
        DiagnosticsMetric {
            id: "insertion".into(),
            label: "Insertion".into(),
            value: "Clipboard fallback available".into(),
            target: "Typing automation later".into(),
        },
        DiagnosticsMetric {
            id: "runtime".into(),
            label: "Runtime".into(),
            value: if settings_loaded_from_disk {
                "Disk-backed settings loaded".into()
            } else {
                "Using native defaults".into()
            },
            target: "Tauri shell".into(),
        },
    ]
}

fn build_runtime_info(
    settings_bundle: &settings::LoadedSettings,
    microphone_count: usize,
    insertion_mode: &str,
) -> NativeRuntimeInfo {
    let mut notes = vec![
        "Loopback routing hooks are exposed for the local ASR and rewrite services.".to_string(),
        "Simulated typing is not yet implemented natively; insertion currently routes through the clipboard."
            .to_string(),
    ];

    if insertion_mode == "manual-copy-only" {
        notes.push("Current settings keep insertion in manual-copy mode.".to_string());
    }

    NativeRuntimeInfo {
        runtime: "tauri-shell".into(),
        capture_runtime: if microphone_count == 0 {
            "native-unavailable".into()
        } else {
            "native-cpal-ready".into()
        },
        settings_path: settings_bundle
            .path
            .as_ref()
            .map(|path| path.display().to_string()),
        log_path: log_path().ok().map(|path| path.display().to_string()),
        settings_loaded_from_disk: settings_bundle.loaded_from_disk,
        settings_error: settings_bundle.error.clone(),
        available_microphone_count: microphone_count,
        supports_microphone_enumeration: true,
        supports_clipboard_insertion: true,
        supports_simulated_typing: false,
        supports_global_hotkeys: false,
        service_routes: vec![
            ServiceRoute {
                service: "asr".into(),
                base_url: ASR_BASE_URL.into(),
                health_path: "/health".into(),
                model_status_path: "/model/status".into(),
                warmup_path: "/warmup".into(),
                restart_path: "/restart".into(),
            },
            ServiceRoute {
                service: "rewrite".into(),
                base_url: REWRITE_BASE_URL.into(),
                health_path: "/health".into(),
                model_status_path: "/model/status".into(),
                warmup_path: "/warmup".into(),
                restart_path: "/restart".into(),
            },
        ],
        notes,
    }
}

fn probe_remote_service_badges() -> (ServiceBadge, ServiceBadge) {
    let asr = fetch_health_json(&format!("{ASR_BASE_URL}/health"));
    let rewrite = fetch_health_json(&format!("{REWRITE_BASE_URL}/health"));

    (
        match asr {
            Ok(payload) => ServiceBadge {
                id: "asr".into(),
                label: "ASR".into(),
                health: json_string(&payload, &["status"]).unwrap_or("degraded").into(),
                detail: format!(
                    "{} on {} / {}",
                    json_string(&payload, &["runtime", "engine"]).unwrap_or("unknown"),
                    json_string(&payload, &["runtime", "device"]).unwrap_or("unknown"),
                    if json_bool(&payload, &["runtime", "warm"]).unwrap_or(false) {
                        "warm"
                    } else {
                        "cold"
                    }
                ),
            },
            Err(error) => ServiceBadge {
                id: "asr".into(),
                label: "ASR".into(),
                health: "offline".into(),
                detail: format!("Loopback health probe failed: {error}"),
            },
        },
        match rewrite {
            Ok(payload) => ServiceBadge {
                id: "rewrite".into(),
                label: "Rewrite".into(),
                health: json_string(&payload, &["status"]).unwrap_or("degraded").into(),
                detail: format!(
                    "{} on {} / {} mode(s)",
                    json_string(&payload, &["runtime", "engine"]).unwrap_or("unknown"),
                    json_string(&payload, &["runtime", "device"]).unwrap_or("unknown"),
                    json_array_len(&payload, &["supportedFormattingModes"]).unwrap_or(0)
                ),
            },
            Err(error) => ServiceBadge {
                id: "rewrite".into(),
                label: "Rewrite".into(),
                health: "offline".into(),
                detail: format!("Loopback health probe failed: {error}"),
            },
        },
    )
}

struct ServiceDetails {
    asr_detail: String,
    rewrite_detail: String,
    vad_detail: String,
}

fn probe_remote_service_details() -> ServiceDetails {
    let asr = fetch_health_json(&format!("{ASR_BASE_URL}/health"));
    let rewrite = fetch_health_json(&format!("{REWRITE_BASE_URL}/health"));

    ServiceDetails {
        asr_detail: match &asr {
            Ok(payload) => format!(
                "{} / {}",
                json_string(payload, &["status"]).unwrap_or("unknown"),
                json_string(payload, &["runtime", "engine"]).unwrap_or("unknown")
            ),
            Err(error) => format!("Offline ({error})"),
        },
        rewrite_detail: match &rewrite {
            Ok(payload) => format!(
                "{} / {}",
                json_string(payload, &["status"]).unwrap_or("unknown"),
                json_string(payload, &["runtime", "engine"]).unwrap_or("unknown")
            ),
            Err(error) => format!("Offline ({error})"),
        },
        vad_detail: match asr {
            Ok(payload) => format!(
                "{} / loaded={}",
                json_string(&payload, &["vad", "engine"]).unwrap_or("unknown"),
                json_bool(&payload, &["vad", "loaded"]).unwrap_or(false)
            ),
            Err(_) => "Unavailable until ASR service responds".into(),
        },
    }
}

fn fetch_health_json(url: &str) -> Result<Value, String> {
    let response = ureq::get(url)
        .timeout_connect(Duration::from_millis(250))
        .timeout_read(Duration::from_millis(700))
        .call()
        .map_err(|error| match error {
            ureq::Error::Status(code, response) => format!("{code} {}", response.status_text()),
            ureq::Error::Transport(transport) => transport.to_string(),
        })?;

    response.into_json::<Value>().map_err(|error| error.to_string())
}

fn json_string<'a>(value: &'a Value, path: &[&str]) -> Option<&'a str> {
    json_value(value, path)?.as_str()
}

fn json_bool(value: &Value, path: &[&str]) -> Option<bool> {
    json_value(value, path)?.as_bool()
}

fn json_array_len(value: &Value, path: &[&str]) -> Option<usize> {
    Some(json_value(value, path)?.as_array()?.len())
}

fn json_value<'a>(value: &'a Value, path: &[&str]) -> Option<&'a Value> {
    let mut current = value;
    for segment in path {
        current = current.get(*segment)?;
    }
    Some(current)
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_app_bootstrap,
            list_microphones,
            get_diagnostics_snapshot,
            get_native_runtime_info,
            insert_text,
            log_client_event,
            save_settings
        ])
        .run(tauri::generate_context!())
        .expect("failed to run FlowFree desktop application");
}
