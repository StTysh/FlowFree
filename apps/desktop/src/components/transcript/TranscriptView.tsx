import { useEffect, useEffectEvent, useRef } from "react";
import type { AsrTranscriptionResponse, HotkeyChord } from "@flowfree/shared-types";
import { Panel } from "../Panel";
import { useAppStore } from "../../store/useAppStore";
import { startBrowserCapture, type BrowserCaptureSession } from "../../lib/browserCapture";
import {
  DEMO_SCENARIOS,
  createDemoTranscriptionResponse,
  type DemoScenario,
} from "../../lib/demoTranscription";
import {
  copyTextToClipboard,
  getCaptureRuntime,
  insertTextWithRuntime,
  readClipboardText,
  rewriteWithService,
  transcribeWithAsr,
} from "../../lib/desktop";
import { formatUnknownError } from "../../lib/errorFormatting";

const stateDescriptions: Record<string, string> = {
  idle: "Ready for push-to-talk capture. Continuous mode is intentionally disabled in this build.",
  recording: "Audio frames are buffering locally.",
  "speech-detected": "Local speech detection tripped and the utterance is active.",
  transcribing: "ASR service is processing the captured utterance.",
  "partial-ready": "A partial transcript preview is available.",
  "final-ready": "The latest utterance finalized and is visible below.",
  rewriting: "Local rewrite stage is running conservatively.",
  "insertion-ready": "The output is ready to be inserted.",
  inserted: "The output was inserted into the target app.",
  error: "The pipeline hit an error. Check diagnostics for the latest failure.",
};

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.round(Math.random() * 1000)}`;
}

function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function normalizeHotkeyKey(key: string) {
  const trimmed = key.trim().toLowerCase();
  return trimmed === "space" ? " " : trimmed;
}

function matchesHotkey(event: KeyboardEvent, hotkey: HotkeyChord) {
  return (
    event.ctrlKey === hotkey.modifiers.includes("ctrl") &&
    event.altKey === hotkey.modifiers.includes("alt") &&
    event.shiftKey === hotkey.modifiers.includes("shift") &&
    event.metaKey === hotkey.modifiers.includes("meta") &&
    [event.key.toLowerCase(), event.code.toLowerCase()].includes(normalizeHotkeyKey(hotkey.key))
  );
}

function formatHotkeyChord(hotkey: HotkeyChord) {
  return [...hotkey.modifiers.map((modifier) => modifier.toUpperCase()), hotkey.key].join("+");
}

function getPermissionErrorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Microphone permission was denied. Allow access and retry push-to-talk.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Microphone capture failed unexpectedly.";
}

export function TranscriptView() {
  const isDevBuild = import.meta.env.DEV;
  const engineState = useAppStore((state) => state.engineState);
  const settings = useAppStore((state) => state.settings);
  const nativeRuntimeInfo = useAppStore((state) => state.nativeRuntimeInfo);
  const partialTranscript = useAppStore((state) => state.partialTranscript);
  const finalTranscript = useAppStore((state) => state.finalTranscript);
  const rawTranscript = useAppStore((state) => state.rawTranscript);
  const rewrittenTranscript = useAppStore((state) => state.rewrittenTranscript);
  const rewriteStatus = useAppStore((state) => state.rewriteStatus);
  const rewriteDetail = useAppStore((state) => state.rewriteDetail);
  const insertionStatus = useAppStore((state) => state.insertionStatus);
  const insertionDetail = useAppStore((state) => state.insertionDetail);
  const captureRuntime = useAppStore((state) => state.captureRuntime);
  const capturePermission = useAppStore((state) => state.capturePermission);
  const audioLevel = useAppStore((state) => state.audioLevel);
  const activeUtteranceId = useAppStore((state) => state.activeUtteranceId);
  const lastSubmissionOrigin = useAppStore((state) => state.lastSubmissionOrigin);
  const lastError = useAppStore((state) => state.lastError);
  const canUndoLastInsertion = useAppStore((state) => state.canUndoLastInsertion);
  const beginCapture = useAppStore((state) => state.beginCapture);
  const markSpeechDetected = useAppStore((state) => state.markSpeechDetected);
  const updateLivePreview = useAppStore((state) => state.updateLivePreview);
  const updateAudioLevel = useAppStore((state) => state.updateAudioLevel);
  const setCapturePermission = useAppStore((state) => state.setCapturePermission);
  const beginTranscribing = useAppStore((state) => state.beginTranscribing);
  const applyTranscription = useAppStore((state) => state.applyTranscription);
  const beginRewrite = useAppStore((state) => state.beginRewrite);
  const applyRewriteResult = useAppStore((state) => state.applyRewriteResult);
  const applyRewriteFailure = useAppStore((state) => state.applyRewriteFailure);
  const applyInsertionResult = useAppStore((state) => state.applyInsertionResult);
  const undoLastDictation = useAppStore((state) => state.undoLastDictation);
  const resetCaptureSession = useAppStore((state) => state.resetCaptureSession);
  const setPipelineError = useAppStore((state) => state.setPipelineError);
  const clearPipelineError = useAppStore((state) => state.clearPipelineError);
  const recordActivity = useAppStore((state) => state.recordActivity);
  const captureSessionRef = useRef<BrowserCaptureSession | null>(null);
  const currentUtteranceIdRef = useRef<string | null>(null);
  const hotkeyHeldRef = useRef(false);
  const demoStepTimeoutsRef = useRef<number[]>([]);
  const demoIndexRef = useRef(0);

  const liveBrowserCaptureAllowed = captureRuntime !== "tauri-shell";

  const clearDemoTimeouts = useEffectEvent(() => {
    for (const timeoutId of demoStepTimeoutsRef.current) {
      window.clearTimeout(timeoutId);
    }

    demoStepTimeoutsRef.current = [];
  });

  const finalizeInsertion = useEffectEvent(async (utteranceId: string, text: string) => {
    const startedAt = performance.now();

    if (!text.trim()) {
      applyInsertionResult({
        utteranceId,
        status: "manual-copy-required",
        detail: "No finalized text was available for insertion.",
        text,
        previousClipboardText: null,
        elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
      });
      return;
    }

    const previousClipboardText =
      settings.insertionMode === "manual-copy-only" ? null : await readClipboardText();
    const insertionResult = await insertTextWithRuntime({
      text,
      mode: settings.insertionMode,
    });

    const detail =
      insertionResult.errorMessage ??
      (insertionResult.status === "manual-copy-required"
        ? "Manual copy only mode left the finalized text in the app."
        : insertionResult.status === "clipboard-fallback"
          ? "Copied the finalized text to the clipboard. Paste it manually into the target app."
          : "Insertion completed through the active runtime.");

    applyInsertionResult({
      utteranceId,
      status: insertionResult.status,
      detail,
      text,
      previousClipboardText,
      elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
    });
  });

  const finalizeUtterance = useEffectEvent(
    async (response: AsrTranscriptionResponse, origin: "service" | "demo") => {
      applyTranscription(response, origin);
      let finalizedText = response.final.raw;

      const shouldRewrite = settings.rewriteEnabled && settings.rewriteStrength !== "off";

      if (!shouldRewrite) {
        await finalizeInsertion(response.utteranceId, finalizedText);
        return;
      }

      beginRewrite({ utteranceId: response.utteranceId });

      try {
        const rewriteResponse = await rewriteWithService({
          text: response.final.raw,
          rewriteStrength: settings.rewriteStrength,
          formattingMode: settings.formattingMode,
          removeFillers: settings.fillerWordRemoval,
        });

        applyRewriteResult({
          utteranceId: response.utteranceId,
          response: rewriteResponse,
        });
        finalizedText = rewriteResponse.rewrittenText || response.final.raw;
      } catch (error) {
        const formatted = formatUnknownError(error);
        recordActivity({
          level: "warn",
          area: "rewrite",
          message: "Rewrite failed; raw transcript kept as final output.",
          detail: formatted.detail ?? formatted.message,
          utteranceId: response.utteranceId,
        });
        applyRewriteFailure({
          utteranceId: response.utteranceId,
          message:
            error instanceof Error
              ? `${error.message}. Raw transcript kept as the final output.`
              : "Rewrite failed. Raw transcript kept as the final output.",
        });
        finalizedText = response.final.raw;
      }

      await finalizeInsertion(response.utteranceId, finalizedText);
    },
  );

  const stopCapture = useEffectEvent(async () => {
    const session = captureSessionRef.current;

    if (!session) {
      return;
    }

    captureSessionRef.current = null;
    beginTranscribing();

    try {
      const result = await session.stop();

      if (!result.speechDetected) {
        setPipelineError(
          "No speech was detected in the captured audio. Try again with a clearer utterance.",
          "Capture session stopped successfully, but the local speech detector did not mark speech.",
        );
        return;
      }

      const response = await transcribeWithAsr({
        utteranceId: currentUtteranceIdRef.current ?? activeUtteranceId ?? createId("utt"),
        source: "push-to-talk",
        audio: result.audio,
        fileName: `${currentUtteranceIdRef.current ?? activeUtteranceId ?? "utterance"}.webm`,
        mimeType: result.mimeType ?? undefined,
      });

      await finalizeUtterance(response, "service");
      currentUtteranceIdRef.current = null;
    } catch (error) {
      const formatted = formatUnknownError(error);
      currentUtteranceIdRef.current = null;
      setPipelineError(
        error instanceof Error
          ? error.message
          : "The local ASR service request failed before a final transcript was produced.",
        formatted.detail,
      );
    }
  });

  const startCapture = useEffectEvent(async () => {
    if (captureSessionRef.current || engineState === "transcribing") {
      return;
    }

    if (!liveBrowserCaptureAllowed) {
      setPipelineError(
        "Tauri runtime detected, but native microphone capture is not wired into the UI yet. Browser capture remains a development fallback only.",
        "Push-to-talk was blocked intentionally because the current UI only supports browser capture.",
      );
      return;
    }

    clearDemoTimeouts();
    clearPipelineError();

    const utteranceId = createId("utt");
    currentUtteranceIdRef.current = utteranceId;
    beginCapture({
      utteranceId,
      runtime: getCaptureRuntime(),
      source: "push-to-talk",
    });

    try {
      const session = await startBrowserCapture({
        deviceId: settings.microphoneDeviceId,
        speechThreshold: Math.max(0.01, Math.min(0.1, settings.vad.speechThreshold / 20)),
        onAudioLevel: updateAudioLevel,
        onSpeechDetected: () => {
          markSpeechDetected();
          updateLivePreview("Speech detected. Keep holding push-to-talk, then release to transcribe.");
        },
      });

      captureSessionRef.current = session;
      setCapturePermission("granted");
    } catch (error) {
      const formatted = formatUnknownError(error);
      setCapturePermission(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "denied"
          : "unsupported",
      );
      setPipelineError(getPermissionErrorMessage(error), formatted.detail);
    }
  });

  const runDemo = useEffectEvent(async () => {
    if (captureSessionRef.current || engineState === "transcribing") {
      return;
    }

    clearDemoTimeouts();
    clearPipelineError();

    const scenario: DemoScenario = DEMO_SCENARIOS[demoIndexRef.current % DEMO_SCENARIOS.length];
    demoIndexRef.current += 1;
    const utteranceId = createId("demo");
    const correlationId = createId("corr");
    const startedAt = Date.now();
    currentUtteranceIdRef.current = utteranceId;

    beginCapture({
      utteranceId,
      runtime: "browser-fallback",
      source: "push-to-talk",
    });
    setCapturePermission("granted");

    scenario.partials.forEach((partial, index) => {
      const timeoutId = window.setTimeout(() => {
        if (index === 0) {
          markSpeechDetected();
        }

        updateAudioLevel(Math.min(1, 0.28 + index * 0.18));
        updateLivePreview(partial);
      }, 320 * (index + 1));

      demoStepTimeoutsRef.current.push(timeoutId);
    });

    const finalTimeoutId = window.setTimeout(() => {
      beginTranscribing();
      window.setTimeout(() => {
        void finalizeUtterance(
          createDemoTranscriptionResponse({
            utteranceId,
            correlationId,
            source: "push-to-talk",
            settings,
            scenario,
            startedAt,
          }),
          "demo",
        ).finally(() => {
          currentUtteranceIdRef.current = null;
        });
      }, 420);
    }, 320 * (scenario.partials.length + 1));

    demoStepTimeoutsRef.current.push(finalTimeoutId);
  });

  const copyRaw = useEffectEvent(async () => {
    try {
      await copyTextToClipboard(rawTranscript);
    } catch (error) {
      const formatted = formatUnknownError(error);
      setPipelineError(formatted.message, formatted.detail);
    }
  });

  const copyRewritten = useEffectEvent(async () => {
    try {
      await copyTextToClipboard(rewrittenTranscript || finalTranscript);
    } catch (error) {
      const formatted = formatUnknownError(error);
      setPipelineError(formatted.message, formatted.detail);
    }
  });

  const undoInsertion = useEffectEvent(async () => {
    try {
      await undoLastDictation();
    } catch (error) {
      const formatted = formatUnknownError(error);
      setPipelineError(formatted.message, formatted.detail);
    }
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || hotkeyHeldRef.current || isEditableTarget(event.target)) {
        return;
      }

      if (!matchesHotkey(event, settings.pushToTalkHotkey)) {
        return;
      }

      event.preventDefault();
      hotkeyHeldRef.current = true;
      void startCapture();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (!hotkeyHeldRef.current) {
        return;
      }

      const hotkeyKey = normalizeHotkeyKey(settings.pushToTalkHotkey.key);
      const releasedKey = normalizeHotkeyKey(event.key);
      const releasedCode = event.code.toLowerCase();

      if (releasedKey !== hotkeyKey && releasedCode !== hotkeyKey) {
        return;
      }

      hotkeyHeldRef.current = false;
      event.preventDefault();
      void stopCapture();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      hotkeyHeldRef.current = false;
    };
  }, [settings.pushToTalkHotkey, startCapture, stopCapture]);

  useEffect(
    () => () => {
      clearDemoTimeouts();

      const session = captureSessionRef.current;
      captureSessionRef.current = null;
      currentUtteranceIdRef.current = null;

      if (session) {
        void session.cancel().finally(() => {
          resetCaptureSession();
          updateAudioLevel(0);
        });
      }
    },
    [clearDemoTimeouts, resetCaptureSession, updateAudioLevel],
  );

  return (
    <div className="content-grid">
      <Panel
        eyebrow="Live Session"
        title="Transcript workspace"
        description={stateDescriptions[engineState]}
      >
        <div className="workspace-stack">
          <div className="control-strip">
            <button
              type="button"
              className="capture-button"
              data-recording={captureSessionRef.current ? "true" : "false"}
              disabled={!liveBrowserCaptureAllowed}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                void startCapture();
              }}
              onPointerUp={(event) => {
                event.preventDefault();
                if (captureSessionRef.current) {
                  void stopCapture();
                }
              }}
              onPointerCancel={() => {
                if (captureSessionRef.current) {
                  void stopCapture();
                }
              }}
            >
              {captureSessionRef.current ? "Release to transcribe" : "Hold to talk"}
            </button>

            {isDevBuild && liveBrowserCaptureAllowed ? (
              <button type="button" className="secondary-button" onClick={() => void runDemo()}>
                Run dev demo
              </button>
            ) : null}

            <div className="hotkey-chip">
              <strong>{formatHotkeyChord(settings.pushToTalkHotkey)}</strong>
              <span>Focused-window only</span>
            </div>
          </div>

          {!liveBrowserCaptureAllowed ? (
            <p className="inline-error">
              Native shell detected. Real native capture still needs to be wired and live-tested before push-to-talk can run here.
            </p>
          ) : null}

          <div className="capture-meta-grid">
            <article className="metric-card">
              <span>Capture runtime</span>
              <strong>{captureRuntime}</strong>
              <small>
                {captureRuntime === "tauri-shell"
                  ? "Native runtime detected; live validation still required"
                  : "Browser dev fallback only"}
              </small>
            </article>
            <article className="metric-card">
              <span>Permission</span>
              <strong>{capturePermission}</strong>
              <small>Mic access state</small>
            </article>
            <article className="metric-card">
              <span>Last origin</span>
              <strong>{lastSubmissionOrigin}</strong>
              <small>{isDevBuild ? "Service-backed or dev demo fixture" : "Service-backed only"}</small>
            </article>
            <article className="metric-card">
              <span>Active utterance</span>
              <strong>{activeUtteranceId ?? "Idle"}</strong>
              <small>{lastError ?? "No active pipeline error"}</small>
            </article>
          </div>

          {nativeRuntimeInfo?.runtime === "tauri-shell" ? (
            <div className="rewrite-banner" data-tone="pending">
              <strong>Native runtime</strong>
              <span>
                {nativeRuntimeInfo.settingsPath
                  ? `Settings path: ${nativeRuntimeInfo.settingsPath}.`
                  : "Settings path is unavailable."}{" "}
                {nativeRuntimeInfo.supportsSimulatedTyping
                  ? "Simulated typing is available."
                  : "Simulated typing is still unsupported."}
              </span>
            </div>
          ) : null}

          <div className="audio-meter" aria-label="Live audio level">
            <div className="audio-meter__bar" style={{ width: `${Math.max(4, audioLevel * 100)}%` }} />
          </div>

          {lastError ? <p className="inline-error">{lastError}</p> : null}
          <div className="rewrite-banner" data-tone={rewriteStatus}>
            <strong>Rewrite {rewriteStatus}</strong>
            <span>{rewriteDetail ?? "Rewrite status will appear here after ASR finalizes."}</span>
          </div>
          <div className="rewrite-banner" data-tone={insertionStatus}>
            <strong>Insertion {insertionStatus}</strong>
            <span>{insertionDetail ?? "Insertion status will appear here after final text is ready."}</span>
          </div>

          <div className="transcript-card" data-tone="live">
            <span className="transcript-card__label">Partial transcript</span>
            <p>{partialTranscript}</p>
          </div>
          <div className="transcript-card" data-tone="final">
            <span className="transcript-card__label">Final transcript</span>
            <p>{finalTranscript}</p>
          </div>
        </div>
      </Panel>

      <Panel
        eyebrow="Compare"
        title="Raw vs cleanup output"
        description="Raw and cleanup surfaces stay separate so rewrite failures can fall back cleanly without hiding what ASR produced."
      >
        <div className="comparison-grid">
          <article className="transcript-card">
            <div className="transcript-card__header">
              <span className="transcript-card__label">Raw</span>
              <button type="button" className="ghost-button" onClick={() => void copyRaw()}>
                Copy raw
              </button>
            </div>
            <p>{rawTranscript || "Raw transcript appears here once the current utterance finalizes."}</p>
          </article>
          <article className="transcript-card">
            <div className="transcript-card__header">
              <span className="transcript-card__label">Rewritten</span>
              <button type="button" className="ghost-button" onClick={() => void copyRewritten()}>
                Copy cleaned
              </button>
            </div>
            <p>
              {rewrittenTranscript ||
                "Cleaned transcript output appears here after rewrite completes or falls back to the raw transcript."}
            </p>
          </article>
        </div>

        <div className="settings-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={!canUndoLastInsertion}
            onClick={() => void undoInsertion()}
          >
            Undo last dictation
          </button>
          <span className="settings-actions__status" data-tone={canUndoLastInsertion ? "saved" : "idle"}>
            {canUndoLastInsertion ? "Clipboard and app state can be restored." : "No insertion to undo yet."}
          </span>
        </div>
      </Panel>
    </div>
  );
}
