import { useMemo } from 'react';
import { PRIMARY_SYMBOL } from '../../config/companies';
import { formatPercentChange, rankByPercentChange } from '../../domain/metrics';
import { windowLabel } from '../../domain/timeWindows';
import type { Company, TimeWindow } from '../../domain/types';
import type { AsyncState } from '../../hooks/useAsync';
import type { HistoriesResult } from '../../hooks/useMarketData';
import { ChartCard } from '../charts/ChartCard';

interface RankingTableProps {
  companies: readonly Company[];
  window: TimeWindow;
  /** History for the tracked companies, loaded once by the page and shared with other panels. */
  histories: AsyncState<HistoriesResult> & { retry: () => void };
}

/** Companies ordered from best to worst percent change over the selected window. */
export function RankingTable({ companies, window, histories }: RankingTableProps) {
  const { data, error, loading, retry } = histories;
  const rows = useMemo(() => (data ? rankByPercentChange(companies, data.series) : []), [companies, data]);

  return (
    <ChartCard
      title="Performance ranking"
      subtitle={`${windowLabel(window)}, best to worst`}
      loading={loading}
      error={error}
      empty={!loading && rows.length === 0}
      onRetry={retry}
    >
      <table className="ranking-table">
        <caption className="visually-hidden">
          Companies ranked by percent change, {windowLabel(window)}
        </caption>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Company</th>
            <th scope="col" className="numeric">
              Change
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const trend = row.changePercent === null ? 'na' : row.changePercent > 0 ? 'up' : row.changePercent < 0 ? 'down' : 'flat';
            const isPrimary = row.symbol === PRIMARY_SYMBOL;
            return (
              <tr key={row.symbol} className={isPrimary ? 'ranking-row ranking-row--primary' : 'ranking-row'}>
                <td>{row.rank ?? '—'}</td>
                <th scope="row">
                  {row.name} <span className="symbol">{row.symbol}</span>
                  {isPrimary && <span className="visually-hidden"> (highlighted)</span>}
                </th>
                <td className={`numeric delta delta--${trend}`}>
                  {row.changePercent === null ? (
                    'Unavailable'
                  ) : (
                    <>
                      <span aria-hidden="true">{trend === 'up' ? '▲ ' : trend === 'down' ? '▼ ' : ''}</span>
                      {formatPercentChange(row.changePercent)}
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ChartCard>
  );
}
