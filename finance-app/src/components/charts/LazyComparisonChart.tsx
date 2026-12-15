import { lazy, Suspense, type ComponentProps } from 'react';

// Lazy-loaded so the chart library is split out of the main bundle.
const ComparisonChart = lazy(() =>
  import('./ComparisonChart').then((m) => ({ default: m.ComparisonChart })),
);

/** Suspense-wrapped chart shared by every panel that draws a line chart. */
export function LazyComparisonChart(props: ComponentProps<typeof ComparisonChart>) {
  return (
    <Suspense fallback={<p role="status" className="card-state">Loading chart…</p>}>
      <ComparisonChart {...props} />
    </Suspense>
  );
}
