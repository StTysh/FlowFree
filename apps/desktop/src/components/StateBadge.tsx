import { type EngineState, type ServiceHealth } from "../lib/contracts";

interface StateBadgeProps {
  label: string;
  tone: ServiceHealth | EngineState;
  detail?: string;
}

export function StateBadge({ label, tone, detail }: StateBadgeProps) {
  return (
    <div className="state-badge" data-tone={tone}>
      <span className="state-badge__label">{label}</span>
      {detail ? <span className="state-badge__detail">{detail}</span> : null}
    </div>
  );
}
