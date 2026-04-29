import { Panel } from "../Panel";
import { useAppStore } from "../../store/useAppStore";

export function HistoryView() {
  const history = useAppStore((state) => state.history);

  return (
    <Panel
      eyebrow="Utterance Trail"
      title="Transcript history"
      description="Milestone 4 keeps rewrite and insertion outcomes on each utterance and persists this trail locally across reloads."
    >
      <div className="history-list">
        {history.map((entry) => (
          <article key={entry.id} className="history-row">
            <div className="history-row__meta">
              <strong>{entry.id}</strong>
              <span>{new Date(entry.timestamp).toLocaleString()}</span>
              <span>{entry.source}</span>
              <span>{entry.insertionStatus}</span>
              <span>{entry.rewriteStatus}</span>
            </div>
            <div className="history-row__content">
              <p>{entry.rawTranscript}</p>
              <p>{entry.rewrittenTranscript}</p>
              <small>{entry.insertionDetail}</small>
              <small>{entry.rewriteDetail}</small>
            </div>
          </article>
        ))}
      </div>
    </Panel>
  );
}
