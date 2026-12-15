import { useMemo } from 'react';
import { buildPriceData } from '../../domain/metrics';
import { tickFormatter, windowLabel } from '../../domain/timeWindows';
import type { TimeWindow } from '../../domain/types';
import { useHistory } from '../../hooks/useMarketData';
import { ChartCard } from '../charts/ChartCard';
import { LazyComparisonChart } from '../charts/LazyComparisonChart';

interface CustomCompanyPanelProps {
  symbol: string;
  window: TimeWindow;
}

/** Price chart for one user-selected company, in the dashboard's current time window. */
export function CustomCompanyPanel({ symbol, window }: CustomCompanyPanelProps) {
  const { data, error, loading, retry } = useHistory(symbol, window);

  const chartData = useMemo(() => (data ? buildPriceData(data) : []), [data]);
  const symbols = useMemo(() => [symbol], [symbol]);
  const formatTick = useMemo(() => tickFormatter(window), [window]);

  return (
    <ChartCard
      title={`${symbol} price`}
      subtitle={windowLabel(window)}
      loading={loading}
      error={error}
      empty={!loading && chartData.length === 0}
      onRetry={retry}
    >
      <LazyComparisonChart data={chartData} symbols={symbols} formatTick={formatTick} tickDecimals={2} />
    </ChartCard>
  );
}
