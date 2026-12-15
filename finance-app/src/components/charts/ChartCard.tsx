import type { ReactNode } from 'react';
import { toUserMessage } from '../../domain/errors';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  loading: boolean;
  error?: unknown;
  empty?: boolean;
  onRetry?: () => void;
  children: ReactNode;
}

/** Reusable card that owns loading / error / empty states for any chart or content. */
export function ChartCard({ title, subtitle, loading, error, empty, onRetry, children }: ChartCardProps) {
  let body: ReactNode;
  if (loading) {
    body = <p role="status" className="card-state">Loading…</p>;
  } else if (error) {
    body = (
      <div role="alert" className="card-state card-state--error">
        <p>{toUserMessage(error)}</p>
        {onRetry && (
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    );
  } else if (empty) {
    body = <p className="card-state">No data available.</p>;
  } else {
    body = children;
  }

  return (
    <section className="card" aria-label={title}>
      <header className="card-header">
        <h2>{title}</h2>
        {subtitle && <span className="card-subtitle">{subtitle}</span>}
      </header>
      <div className="card-body">{body}</div>
    </section>
  );
}
