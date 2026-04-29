export interface FormattedError {
  message: string;
  detail: string | null;
}

function normalizeString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function formatUnknownError(error: unknown): FormattedError {
  if (error instanceof Error) {
    const detailParts = [normalizeString(error.stack), normalizeString((error as Error & { cause?: unknown }).cause)];
    return {
      message: normalizeString(error.message) ?? "Unexpected error",
      detail: detailParts.filter(Boolean).join("\n\n") || null,
    };
  }

  if (typeof error === "string") {
    return {
      message: error,
      detail: null,
    };
  }

  try {
    return {
      message: "Unexpected non-Error value thrown",
      detail: JSON.stringify(error, null, 2),
    };
  } catch {
    return {
      message: "Unexpected non-Error value thrown",
      detail: String(error),
    };
  }
}
