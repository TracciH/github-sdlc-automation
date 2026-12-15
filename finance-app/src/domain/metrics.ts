import { FinanceError } from './errors';
import type { PricePoint, Series } from './types';

const SYMBOL_PATTERN = /^[A-Z0-9.\-^=]{1,12}$/;

/** Allowlist validation for ticker symbols. Returns the normalized symbol or throws. */
export function validateSymbol(input: string): string {
  const symbol = input.trim().toUpperCase();
  if (!SYMBOL_PATTERN.test(symbol)) {
    throw new FinanceError('INVALID_SYMBOL', 'Invalid ticker symbol');
  }
  return symbol;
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
