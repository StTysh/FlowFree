use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HotkeyChord {
    pub modifiers: Vec<String>,
    pub key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HistoryRetentionSettings {
    pub max_utterances: u16,
    pub max_days: u16,
    pub persist_raw_transcripts: bool,
    pub persist_rewritten_transcripts: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PrivacySettings {
    pub store_transcript_history: bool,
    pub store_debug_logs: bool,
    pub redact_debug_logs: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct VadSettings {
    pub speech_threshold: f32,
    pub silence_threshold: f32,
    pub min_speech_ms: u16,
    pub min_silence_ms: u16,
    pub pre_speech_pad_ms: u16,
    pub max_utterance_ms: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DeviceOption {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ServiceBadge {
    pub id: String,
    pub label: String,
    pub health: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AppSettings {
    pub microphone_device_id: Option<String>,
    pub push_to_talk_hotkey: HotkeyChord,
    pub continuous_mode: bool,
    pub start_on_boot: bool,
    pub asr_model_preset: String,
    pub rewrite_enabled: bool,
    pub rewrite_strength: String,
    pub formatting_mode: String,
    pub filler_word_removal: bool,
    pub insertion_mode: String,
    pub logging_level: String,
    pub backend_preference: String,
    pub warm_models_on_startup: bool,
    pub experimental_live_rewrite: bool,
    pub history_retention: HistoryRetentionSettings,
    pub privacy: PrivacySettings,
    pub vad: VadSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            microphone_device_id: None,
            push_to_talk_hotkey: HotkeyChord {
                modifiers: vec!["ctrl".into(), "shift".into()],
                key: "Space".into(),
            },
            continuous_mode: false,
            start_on_boot: false,
            asr_model_preset: "balanced".into(),
            rewrite_enabled: true,
            rewrite_strength: "safe-cleanup".into(),
            formatting_mode: "smart-prose".into(),
            filler_word_removal: false,
            insertion_mode: "clipboard-paste".into(),
            logging_level: "info".into(),
            backend_preference: "gpu-preferred".into(),
            warm_models_on_startup: true,
            experimental_live_rewrite: false,
            history_retention: HistoryRetentionSettings {
                max_utterances: 250,
                max_days: 30,
                persist_raw_transcripts: true,
                persist_rewritten_transcripts: true,
            },
            privacy: PrivacySettings {
                store_transcript_history: true,
                store_debug_logs: true,
                redact_debug_logs: false,
            },
            vad: VadSettings {
                speech_threshold: 0.6,
                silence_threshold: 0.35,
                min_speech_ms: 120,
                min_silence_ms: 450,
                pre_speech_pad_ms: 150,
                max_utterance_ms: 30_000,
            },
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HistoryEntry {
    pub id: String,
    pub timestamp: String,
    pub source: String,
    pub raw_transcript: String,
    pub rewritten_transcript: String,
    pub insertion_status: String,
    pub insertion_detail: String,
    pub rewrite_status: String,
    pub rewrite_detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DiagnosticsMetric {
    pub id: String,
    pub label: String,
    pub value: String,
    pub target: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ServiceRoute {
    pub service: String,
    pub base_url: String,
    pub health_path: String,
    pub model_status_path: String,
    pub warmup_path: String,
    pub restart_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativeRuntimeInfo {
    pub runtime: String,
    pub capture_runtime: String,
    pub settings_path: Option<String>,
    pub log_path: Option<String>,
    pub settings_loaded_from_disk: bool,
    pub settings_error: Option<String>,
    pub available_microphone_count: usize,
    pub supports_microphone_enumeration: bool,
    pub supports_clipboard_insertion: bool,
    pub supports_simulated_typing: bool,
    pub supports_global_hotkeys: bool,
    pub service_routes: Vec<ServiceRoute>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BootstrapPayload {
    pub engine_state: String,
    pub service_badges: Vec<ServiceBadge>,
    pub available_microphones: Vec<DeviceOption>,
    pub settings: AppSettings,
    pub history: Vec<HistoryEntry>,
    pub diagnostics: Vec<DiagnosticsMetric>,
    pub partial_transcript: String,
    pub final_transcript: String,
    pub raw_transcript: String,
    pub rewritten_transcript: String,
    pub native_runtime: NativeRuntimeInfo,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativeInsertionRequest {
    pub text: String,
    pub mode: String,
    pub target_application: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativeInsertionResult {
    pub mode: String,
    pub status: String,
    pub fallback_used: bool,
    pub target_application: Option<String>,
    pub inserted_text: Option<String>,
    pub error_message: Option<String>,
    pub routed_through: String,
    pub requires_user_action: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ClientLogEvent {
    pub level: String,
    pub area: String,
    pub message: String,
    pub detail: Option<String>,
    pub timestamp: Option<String>,
}
