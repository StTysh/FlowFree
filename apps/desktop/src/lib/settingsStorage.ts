import type { AppSettings } from "./contracts";

const SETTINGS_STORAGE_KEY = "flowfree.desktop.settings.v1";

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadPersistedSettings(): AppSettings | null {
  if (!canUseStorage()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);

    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as AppSettings;
  } catch {
    return null;
  }
}

export function persistSettingsToBrowserStorage(settings: AppSettings): void {
  if (!canUseStorage()) {
    return;
  }

  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore browser persistence failures and keep the in-memory experience working.
  }
}
