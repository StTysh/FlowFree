import { type PropsWithChildren } from "react";

interface PanelProps extends PropsWithChildren {
  eyebrow: string;
  title: string;
  description: string;
}

export function Panel({ eyebrow, title, description, children }: PanelProps) {
  return (
    <section className="panel">
      <div className="panel__header">
        <p className="panel__eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="panel__description">{description}</p>
      </div>
      <div className="panel__body">{children}</div>
    </section>
  );
}
