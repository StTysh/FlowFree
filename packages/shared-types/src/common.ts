export const LOGGING_LEVELS = ["error", "warn", "info", "debug"] as const;
export type LoggingLevel = (typeof LOGGING_LEVELS)[number];

export const AUDIO_SOURCES = ["push-to-talk", "continuous"] as const;
export type AudioSource = (typeof AUDIO_SOURCES)[number];

export type IsoTimestamp = string;
export type FlowFreeId = string;
export type CorrelationId = string;

