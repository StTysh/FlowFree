import { startTransition, useEffect, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { StateBadge } from "./components/StateBadge";
import { TranscriptView } from "./components/transcript/TranscriptView";
import { SettingsView } from "./components/settings/SettingsView";
import { DiagnosticsView } from "./components/diagnostics/DiagnosticsView";
import { HistoryView } from "./components/history/HistoryView";
import { fetchBootstrapPayload } from "./lib/desktop";
import { formatUnknownError } from "./lib/errorFormatting";
import { useAppStore } from "./store/useAppStore";

function App() {
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const currentRoute = useAppStore((state) => state.currentRoute);
  const setRoute = useAppStore((state) => state.setRoute);
  const hydrate = useAppStore((state) => state.hydrate);
  const engineState = useAppStore((state) => state.engineState);
  const serviceBadges = useAppStore((state) => state.serviceBadges);
  const nativeRuntimeInfo = useAppStore((state) => state.nativeRuntimeInfo);
  const recordActivity = useAppStore((state) => state.recordActivity);
  const setPipelineError = useAppStore((state) => state.setPipelineError);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const payload = await fetchBootstrapPayload();

        if (!active) {
          return;
        }

        startTransition(() => {
          hydrate(payload);
          setIsBootstrapping(false);
        });
      } catch (error) {
        const formatted = formatUnknownError(error);

        if (!active) {
          return;
        }

        recordActivity({
          level: "error",
          area: "system",
          message: "Desktop bootstrap failed.",
          detail: formatted.detail ?? formatted.message,
        });
        setPipelineError("Desktop bootstrap failed. Check diagnostics and service availability.", formatted.detail);
        setIsBootstrapping(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [hydrate, recordActivity, setPipelineError]);

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      recordActivity({
        level: "error",
        area: "system",
        message: event.message || "Unhandled browser error",
        detail:
          [
            event.filename ? `file: ${event.filename}:${event.lineno}:${event.colno}` : null,
            event.error instanceof Error ? event.error.stack ?? event.error.message : null,
          ]
            .filter(Boolean)
            .join("\n") || null,
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const formatted = formatUnknownError(event.reason);
      recordActivity({
        level: "error",
        area: "system",
        message: `Unhandled promise rejection: ${formatted.message}`,
        detail: formatted.detail,
      });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [recordActivity]);

  return (
    <div className="app-shell">
      <Sidebar currentRoute={currentRoute} onNavigate={setRoute} />
      <main className="app-main">
        <header className="app-header">
          <div>
            <p className="app-header__eyebrow">Current State Audit</p>
            <h1>FlowFree desktop workbench</h1>
            <p className="app-header__copy">
              This build is a development workbench for local dictation. The working path is browser fallback capture plus local ASR and rewrite service probes; native desktop capabilities still require validation.
            </p>
          </div>
          <div className="header-status">
            <StateBadge label="Engine" tone={engineState} detail={engineState} />
            {serviceBadges.map((badge) => (
              <StateBadge
                key={badge.id}
                label={badge.label}
                tone={badge.health}
                detail={badge.detail}
              />
            ))}
          </div>
        </header>

        <div className="status-banner" data-ready={!isBootstrapping}>
          <strong>{isBootstrapping ? "Bootstrapping shell" : "Shell ready"}</strong>
          <span>
            {isBootstrapping
              ? "Loading desktop state and probing the local services."
              : nativeRuntimeInfo?.runtime === "tauri-shell"
                ? "Tauri runtime detected. Native capture, insertion, and device control still need live validation."
                : "Browser dev fallback is active. Clipboard/manual copy are the only trustworthy insertion paths right now."}
          </span>
        </div>

        {currentRoute === "transcript" ? <TranscriptView /> : null}
        {currentRoute === "history" ? <HistoryView /> : null}
        {currentRoute === "settings" ? <SettingsView /> : null}
        {currentRoute === "diagnostics" ? <DiagnosticsView /> : null}
      </main>
    </div>
  );
}

export default App;
