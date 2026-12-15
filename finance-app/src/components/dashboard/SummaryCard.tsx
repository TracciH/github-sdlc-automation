import { toUserMessage } from '../../domain/errors';
import type { Company } from '../../domain/types';
import { useQuote } from '../../hooks/useMarketData';

export function SummaryCard({ company }: { company: Company }) {
  const { data, error, loading, retry } = useQuote(company.symbol);

  return (
    <article className="summary-card" aria-label={`${company.name} summary`}>
      <h3>
        {company.name} <span className="symbol">{company.symbol}</span>
      </h3>
      {loading && <p role="status">Loading…</p>}
      {!loading && error !== undefined && (
        <div role="alert">
          <p>{toUserMessage(error)}</p>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {data && (
        <>
          <p className="price">
            {data.price.toFixed(2)} <small>{data.currency}</small>
          </p>
          <p className={data.change >= 0 ? 'delta delta--up' : 'delta delta--down'}>
            {data.change >= 0 ? '▲' : '▼'} {data.change.toFixed(2)} ({data.changePercent.toFixed(2)}%)
          </p>
        </>
      )}
    </article>
  );
}
