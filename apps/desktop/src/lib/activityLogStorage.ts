import type { ActivityLogEntry, AppSettings } from "./contracts";

const ACTIVITY_LOG_STORAGE_KEY = "flowfree.desktop.activity-log.v1";
const MAX_PERSISTED_ACTIVITY_LOG_ENTRIES = 200;

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function isActivityLogEntry(value: unknown): value is ActivityLogEntry {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.timestamp === "string" &&
    typeof candidate.level === "string" &&
    typeof candidate.area === "string" &&
    typeof candidate.message === "string"
  );
}

export function loadPersistedActivityLog(): ActivityLogEntry[] {
  if (!canUseStorage()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(ACTIVITY_LOG_STORAGE_KEY);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isActivityLogEntry);
  } catch {
    return [];
  }
}

export function persistActivityLog(activityLog: ActivityLogEntry[], settings: AppSettings): void {
  if (!canUseStorage()) {
    return;
  }

  try {
    if (!settings.privacy.storeDebugLogs) {
      window.localStorage.removeItem(ACTIVITY_LOG_STORAGE_KEY);
      return;
    }

    const cutoffTimestamp = Date.now() - settings.historyRetention.maxDays * 24 * 60 * 60 * 1000;
    const retained = activityLog
      .filter((entry) => {
        const parsed = Date.parse(entry.timestamp);
        return Number.isNaN(parsed) || parsed >= cutoffTimestamp;
      })
      .slice(0, MAX_PERSISTED_ACTIVITY_LOG_ENTRIES);

    window.localStorage.setItem(ACTIVITY_LOG_STORAGE_KEY, JSON.stringify(retained));
  } catch {
    // Ignore persistence failures and keep the in-memory log available.
  }
}
