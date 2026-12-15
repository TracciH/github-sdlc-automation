import { useMemo } from 'react';
import { buildComparisonData } from '../../domain/metrics';
import { tickFormatter } from '../../domain/timeWindows';
import type { TimeWindow } from '../../domain/types';
import type { AsyncState } from '../../hooks/useAsync';
import type { HistoriesResult } from '../../hooks/useMarketData';
import { ChartCard } from '../charts/ChartCard';
import { LazyComparisonChart } from '../charts/LazyComparisonChart';

const TITLES: Record<TimeWindow, string> = {
  '1D': 'Current day — relative movement',
  '7D': 'Last 7 days — relative movement',
  '1Q': 'Last quarter — relative movement',
};

interface ComparisonPanelProps {
  window: TimeWindow;
  /** History for the tracked companies, loaded once by the page and shared with other panels. */
  histories: AsyncState<HistoriesResult> & { retry: () => void };
}

/** Renders one rebased comparison chart of the tracked companies. */
export function ComparisonPanel({ window, histories }: ComparisonPanelProps) {
  const { data, error, loading, retry } = histories;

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
      <LazyComparisonChart data={chartData} symbols={chartSymbols} formatTick={formatTick} />
    </ChartCard>
  );
}
