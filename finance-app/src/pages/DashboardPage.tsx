import { useState } from 'react';
import { useMarketData } from '../services/ProviderContext';
import { ErrorBoundary } from '../components/layout/ErrorBoundary';
import { ComparisonPanel } from '../components/dashboard/ComparisonPanel';
import { CustomCompanyPanel } from '../components/dashboard/CustomCompanyPanel';
import { RankingTable } from '../components/dashboard/RankingTable';
import { SummaryCard } from '../components/dashboard/SummaryCard';
import { SymbolSelector } from '../components/dashboard/SymbolSelector';
import { WindowTabs } from '../components/dashboard/WindowTabs';
import { COMPANIES, COMPANY_SYMBOLS } from '../config/companies';
import type { TimeWindow } from '../domain/types';
import { useHistories } from '../hooks/useMarketData';

export function DashboardPage() {
  const [window, setWindow] = useState<TimeWindow>('1D');
  const [customSymbol, setCustomSymbol] = useState<string | null>(null);
  const isDemo = useMarketData().isDemo === true;
  // One load shared by the comparison chart and the ranking table, so they never disagree
  // and the data is requested once per window.
  const histories = useHistories(COMPANY_SYMBOLS, window);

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

      <div className="panel-grid">
        <ErrorBoundary>
          <ComparisonPanel window={window} histories={histories} />
        </ErrorBoundary>
        <ErrorBoundary>
          <RankingTable companies={COMPANIES} window={window} histories={histories} />
        </ErrorBoundary>
      </div>

      <section className="custom-company" aria-label="Chart any company">
        <h2>Chart any company</h2>
        <SymbolSelector selected={customSymbol} onSelect={setCustomSymbol} onClear={() => setCustomSymbol(null)} />
        {customSymbol && (
          <ErrorBoundary key={customSymbol}>
            <CustomCompanyPanel symbol={customSymbol} window={window} />
          </ErrorBoundary>
        )}
      </section>
    </main>
  );
}
