import type { IsoTimestamp } from "./common.js";
import type { FlowFreeSettings } from "./settings.js";
import type { AsrServiceHealthPayload, RewriteServiceHealthPayload, SystemHealthSnapshot } from "./services.js";
import type { FlowFreeUtterance, OrchestratorState } from "./utterance.js";

export const TRANSCRIPT_EVENT_TYPES = [
  "transcript.partial",
  "transcript.stabilized",
  "transcript.finalized",
  "transcript.rewritten",
] as const;
export type TranscriptEventType = (typeof TRANSCRIPT_EVENT_TYPES)[number];

export interface TranscriptEvent {
  type: TranscriptEventType;
  utteranceId: string;
  correlationId: string;
  emittedAt: IsoTimestamp;
  state: OrchestratorState;
  text: string;
  stablePrefix: string;
  unstableSuffix: string;
  revision: number;
}

export interface SettingsUpdatedEvent {
  type: "settings.updated";
  emittedAt: IsoTimestamp;
  settings: FlowFreeSettings;
}

export interface UtteranceStateChangedEvent {
  type: "utterance.state-changed";
  emittedAt: IsoTimestamp;
  utteranceId: string;
  correlationId: string;
  previousState: OrchestratorState;
  nextState: OrchestratorState;
}

export interface UtteranceSnapshotEvent {
  type: "utterance.snapshot";
  emittedAt: IsoTimestamp;
  utterance: FlowFreeUtterance;
}

export interface SystemHealthEvent {
  type: "health.snapshot";
  emittedAt: IsoTimestamp;
  health: SystemHealthSnapshot;
}

export interface AsrHealthEvent {
  type: "health.asr";
  emittedAt: IsoTimestamp;
  health: AsrServiceHealthPayload;
}

export interface RewriteHealthEvent {
  type: "health.rewrite";
  emittedAt: IsoTimestamp;
  health: RewriteServiceHealthPayload;
}

export interface InsertionCompletedEvent {
  type: "insertion.completed";
  emittedAt: IsoTimestamp;
  utteranceId: string;
  insertedText: string;
}

export interface InsertionFailedEvent {
  type: "insertion.failed";
  emittedAt: IsoTimestamp;
  utteranceId: string;
  reason: string;
  fallbackMode: "clipboard-paste" | "manual-copy-only" | null;
}

export type FlowFreeEvent =
  | TranscriptEvent
  | SettingsUpdatedEvent
  | UtteranceStateChangedEvent
  | UtteranceSnapshotEvent
  | SystemHealthEvent
  | AsrHealthEvent
  | RewriteHealthEvent
  | InsertionCompletedEvent
  | InsertionFailedEvent;

export interface UpdateSettingsCommand {
  type: "settings.update";
  payload: Partial<FlowFreeSettings>;
}

export interface StartPushToTalkCommand {
  type: "capture.push-to-talk.start";
  emittedAt: IsoTimestamp;
}

export interface StopPushToTalkCommand {
  type: "capture.push-to-talk.stop";
  emittedAt: IsoTimestamp;
}

export interface ToggleContinuousModeCommand {
  type: "capture.continuous.set";
  emittedAt: IsoTimestamp;
  enabled: boolean;
}

export interface RequestSystemHealthCommand {
  type: "health.snapshot.request";
  emittedAt: IsoTimestamp;
}

export type FlowFreeCommand =
  | UpdateSettingsCommand
  | StartPushToTalkCommand
  | StopPushToTalkCommand
  | ToggleContinuousModeCommand
  | RequestSystemHealthCommand;

