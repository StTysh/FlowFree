import { FLOWFREE_LOCAL_HOST, FLOWFREE_PORTS } from "@flowfree/config";
import type {
  AsrTranscriptionResponse,
  AsrServiceHealthPayload,
  LocalServiceEndpoint,
  RewriteRequestPayload,
  RewriteResponsePayload,
  RewriteServiceHealthPayload,
  ServiceName,
} from "@flowfree/shared-types";

export interface FlowFreeFetchOptions {
  fetch?: typeof globalThis.fetch;
}

export interface JsonRequestOptions extends FlowFreeFetchOptions {
  signal?: AbortSignal;
}

export interface TranscribeAudioOptions extends JsonRequestOptions {
  utteranceId: string;
  source: "push-to-talk" | "continuous";
  audio: Blob;
  fileName?: string;
  mimeType?: string;
}

export interface RewriteTextOptions extends FlowFreeFetchOptions, RewriteRequestPayload {}

export interface AsrWarmupOptions extends JsonRequestOptions {
  modelPreset?: string;
}

export interface RewriteWarmupOptions extends JsonRequestOptions {
  rewriteStrength?: RewriteRequestPayload["rewriteStrength"];
  formattingMode?: RewriteRequestPayload["formattingMode"];
}

export interface AsrRestartOptions extends AsrWarmupOptions {
  warm?: boolean;
}

export interface RewriteRestartOptions extends RewriteWarmupOptions {
  warm?: boolean;
}

export interface ServiceLifecycleStatus {
  startedAt: string;
  lastWarmupAt: string | null;
  lastWarmupHint: string | null;
  lastRestartAt: string | null;
  restartCount: number;
}

export type AsrOperatingMode = "contract-validation" | "real-asr";
export type AsrPreflightState =
  | "contract-validation-only"
  | "blocked"
  | "needs-warmup"
  | "ready"
  | "degraded";

export interface ServiceModelArtifactStatus {
  configuredIdentifier: string | null;
  resolvedName: string | null;
  resolvedPath: string | null;
  presence: "not-required" | "present" | "missing" | "unknown";
  loaded: boolean;
  warm: boolean;
  note: string | null;
}

export interface AsrPreflightStatus {
  requestedMode: AsrOperatingMode;
  effectiveMode: AsrOperatingMode;
  state: AsrPreflightState;
  contractValidationOnly: boolean;
  fallbackActive: boolean;
  canTranscribe: boolean;
  realModelReady: boolean;
  summary: string;
  blockers: string[];
  warnings: string[];
}

export interface AsrModelStatusPayload {
  service: "asr";
  requestedBackend: string;
  activeBackend: "stub" | "faster-whisper";
  defaultPreset: string;
  activePreset: string | null;
  warmupOnStartup: boolean;
  availablePresets: string[];
  supportsPartialTranscripts: boolean;
  runtime: AsrServiceHealthPayload["runtime"];
  queue: AsrServiceHealthPayload["queue"];
  model: ServiceModelArtifactStatus;
  preflight: AsrPreflightStatus;
  lifecycle: ServiceLifecycleStatus;
  lastError?: AsrServiceHealthPayload["lastError"];
}

export interface RewriteModelStatusPayload {
  service: "rewrite";
  backend: string;
  defaultRewriteStrength: RewriteRequestPayload["rewriteStrength"];
  defaultFormattingMode: RewriteRequestPayload["formattingMode"];
  warmupOnStartup: boolean;
  supportedFormattingModes: RewriteServiceHealthPayload["supportedFormattingModes"];
  runtime: RewriteServiceHealthPayload["runtime"];
  queue: RewriteServiceHealthPayload["queue"];
  model: ServiceModelArtifactStatus;
  lifecycle: ServiceLifecycleStatus;
  passthroughOnly: boolean;
  lastError?: RewriteServiceHealthPayload["lastError"];
}

export interface AsrWarmupResponse {
  status: "accepted";
  service: "asr";
  warmed: boolean;
  selectedPreset: string;
  modelName: string | null;
  modelPath: string | null;
  preflight: AsrPreflightStatus;
  note: string;
}

export interface RewriteWarmupResponse {
  status: "accepted";
  service: "rewrite";
  warmed: boolean;
  selectedRewriteStrength: RewriteRequestPayload["rewriteStrength"];
  selectedFormattingMode: RewriteRequestPayload["formattingMode"];
  modelName: string | null;
  modelPath: string | null;
  note: string;
}

export interface AsrRestartResponse {
  status: "ok";
  service: "asr";
  restarted: boolean;
  warmed: boolean;
  activeBackend: "stub" | "faster-whisper";
  selectedPreset: string;
  restartCount: number;
  preflight: AsrPreflightStatus;
  note: string;
}

export interface AsrPreflightSnapshot {
  health: AsrServiceHealthPayload;
  modelStatus: AsrModelStatusPayload;
  readyForEndUserDictation: boolean;
  contractValidationOnly: boolean;
  canTranscribe: boolean;
  summary: string;
  blockers: string[];
  warnings: string[];
}

export interface RewriteRestartResponse {
  status: "ok";
  service: "rewrite";
  restarted: boolean;
  warmed: boolean;
  restartCount: number;
  selectedRewriteStrength: RewriteRequestPayload["rewriteStrength"];
  selectedFormattingMode: RewriteRequestPayload["formattingMode"];
  note: string;
}

export const FLOWFREE_ENDPOINTS = {
  asr: {
    protocol: "http",
    host: FLOWFREE_LOCAL_HOST,
    port: FLOWFREE_PORTS.asrHttp,
    path: "/health",
  },
  rewrite: {
    protocol: "http",
    host: FLOWFREE_LOCAL_HOST,
    port: FLOWFREE_PORTS.rewriteHttp,
    path: "/health",
  },
} as const satisfies Record<ServiceName, LocalServiceEndpoint>;

export function buildServiceUrl(endpoint: LocalServiceEndpoint, overridePath?: string): string {
  const effectivePath = overridePath ?? endpoint.path;
  return `${endpoint.protocol}://${endpoint.host}:${endpoint.port}${effectivePath}`;
}

function withOptionalSignal<T extends RequestInit>(init: T, signal?: AbortSignal): T {
  return {
    ...init,
    ...(signal ? { signal } : {}),
  };
}

async function readResponseErrorDetail(response: Response): Promise<string | null> {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      const payload = (await response.json()) as {
        detail?: unknown;
        message?: unknown;
        error?: unknown;
        requestId?: unknown;
      };
      const requestId =
        typeof payload.requestId === "string" && payload.requestId.trim()
          ? payload.requestId.trim()
          : null;
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        return requestId ? `${payload.detail.trim()} (requestId: ${requestId})` : payload.detail.trim();
      }
      if (typeof payload.message === "string" && payload.message.trim()) {
        return requestId
          ? `${payload.message.trim()} (requestId: ${requestId})`
          : payload.message.trim();
      }
      if (typeof payload.error === "string" && payload.error.trim()) {
        return requestId ? `${payload.error.trim()} (requestId: ${requestId})` : payload.error.trim();
      }
      if (requestId) {
        return `requestId: ${requestId}`;
      }
    } catch {
      // Ignore JSON parsing failures and fall back to plain text.
    }
  }

  try {
    const text = (await response.text()).trim();
    return text || null;
  } catch {
    return null;
  }
}

async function buildHttpError(response: Response, prefix: string): Promise<Error> {
  const detail = await readResponseErrorDetail(response);
  const requestId = response.headers.get("x-flowfree-request-id")?.trim();
  return new Error(
    `${prefix}: ${response.status} ${response.statusText}${detail ? ` - ${detail}` : ""}${requestId && !detail?.includes(requestId) ? ` (requestId: ${requestId})` : ""}`,
  );
}

function buildTransportError(prefix: string, error: unknown): Error {
  if (error instanceof Error) {
    return new Error(`${prefix}: ${error.message}`);
  }

  return new Error(`${prefix}: ${String(error)}`);
}

async function getJson<T>(url: string, options: JsonRequestOptions = {}): Promise<T> {
  const fetchImpl = options.fetch ?? globalThis.fetch;

  if (!fetchImpl) {
    throw new Error(`Fetch is not available for ${url}`);
  }

  let response: Response;
  try {
    response = await fetchImpl(
      url,
      withOptionalSignal(
        {
          headers: {
            accept: "application/json",
          },
        },
        options.signal,
      ),
    );
  } catch (error) {
    throw buildTransportError(`GET ${url} failed`, error);
  }

  if (!response.ok) {
    throw await buildHttpError(response, `Request failed for ${url}`);
  }

  return (await response.json()) as T;
}

async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  options: JsonRequestOptions = {},
): Promise<T> {
  const fetchImpl = options.fetch ?? globalThis.fetch;

  if (!fetchImpl) {
    throw new Error(`Fetch is not available for ${url}`);
  }

  let response: Response;
  try {
    response = await fetchImpl(
      url,
      withOptionalSignal(
        {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        },
        options.signal,
      ),
    );
  } catch (error) {
    throw buildTransportError(`POST ${url} failed`, error);
  }

  if (!response.ok) {
    throw await buildHttpError(response, `Request failed for ${url}`);
  }

  return (await response.json()) as T;
}

export function getAsrHealth(options?: FlowFreeFetchOptions): Promise<AsrServiceHealthPayload> {
  return getJson(buildServiceUrl(FLOWFREE_ENDPOINTS.asr), options);
}

export function getRewriteHealth(
  options?: FlowFreeFetchOptions,
): Promise<RewriteServiceHealthPayload> {
  return getJson(buildServiceUrl(FLOWFREE_ENDPOINTS.rewrite), options);
}

export function getAsrModelStatus(options?: JsonRequestOptions): Promise<AsrModelStatusPayload> {
  return getJson(buildServiceUrl(FLOWFREE_ENDPOINTS.asr, "/model/status"), options);
}

export function summarizeAsrPreflight(input: {
  health: AsrServiceHealthPayload;
  modelStatus: AsrModelStatusPayload;
}): AsrPreflightSnapshot {
  return {
    health: input.health,
    modelStatus: input.modelStatus,
    readyForEndUserDictation:
      input.modelStatus.preflight.realModelReady &&
      input.modelStatus.preflight.state === "ready" &&
      input.health.status === "ready",
    contractValidationOnly: input.modelStatus.preflight.contractValidationOnly,
    canTranscribe: input.modelStatus.preflight.canTranscribe,
    summary: input.modelStatus.preflight.summary,
    blockers: [...input.modelStatus.preflight.blockers],
    warnings: [...input.modelStatus.preflight.warnings],
  };
}

export async function getAsrPreflight(
  options: JsonRequestOptions = {},
): Promise<AsrPreflightSnapshot> {
  const [health, modelStatus] = await Promise.all([
    getAsrHealth(options),
    getAsrModelStatus(options),
  ]);

  return summarizeAsrPreflight({ health, modelStatus });
}

export function getRewriteModelStatus(
  options?: JsonRequestOptions,
): Promise<RewriteModelStatusPayload> {
  return getJson(buildServiceUrl(FLOWFREE_ENDPOINTS.rewrite, "/model/status"), options);
}

export function warmupAsr(options: AsrWarmupOptions = {}): Promise<AsrWarmupResponse> {
  return postJson(
    buildServiceUrl(FLOWFREE_ENDPOINTS.asr, "/warmup"),
    {
      modelPreset: options.modelPreset,
    },
    options,
  );
}

export function warmupRewrite(
  options: RewriteWarmupOptions = {},
): Promise<RewriteWarmupResponse> {
  return postJson(
    buildServiceUrl(FLOWFREE_ENDPOINTS.rewrite, "/warmup"),
    {
      rewriteStrength: options.rewriteStrength,
      formattingMode: options.formattingMode,
    },
    options,
  );
}

export function restartAsrService(
  options: AsrRestartOptions = {},
): Promise<AsrRestartResponse> {
  return postJson(
    buildServiceUrl(FLOWFREE_ENDPOINTS.asr, "/restart"),
    {
      warm: options.warm ?? true,
      modelPreset: options.modelPreset,
    },
    options,
  );
}

export function restartRewriteService(
  options: RewriteRestartOptions = {},
): Promise<RewriteRestartResponse> {
  return postJson(
    buildServiceUrl(FLOWFREE_ENDPOINTS.rewrite, "/restart"),
    {
      warm: options.warm ?? true,
      rewriteStrength: options.rewriteStrength,
      formattingMode: options.formattingMode,
    },
    options,
  );
}

export async function transcribeAudio(
  options: TranscribeAudioOptions,
): Promise<AsrTranscriptionResponse> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const url = buildServiceUrl(FLOWFREE_ENDPOINTS.asr, "/transcribe");

  if (!fetchImpl) {
    throw new Error("Fetch is not available for audio transcription.");
  }

  const formData = new FormData();
  const fileName = options.fileName ?? "utterance.webm";
  const mimeType = options.mimeType ?? options.audio.type;
  const audioFile =
    options.audio instanceof File
      ? options.audio
      : new File([options.audio], fileName, {
          type: mimeType || "application/octet-stream",
        });

  formData.set("utteranceId", options.utteranceId);
  formData.set("source", options.source);
  formData.set("audio", audioFile);

  let response: Response;
  try {
    response = await fetchImpl(
      url,
      withOptionalSignal(
        {
          method: "POST",
          body: formData,
        },
        options.signal,
      ),
    );
  } catch (error) {
    throw buildTransportError(`POST ${url} failed`, error);
  }

  if (!response.ok) {
    throw await buildHttpError(response, "Transcription failed");
  }

  return (await response.json()) as AsrTranscriptionResponse;
}

export async function rewriteText(options: RewriteTextOptions): Promise<RewriteResponsePayload> {
  return postJson(
    buildServiceUrl(FLOWFREE_ENDPOINTS.rewrite, "/rewrite"),
    {
      text: options.text,
      rewriteStrength: options.rewriteStrength,
      formattingMode: options.formattingMode,
      removeFillers: options.removeFillers,
    },
    options,
  );
}
