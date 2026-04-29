import { useEffect, useState } from "react";
import { Panel } from "../Panel";
import {
  copyTextToClipboard,
  fetchServiceProbeSnapshot,
  restartLocalServices,
  type ServiceProbeSnapshot,
  warmupLocalServices,
} from "../../lib/desktop";
import { formatUnknownError } from "../../lib/errorFormatting";
import { useAppStore } from "../../store/useAppStore";

export function DiagnosticsView() {
  const [serviceSnapshot, setServiceSnapshot] = useState<ServiceProbeSnapshot | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [serviceActionStatus, setServiceActionStatus] = useState<string>("No service action run yet.");
  const diagnostics = useAppStore((state) => state.diagnostics);
  const activityLog = useAppStore((state) => state.activityLog);
  const badges = useAppStore((state) => state.serviceBadges);
  const settings = useAppStore((state) => state.settings);
  const captureRuntime = useAppStore((state) => state.captureRuntime);
  const nativeRuntimeInfo = useAppStore((state) => state.nativeRuntimeInfo);
  const capturePermission = useAppStore((state) => state.capturePermission);
  const lastSubmissionOrigin = useAppStore((state) => state.lastSubmissionOrigin);
  const lastTransport = useAppStore((state) => state.lastTransport);
  const lastError = useAppStore((state) => state.lastError);
  const activeUtteranceId = useAppStore((state) => state.activeUtteranceId);
  const rewriteStatus = useAppStore((state) => state.rewriteStatus);
  const rewriteDetail = useAppStore((state) => state.rewriteDetail);
  const insertionStatus = useAppStore((state) => state.insertionStatus);
  const insertionDetail = useAppStore((state) => state.insertionDetail);
  const canUndoLastInsertion = useAppStore((state) => state.canUndoLastInsertion);
  const clearActivityLog = useAppStore((state) => state.clearActivityLog);
  const recordActivity = useAppStore((state) => state.recordActivity);

  useEffect(() => {
    let active = true;

    void (async () => {
      setIsRefreshing(true);
      try {
        const nextSnapshot = await fetchServiceProbeSnapshot();

        if (active) {
          setServiceSnapshot(nextSnapshot);
        }
      } catch (error) {
        const formatted = formatUnknownError(error);
        if (active) {
          setServiceActionStatus("Initial service probe failed. Check logs for details.");
        }
        recordActivity({
          level: "error",
          area: "system",
          message: "Initial diagnostics service probe failed.",
          detail: formatted.detail ?? formatted.message,
        });
      } finally {
        if (active) {
          setIsRefreshing(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [recordActivity]);

  const refreshServiceSnapshot = async () => {
    setIsRefreshing(true);

    try {
      setServiceSnapshot(await fetchServiceProbeSnapshot());
      recordActivity({
        level: "info",
        area: "system",
        message: "Service probe snapshot refreshed.",
      });
    } catch (error) {
      const formatted = formatUnknownError(error);
      setServiceActionStatus("Refresh failed. Check logs for details.");
      recordActivity({
        level: "error",
        area: "system",
        message: "Service probe refresh failed.",
        detail: formatted.detail ?? formatted.message,
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const runServiceWarmup = async () => {
    setIsRefreshing(true);
    setServiceActionStatus("Warming the local ASR and rewrite runtimes.");

    try {
      await warmupLocalServices({
        asrModelPreset: settings.asrModelPreset,
        rewriteStrength: settings.rewriteStrength,
        formattingMode: settings.formattingMode,
      });
      setServiceSnapshot(await fetchServiceProbeSnapshot());
      setServiceActionStatus("Warmup completed for the local ASR and rewrite runtimes.");
    } catch (error) {
      const formatted = formatUnknownError(error);
      setServiceActionStatus(
        formatted.message,
      );
      recordActivity({
        level: "error",
        area: "system",
        message: "Local service warmup failed.",
        detail: formatted.detail ?? formatted.message,
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const runServiceRestart = async () => {
    setIsRefreshing(true);
    setServiceActionStatus("Restarting the local ASR and rewrite runtimes.");

    try {
      await restartLocalServices({
        asrModelPreset: settings.asrModelPreset,
        rewriteStrength: settings.rewriteStrength,
        formattingMode: settings.formattingMode,
      });
      setServiceSnapshot(await fetchServiceProbeSnapshot());
      setServiceActionStatus("Restarted the local ASR and rewrite runtimes from current settings.");
    } catch (error) {
      const formatted = formatUnknownError(error);
      setServiceActionStatus(
        formatted.message,
      );
      recordActivity({
        level: "error",
        area: "system",
        message: "Local service restart failed.",
        detail: formatted.detail ?? formatted.message,
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const copyActivityLog = async () => {
    try {
      await copyTextToClipboard(JSON.stringify(activityLog, null, 2));
      recordActivity({
        level: "info",
        area: "system",
        message: "Copied activity log JSON to the clipboard.",
      });
    } catch (error) {
      const formatted = formatUnknownError(error);
      recordActivity({
        level: "error",
        area: "system",
        message: "Copying activity log failed.",
        detail: formatted.detail ?? formatted.message,
      });
    }
  };

  return (
    <div className="content-grid">
      <Panel
        eyebrow="Latency"
        title="Diagnostics snapshot"
        description="The desktop slice records the latest pipeline timings, but several values still come from browser fallback behavior or service responses rather than a fully native pipeline."
      >
        <div className="metric-grid">
          {diagnostics.map((metric) => (
            <article key={metric.id} className="metric-card">
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
              <small>Target {metric.target}</small>
            </article>
          ))}
        </div>
      </Panel>

      <Panel
        eyebrow="Services"
        title="Dependency readiness"
        description="These controls probe the local ASR and rewrite HTTP services. They do not prove that the native desktop runtime is fully integrated."
      >
        <div className="settings-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => void refreshServiceSnapshot()}
            disabled={isRefreshing}
          >
            {isRefreshing ? "Refreshing service probes" : "Refresh service probes"}
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void runServiceWarmup()}
            disabled={isRefreshing}
          >
            Warm local services
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void runServiceRestart()}
            disabled={isRefreshing}
          >
            Restart local services
          </button>
          <span className="settings-actions__status" data-tone={isRefreshing ? "idle" : "saved"}>
            {serviceActionStatus}
          </span>
        </div>

        <div className="service-list">
          {badges.map((badge) => (
            <article key={badge.id} className="service-row">
              <div>
                <strong>{badge.label}</strong>
                <p>{badge.detail}</p>
              </div>
              <span className="service-row__health" data-tone={badge.health}>
                {badge.health}
              </span>
            </article>
          ))}
        </div>

        {serviceSnapshot ? (
          <div className="metric-grid">
            <article className="metric-card">
              <span>ASR model</span>
              <strong>{serviceSnapshot.asr.modelStatus?.model.resolvedName ?? serviceSnapshot.asr.health?.runtime.modelName ?? "Unavailable"}</strong>
              <small>
                {serviceSnapshot.asr.modelStatus
                  ? `${serviceSnapshot.asr.modelStatus.model.presence} / ${serviceSnapshot.asr.modelStatus.runtime.device}`
                  : serviceSnapshot.asr.health?.runtime.device ?? serviceSnapshot.asr.error ?? "Unknown device"}
              </small>
            </article>
            <article className="metric-card">
              <span>ASR queue</span>
              <strong>
                {serviceSnapshot.asr.health
                  ? `${serviceSnapshot.asr.health.queue.activeUtterances}/${serviceSnapshot.asr.health.queue.maxConcurrent}`
                  : "Unavailable"}
              </strong>
              <small>
                {serviceSnapshot.asr.health
                  ? `${serviceSnapshot.asr.health.queue.pendingUtterances} pending / ${serviceSnapshot.asr.health.runtime.warm ? "warm" : "cold"}`
                  : serviceSnapshot.asr.error ?? "Probe unavailable"}
              </small>
            </article>
            <article className="metric-card">
              <span>Rewrite model</span>
              <strong>{serviceSnapshot.rewrite.modelStatus?.model.resolvedName ?? serviceSnapshot.rewrite.health?.runtime.modelName ?? "Unavailable"}</strong>
              <small>
                {serviceSnapshot.rewrite.modelStatus
                  ? `${serviceSnapshot.rewrite.modelStatus.model.presence} / ${serviceSnapshot.rewrite.modelStatus.runtime.device}`
                  : serviceSnapshot.rewrite.health?.runtime.device ?? serviceSnapshot.rewrite.error ?? "Unknown device"}
              </small>
            </article>
            <article className="metric-card">
              <span>Rewrite queue</span>
              <strong>
                {serviceSnapshot.rewrite.health
                  ? `${serviceSnapshot.rewrite.health.queue.activeUtterances}/${serviceSnapshot.rewrite.health.queue.maxConcurrent}`
                  : "Unavailable"}
              </strong>
              <small>
                {serviceSnapshot.rewrite.health
                  ? `${serviceSnapshot.rewrite.health.queue.pendingUtterances} pending / ${serviceSnapshot.rewrite.health.runtime.warm ? "warm" : "cold"}`
                  : serviceSnapshot.rewrite.error ?? "Probe unavailable"}
              </small>
            </article>
          </div>
        ) : null}

        {serviceSnapshot?.asr.modelStatus || serviceSnapshot?.rewrite.modelStatus ? (
          <div className="service-list">
            {serviceSnapshot.asr.modelStatus ? (
              <article className="service-row">
                <div>
                  <strong>ASR lifecycle</strong>
                  <p>
                    backend {serviceSnapshot.asr.modelStatus.activeBackend} / preset{" "}
                    {serviceSnapshot.asr.modelStatus.activePreset ?? serviceSnapshot.asr.modelStatus.defaultPreset}
                  </p>
                  <p>
                    warmups {serviceSnapshot.asr.modelStatus.lifecycle.lastWarmupAt ?? "none"} / restarts{" "}
                    {serviceSnapshot.asr.modelStatus.lifecycle.restartCount}
                  </p>
                </div>
                <span className="service-row__health" data-tone={serviceSnapshot.asr.modelStatus.runtime.warm ? "ready" : "warming"}>
                  {serviceSnapshot.asr.modelStatus.runtime.warm ? "warm" : "cold"}
                </span>
              </article>
            ) : null}
            {serviceSnapshot.asr.modelStatus ? (
              <article className="service-row">
                <div>
                  <strong>ASR preflight</strong>
                  <p>{serviceSnapshot.asr.modelStatus.preflight.summary}</p>
                  <p>
                    {serviceSnapshot.asr.modelStatus.preflight.realModelReady
                      ? "Real model ready."
                      : "Real model not ready yet."}{" "}
                    {serviceSnapshot.asr.modelStatus.preflight.blockers.length > 0
                      ? `Blockers: ${serviceSnapshot.asr.modelStatus.preflight.blockers.join(" | ")}`
                      : "No blockers reported."}
                  </p>
                  {serviceSnapshot.asr.modelStatus.preflight.warnings.length > 0 ? (
                    <p>Warnings: {serviceSnapshot.asr.modelStatus.preflight.warnings.join(" | ")}</p>
                  ) : null}
                </div>
                <span
                  className="service-row__health"
                  data-tone={
                    serviceSnapshot.asr.modelStatus.preflight.state === "ready"
                      ? "ready"
                      : serviceSnapshot.asr.modelStatus.preflight.state === "needs-warmup"
                        ? "warming"
                        : "degraded"
                  }
                >
                  {serviceSnapshot.asr.modelStatus.preflight.state}
                </span>
              </article>
            ) : null}
            {serviceSnapshot.rewrite.modelStatus ? (
              <article className="service-row">
                <div>
                  <strong>Rewrite lifecycle</strong>
                  <p>
                    backend {serviceSnapshot.rewrite.modelStatus.backend} / strength{" "}
                    {serviceSnapshot.rewrite.modelStatus.defaultRewriteStrength}
                  </p>
                  <p>
                    warmups {serviceSnapshot.rewrite.modelStatus.lifecycle.lastWarmupAt ?? "none"} / restarts{" "}
                    {serviceSnapshot.rewrite.modelStatus.lifecycle.restartCount}
                  </p>
                </div>
                <span className="service-row__health" data-tone={serviceSnapshot.rewrite.modelStatus.runtime.warm ? "ready" : "warming"}>
                  {serviceSnapshot.rewrite.modelStatus.runtime.warm ? "warm" : "cold"}
                </span>
              </article>
            ) : null}
          </div>
        ) : null}

        {nativeRuntimeInfo ? (
          <div className="service-list">
            <article className="service-row">
              <div>
                <strong>Runtime capabilities</strong>
                <p>
                  {nativeRuntimeInfo.runtime} / capture {nativeRuntimeInfo.captureRuntime} / microphones{" "}
                  {nativeRuntimeInfo.availableMicrophoneCount}
                </p>
                <p>
                  clipboard insertion {nativeRuntimeInfo.supportsClipboardInsertion ? "yes" : "no"} / simulated typing{" "}
                  {nativeRuntimeInfo.supportsSimulatedTyping ? "yes" : "no"} / global hotkeys{" "}
                  {nativeRuntimeInfo.supportsGlobalHotkeys ? "yes" : "no"}
                </p>
              </div>
              <span className="service-row__health" data-tone={nativeRuntimeInfo.runtime === "tauri-shell" ? "ready" : "warming"}>
                {nativeRuntimeInfo.runtime}
              </span>
            </article>
            {nativeRuntimeInfo.settingsPath ? (
              <article className="service-row">
                <div>
                  <strong>Settings persistence</strong>
                  <p>{nativeRuntimeInfo.settingsPath}</p>
                  <p>
                    {nativeRuntimeInfo.settingsLoadedFromDisk
                      ? "Loaded from persisted settings."
                      : "Using defaults until settings are saved."}
                  </p>
                </div>
                <span className="service-row__health" data-tone={nativeRuntimeInfo.settingsError ? "degraded" : "ready"}>
                  {nativeRuntimeInfo.settingsError ? "warning" : "ok"}
                </span>
              </article>
            ) : null}
            {nativeRuntimeInfo.logPath ? (
              <article className="service-row">
                <div>
                  <strong>Native log file</strong>
                  <p>{nativeRuntimeInfo.logPath}</p>
                  <p>Desktop-side activity events are forwarded here when running under Tauri.</p>
                </div>
                <span className="service-row__health" data-tone="ready">
                  file
                </span>
              </article>
            ) : null}
            {nativeRuntimeInfo.notes.map((note, index) => (
              <article key={`runtime-note-${index}`} className="service-row">
                <div>
                  <strong>Runtime note</strong>
                  <p>{note}</p>
                </div>
                <span className="service-row__health" data-tone="warming">
                  note
                </span>
              </article>
            ))}
            {nativeRuntimeInfo.serviceRoutes.map((route) => (
              <article key={route.service} className="service-row">
                <div>
                  <strong>{route.service} loopback route</strong>
                  <p>{route.baseUrl}</p>
                  <p>
                    {route.healthPath} / {route.modelStatusPath} / {route.warmupPath} /{" "}
                    {route.restartPath}
                  </p>
                </div>
                <span className="service-row__health" data-tone="ready">
                  route
                </span>
              </article>
            ))}
          </div>
        ) : null}
      </Panel>

      <Panel
        eyebrow="Logs"
        title="Recent activity"
        description="Structured local events stay in-memory for the current session so failures, fallbacks, and runtime downgrades can be inspected quickly."
      >
        <div className="settings-actions">
          <button type="button" className="secondary-button" onClick={() => clearActivityLog()}>
            Clear session log
          </button>
          <button type="button" className="secondary-button" onClick={() => void copyActivityLog()}>
            Copy log JSON
          </button>
          <span className="settings-actions__status" data-tone={activityLog.length > 0 ? "saved" : "idle"}>
            {activityLog.length} entries
          </span>
        </div>

        <div className="service-list">
          {activityLog.length > 0 ? (
            activityLog.map((entry) => (
              <article key={entry.id} className="service-row">
                <div>
                  <strong>
                    {entry.area} / {entry.level}
                  </strong>
                  <p>{entry.message}</p>
                  {entry.detail ? <p>{entry.detail}</p> : null}
                  <p>
                    {new Date(entry.timestamp).toLocaleString()}
                    {entry.utteranceId ? ` / ${entry.utteranceId}` : ""}
                    {entry.correlationId ? ` / ${entry.correlationId}` : ""}
                  </p>
                </div>
                <span className="service-row__health" data-tone={entry.level === "error" ? "error" : entry.level === "warn" ? "degraded" : "ready"}>
                  {entry.level}
                </span>
              </article>
            ))
          ) : (
            <article className="service-row">
              <div>
                <strong>No session events yet</strong>
                <p>Run a demo utterance or push-to-talk capture to populate the local activity log.</p>
              </div>
              <span className="service-row__health" data-tone="warming">
                idle
              </span>
            </article>
          )}
        </div>
      </Panel>

      <Panel
        eyebrow="Session"
        title="Capture runtime snapshot"
        description="This view exposes the active runtime, last transport metadata, and fallback notes without opening dev tools."
      >
        <div className="metric-grid">
          <article className="metric-card">
            <span>Runtime</span>
            <strong>{captureRuntime}</strong>
            <small>Current capture bridge</small>
          </article>
          <article className="metric-card">
            <span>Permission</span>
            <strong>{capturePermission}</strong>
            <small>
              {captureRuntime === "tauri-shell"
                ? "Browser permission is irrelevant in native mode"
                : "Browser microphone access"}
            </small>
          </article>
          <article className="metric-card">
            <span>Last origin</span>
            <strong>{lastSubmissionOrigin}</strong>
            <small>Service-backed when available</small>
          </article>
          <article className="metric-card">
            <span>Active utterance</span>
            <strong>{activeUtteranceId ?? "None"}</strong>
            <small>{lastError ?? "No current pipeline error"}</small>
          </article>
          <article className="metric-card">
            <span>Rewrite status</span>
            <strong>{rewriteStatus}</strong>
            <small>{rewriteDetail ?? "No rewrite note available."}</small>
          </article>
          <article className="metric-card">
            <span>Insertion status</span>
            <strong>{insertionStatus}</strong>
            <small>{insertionDetail ?? "No insertion note available."}</small>
          </article>
          <article className="metric-card">
            <span>Undo ready</span>
            <strong>{canUndoLastInsertion ? "Yes" : "No"}</strong>
            <small>Restores app-local state and clipboard when available</small>
          </article>
        </div>

        {lastTransport ? (
          <div className="service-list">
            <article className="service-row">
              <div>
                <strong>Last transport</strong>
                <p>
                  {lastTransport.mimeType ?? "unknown"} / {lastTransport.audioBytes} bytes /{" "}
                  {lastTransport.durationMs ?? "?"} ms / {lastTransport.sampleRateHz ?? "?"} Hz
                </p>
              </div>
              <span className="service-row__health" data-tone="ready">
                {lastTransport.utteranceId}
              </span>
            </article>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
