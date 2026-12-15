import { FinanceError } from './errors';
import type { Company, PricePoint, Series } from './types';

const SYMBOL_PATTERN = /^[A-Z0-9.\-^=]{1,12}$/;

/** Allowlist validation for ticker symbols. Returns the normalized symbol or throws. */
export function validateSymbol(input: string): string {
  const symbol = input.trim().toUpperCase();
  if (!SYMBOL_PATTERN.test(symbol)) {
    throw new FinanceError('INVALID_SYMBOL', 'Invalid ticker symbol');
  }
  return symbol;
}

export const MIN_SEARCH_LENGTH = 2;
export const MAX_SEARCH_LENGTH = 40;
export const MAX_SUGGESTIONS = 8;

// Letters (any language), digits, spaces and the punctuation found in company names and tickers.
const SEARCH_PATTERN = /^[\p{L}\p{N} .,&'\-^=]+$/u;

/**
 * Allowlist normalization for autocomplete queries: trims, collapses whitespace and checks
 * length and characters. Returns null when the text is not a usable query.
 */
export function normalizeSearchQuery(input: string): string | null {
  const query = input.trim().replace(/\s+/g, ' ');
  if (query.length < MIN_SEARCH_LENGTH || query.length > MAX_SEARCH_LENGTH) return null;
  return SEARCH_PATTERN.test(query) ? query : null;
}

/** Like normalizeSearchQuery, but throws a FinanceError for unusable input. */
export function validateSearchQuery(input: string): string {
  const query = normalizeSearchQuery(input);
  if (query === null) throw new FinanceError('INVALID_SYMBOL', 'Invalid search query');
  return query;
}

/** Drops invalid points and sorts ascending by time. */
export function normalizePoints(points: PricePoint[]): PricePoint[] {
  return points
    .filter((p) => Number.isFinite(p.timestamp) && Number.isFinite(p.close))
    .sort((a, b) => a.timestamp - b.timestamp);
}

/** Percentage change from first to last point, or null when it cannot be computed. */
export function percentChange(points: PricePoint[]): number | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || first.close === 0) return null;
  return ((last.close - first.close) / first.close) * 100;
}

export interface RankedCompany extends Company {
  /** Percent change over the window, or null when it cannot be calculated. */
  changePercent: number | null;
  /** 1-based position, or null for companies with no usable data. */
  rank: number | null;
}

/**
 * Ranks companies by percent change, highest first. Companies with no series or no
 * calculable change are listed last with a null rank (never treated as 0%). Ties keep
 * the order of `companies`, so the result is stable.
 */
export function rankByPercentChange(companies: readonly Company[], series: readonly Series[]): RankedCompany[] {
  const bySymbol = new Map(series.map((s) => [s.symbol, s]));
  const scored = companies.map((company, index) => {
    const s = bySymbol.get(company.symbol);
    return { company, index, changePercent: s ? percentChange(normalizePoints(s.points)) : null };
  });

  scored.sort((a, b) => {
    if (a.changePercent === null || b.changePercent === null) {
      if (a.changePercent === b.changePercent) return a.index - b.index;
      return a.changePercent === null ? 1 : -1;
    }
    return b.changePercent - a.changePercent || a.index - b.index;
  });

  let rank = 0;
  return scored.map(({ company, changePercent }) => ({
    ...company,
    changePercent,
    rank: changePercent === null ? null : ++rank,
  }));
}

/** Signed percent text such as "+1.25%". Values that round to zero show "0.00%" (never "-0.00%"). */
export function formatPercentChange(value: number): string {
  const text = Math.abs(value).toFixed(2);
  if (Number(text) === 0) return '0.00%';
  return `${value > 0 ? '+' : '-'}${text}%`;
}

export interface ComparisonRow {
  timestamp: number;
  [symbol: string]: number;
}

/** Chart rows holding the raw closing price of a single series. */
export function buildPriceData(series: Series): ComparisonRow[] {
  return normalizePoints(series.points).map((p) => ({ timestamp: p.timestamp, [series.symbol]: p.close }));
}

/**
 * Rebases each series to 100 at its first point and merges them by timestamp so
 * companies with very different prices can share one chart axis.
 */
export function buildComparisonData(series: Series[]): ComparisonRow[] {
  const rows = new Map<number, ComparisonRow>();
  for (const s of series) {
    const points = normalizePoints(s.points);
    const base = points[0]?.close;
    if (!base) continue;
    for (const p of points) {
      const row = rows.get(p.timestamp) ?? { timestamp: p.timestamp };
      row[s.symbol] = (p.close / base) * 100;
      rows.set(p.timestamp, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.timestamp - b.timestamp);
}
