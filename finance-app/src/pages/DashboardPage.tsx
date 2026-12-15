import { useState } from 'react';
import { useMarketData } from '../services/ProviderContext';
import { ErrorBoundary } from '../components/layout/ErrorBoundary';
import { ComparisonPanel } from '../components/dashboard/ComparisonPanel';
import { SummaryCard } from '../components/dashboard/SummaryCard';
import { WindowTabs } from '../components/dashboard/WindowTabs';
import { COMPANIES } from '../config/companies';
import type { TimeWindow } from '../domain/types';

export function DashboardPage() {
  const [window, setWindow] = useState<TimeWindow>('1D');
  const isDemo = useMarketData().isDemo === true;

  return (
    <main className="page">
      <h1>Market Dashboard</h1>
      <p className="lead">
        IBM compared with major competitors.
        {isDemo && <span className="badge">Demo data</span>}
      </p>

      <WindowTabs value={window} onChange={setWindow} />

      <div className="summary-grid">
        {COMPANIES.map((company) => (
          <ErrorBoundary key={company.symbol}>
            <SummaryCard company={company} />
          </ErrorBoundary>
        ))}
      </div>

      <ErrorBoundary>
        <ComparisonPanel window={window} />
      </ErrorBoundary>
    </main>
  );
}
