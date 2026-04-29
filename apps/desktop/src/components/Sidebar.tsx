import { type AppRoute } from "../lib/contracts";

interface SidebarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

const navItems: Array<{ id: AppRoute; label: string; summary: string }> = [
  { id: "transcript", label: "Transcript", summary: "Live dictation shell" },
  { id: "history", label: "History", summary: "Utterance trail and undo base" },
  { id: "settings", label: "Settings", summary: "Capture, rewrite, insertion" },
  { id: "diagnostics", label: "Diagnostics", summary: "Latency and service health" },
];

export function Sidebar({ currentRoute, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand-lockup">
        <span className="brand-lockup__mark">FF</span>
        <div>
          <p className="brand-lockup__title">FlowFree</p>
          <p className="brand-lockup__subtitle">Windows dictation shell</p>
        </div>
      </div>
      <nav className="nav-list" aria-label="Primary">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className="nav-item"
            data-active={item.id === currentRoute}
            onClick={() => onNavigate(item.id)}
          >
            <span>{item.label}</span>
            <small>{item.summary}</small>
          </button>
        ))}
      </nav>
    </aside>
  );
}
