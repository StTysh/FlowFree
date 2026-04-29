use std::collections::HashMap;

use cpal::traits::{DeviceTrait, HostTrait};

use crate::models::DeviceOption;

pub(crate) fn enumerate_microphones() -> Vec<DeviceOption> {
    let host = cpal::default_host();
    let default_name = host.default_input_device().and_then(|device| device.name().ok());

    let mut discovered = Vec::new();
    let mut suffixes = HashMap::<String, usize>::new();

    let input_devices = match host.input_devices() {
        Ok(devices) => devices,
        Err(_) => return discovered,
    };

    for device in input_devices {
        let label = match device.name() {
            Ok(name) if !name.trim().is_empty() => name,
            Ok(_) => "Unnamed microphone".to_string(),
            Err(_) => "Unavailable microphone".to_string(),
        };
        let is_default = default_name.as_deref() == Some(label.as_str());
        let slug = slugify(&label);
        let entry = suffixes.entry(slug.clone()).or_insert(0);
        *entry += 1;
        let id = if *entry == 1 {
            slug
        } else {
            format!("{slug}-{}", *entry)
        };

        discovered.push((is_default, label, id));
    }

    discovered.sort_by(|left, right| {
        right
            .0
            .cmp(&left.0)
            .then_with(|| left.1.to_lowercase().cmp(&right.1.to_lowercase()))
    });

    discovered
        .into_iter()
        .map(|(_, label, id)| DeviceOption { id, label })
        .collect()
}

fn slugify(value: &str) -> String {
    let mut slug = String::with_capacity(value.len());
    let mut pending_dash = false;

    for character in value.chars() {
        let lowered = character.to_ascii_lowercase();
        if lowered.is_ascii_alphanumeric() {
            if pending_dash && !slug.is_empty() {
                slug.push('-');
            }
            slug.push(lowered);
            pending_dash = false;
        } else if !slug.is_empty() {
            pending_dash = true;
        }
    }

    if slug.is_empty() {
        "microphone".to_string()
    } else {
        slug
    }
}

#[cfg(test)]
mod tests {
    use super::slugify;

    #[test]
    fn slugifies_labels_into_persistent_ids() {
        assert_eq!(slugify("USB Headset"), "usb-headset");
        assert_eq!(slugify("Desk Mic (2)"), "desk-mic-2");
        assert_eq!(slugify("###"), "microphone");
    }
}
