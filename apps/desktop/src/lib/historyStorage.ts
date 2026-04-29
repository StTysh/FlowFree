import type { HistoryEntry } from "./contracts";

const HISTORY_STORAGE_KEY = "flowfree.desktop.history.v1";

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.timestamp === "string" &&
    typeof candidate.source === "string" &&
    typeof candidate.rawTranscript === "string" &&
    typeof candidate.rewrittenTranscript === "string" &&
    typeof candidate.insertionStatus === "string" &&
    typeof candidate.insertionDetail === "string" &&
    typeof candidate.rewriteStatus === "string" &&
    typeof candidate.rewriteDetail === "string"
  );
}

export function loadPersistedHistory(): HistoryEntry[] {
  if (!canUseStorage()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isHistoryEntry);
  } catch {
    return [];
  }
}

export function persistHistory(history: HistoryEntry[]): void {
  if (!canUseStorage()) {
    return;
  }

  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Ignore local persistence failures and keep the in-memory experience working.
  }
}

export function mergeHistory(baseHistory: HistoryEntry[], persistedHistory: HistoryEntry[]): HistoryEntry[] {
  if (persistedHistory.length === 0) {
    return baseHistory;
  }

  const merged = new Map<string, HistoryEntry>();

  for (const entry of [...persistedHistory, ...baseHistory]) {
    if (!merged.has(entry.id)) {
      merged.set(entry.id, entry);
    }
  }

  return Array.from(merged.values()).sort((left, right) => right.timestamp.localeCompare(left.timestamp));
}
