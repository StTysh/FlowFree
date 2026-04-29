use arboard::Clipboard;

use crate::models::{NativeInsertionRequest, NativeInsertionResult};

pub(crate) fn insert_text(input: NativeInsertionRequest) -> Result<NativeInsertionResult, String> {
    if input.text.trim().is_empty() {
        return Err("Cannot insert empty text.".to_string());
    }

    match input.mode.as_str() {
        "manual-copy-only" => {
            copy_text_to_clipboard(&input.text)?;
            Ok(NativeInsertionResult {
                mode: input.mode,
                status: "manual-copy-required".to_string(),
                fallback_used: false,
                target_application: input.target_application,
                inserted_text: Some(input.text),
                error_message: None,
                routed_through: "clipboard".to_string(),
                requires_user_action: true,
            })
        }
        "clipboard-paste" => {
            copy_text_to_clipboard(&input.text)?;
            Ok(NativeInsertionResult {
                mode: input.mode,
                status: "clipboard-fallback".to_string(),
                fallback_used: true,
                target_application: input.target_application,
                inserted_text: Some(input.text),
                error_message: None,
                routed_through: "clipboard".to_string(),
                requires_user_action: true,
            })
        }
        "simulated-typing" => {
            copy_text_to_clipboard(&input.text)?;
            Ok(NativeInsertionResult {
                mode: input.mode,
                status: "clipboard-fallback".to_string(),
                fallback_used: true,
                target_application: input.target_application,
                inserted_text: Some(input.text),
                error_message: Some(
                    "Simulated typing is not wired yet; the native layer copied the text to the clipboard instead."
                        .to_string(),
                ),
                routed_through: "clipboard".to_string(),
                requires_user_action: true,
            })
        }
        _ => Err(format!("Unsupported insertion mode: {}", input.mode)),
    }
}

fn copy_text_to_clipboard(text: &str) -> Result<(), String> {
    let mut clipboard = Clipboard::new().map_err(|error| error.to_string())?;
    clipboard
        .set_text(text.to_string())
        .map_err(|error| error.to_string())
}
