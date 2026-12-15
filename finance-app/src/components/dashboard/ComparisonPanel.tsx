import { lazy, Suspense, useMemo } from 'react';
import { COMPANIES } from '../../config/companies';
import { buildComparisonData } from '../../domain/metrics';
import type { TimeWindow } from '../../domain/types';
import { useHistories } from '../../hooks/useMarketData';
import { ChartCard } from '../charts/ChartCard';

// Lazy-loaded so the chart library is split out of the main bundle.
const ComparisonChart = lazy(() =>
  import('../charts/ComparisonChart').then((m) => ({ default: m.ComparisonChart })),
);

const TITLES: Record<TimeWindow, string> = {
  '1D': 'Current day — relative movement',
  '7D': 'Last 7 days — relative movement',
  '1Q': 'Last quarter — relative movement',
};

const SYMBOLS = COMPANIES.map((c) => c.symbol);

function tickFormatter(window: TimeWindow): (timestamp: number) => string {
  const options: Intl.DateTimeFormatOptions =
    window === '1D' ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' };
  const format = new Intl.DateTimeFormat(undefined, options);
  return (timestamp) => format.format(timestamp);
}

/** Loads history for all tracked companies and renders one rebased comparison chart. */
export function ComparisonPanel({ window }: { window: TimeWindow }) {
  const { data, error, loading, retry } = useHistories(SYMBOLS, window);

  const chartData = useMemo(() => (data ? buildComparisonData(data.series) : []), [data]);
  const chartSymbols = useMemo(() => (data ? data.series.map((s) => s.symbol) : []), [data]);
  const formatTick = useMemo(() => tickFormatter(window), [window]);
  const failed = data?.failed ?? [];

  return (
    <ChartCard
      title={TITLES[window]}
      subtitle="Indexed to 100 at start of period"
      loading={loading}
      error={error}
      empty={!loading && chartData.length === 0}
      onRetry={retry}
    >
      {failed.length > 0 && (
        <p role="alert" className="partial-warning">
          Could not load: {failed.join(', ')}.{' '}
          <button type="button" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      <Suspense fallback={<p role="status" className="card-state">Loading chart…</p>}>
        <ComparisonChart data={chartData} symbols={chartSymbols} formatTick={formatTick} />
      </Suspense>
    </ChartCard>
  );
}
