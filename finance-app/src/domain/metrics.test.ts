import { describe, expect, it } from 'vitest';
import { FinanceError } from './errors';
import {
  buildComparisonData,
  buildPriceData,
  formatPercentChange,
  normalizePoints,
  normalizeSearchQuery,
  percentChange,
  rankByPercentChange,
  validateSearchQuery,
  validateSymbol,
} from './metrics';
import type { Series } from './types';

describe('normalizeSearchQuery', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeSearchQuery('  international   business ')).toBe('international business');
  });

  it.each(['Apple Inc.', 'AT&T', "Moody's", 'BRK-B', 'SAP SE', '^GSPC', 'Nestlé', 'ソニー'])(
    'accepts %j',
    (value) => {
      expect(normalizeSearchQuery(value)).toBe(value);
    },
  );

  it.each(['', ' ', 'a', ' a ', '<script>', "x'; DROP TABLE t;--", 'a/b', 'a\\b', 'a%20b', 'x'.repeat(41)])(
    'rejects %j',
    (value) => {
      expect(normalizeSearchQuery(value)).toBeNull();
    },
  );

  it('accepts the length limits exactly', () => {
    expect(normalizeSearchQuery('ab')).toBe('ab');
    expect(normalizeSearchQuery('x'.repeat(40))).toBe('x'.repeat(40));
  });
});

describe('validateSearchQuery', () => {
  it('returns the normalized query', () => {
    expect(validateSearchQuery(' apple  inc ')).toBe('apple inc');
  });

  it('throws an INVALID_SYMBOL FinanceError for unusable input', () => {
    expect(() => validateSearchQuery('<x>')).toThrow(FinanceError);
    expect(() => validateSearchQuery('a')).toThrow(expect.objectContaining({ code: 'INVALID_SYMBOL' }));
  });
});

describe('validateSymbol', () => {
  it('uppercases and trims valid symbols', () => {
    expect(validateSymbol('  ibm ')).toBe('IBM');
    expect(validateSymbol('brk.b')).toBe('BRK.B');
  });

  it.each(['', '   ', '<script>', 'TOOLONGSYMBOL1', 'A B', "IBM'; DROP"])('rejects %j', (input) => {
    expect(() => validateSymbol(input)).toThrow(FinanceError);
  });
});

describe('normalizePoints', () => {
  it('drops non-finite points and sorts ascending', () => {
    const result = normalizePoints([
      { timestamp: 3, close: 30 },
      { timestamp: 1, close: 10 },
      { timestamp: 2, close: Number.NaN },
      { timestamp: Number.POSITIVE_INFINITY, close: 5 },
    ]);
    expect(result).toEqual([
      { timestamp: 1, close: 10 },
      { timestamp: 3, close: 30 },
    ]);
  });
});

describe('percentChange', () => {
  it('computes change from first to last point', () => {
    expect(
      percentChange([
        { timestamp: 1, close: 100 },
        { timestamp: 2, close: 110 },
      ]),
    ).toBeCloseTo(10);
  });

  it('returns null for empty series or zero baseline', () => {
    expect(percentChange([])).toBeNull();
    expect(percentChange([{ timestamp: 1, close: 0 }, { timestamp: 2, close: 5 }])).toBeNull();
  });
});

describe('buildComparisonData', () => {
  it('rebases each series to 100 and merges by timestamp', () => {
    const rows = buildComparisonData([
      {
        symbol: 'AAA',
        window: '7D',
        points: [
          { timestamp: 1, close: 50 },
          { timestamp: 2, close: 100 },
        ],
      },
      {
        symbol: 'BBB',
        window: '7D',
        points: [
          { timestamp: 2, close: 400 },
          { timestamp: 1, close: 200 },
        ],
      },
    ]);
    expect(rows).toEqual([
      { timestamp: 1, AAA: 100, BBB: 100 },
      { timestamp: 2, AAA: 200, BBB: 200 },
    ]);
  });

  it('skips series that are empty or have a zero baseline', () => {
    const rows = buildComparisonData([
      { symbol: 'EMPTY', window: '1D', points: [] },
      { symbol: 'ZERO', window: '1D', points: [{ timestamp: 1, close: 0 }] },
      { symbol: 'OK', window: '1D', points: [{ timestamp: 1, close: 10 }] },
    ]);
    expect(rows).toEqual([{ timestamp: 1, OK: 100 }]);
  });
});

describe('buildPriceData', () => {
  it('keeps raw closing prices, sorted, keyed by symbol', () => {
    const rows = buildPriceData({
      symbol: 'AAPL',
      window: '7D',
      points: [
        { timestamp: 2, close: 201.5 },
        { timestamp: 1, close: 200 },
        { timestamp: 3, close: Number.NaN },
      ],
    });
    expect(rows).toEqual([
      { timestamp: 1, AAPL: 200 },
      { timestamp: 2, AAPL: 201.5 },
    ]);
  });
});

describe('rankByPercentChange', () => {
  const companies = [
    { symbol: 'AAA', name: 'Alpha' },
    { symbol: 'BBB', name: 'Beta' },
    { symbol: 'CCC', name: 'Gamma' },
    { symbol: 'DDD', name: 'Delta' },
  ];
  const series = (symbol: string, first: number, last: number): Series => ({
    symbol,
    window: '7D',
    points: [
      { timestamp: 1, close: first },
      { timestamp: 2, close: last },
    ],
  });

  it('orders by percent change, highest first, with 1-based ranks', () => {
    const ranked = rankByPercentChange(companies, [
      series('AAA', 100, 105), // +5%
      series('BBB', 100, 90), // -10%
      series('CCC', 100, 120), // +20%
      series('DDD', 100, 100), // 0%
    ]);
    expect(ranked.map((r) => [r.symbol, r.rank])).toEqual([
      ['CCC', 1],
      ['AAA', 2],
      ['DDD', 3],
      ['BBB', 4],
    ]);
    expect(ranked[0]?.changePercent).toBeCloseTo(20);
  });

  it('lists companies without usable data last, unranked, never as 0%', () => {
    const ranked = rankByPercentChange(companies, [
      series('BBB', 100, 90),
      { symbol: 'CCC', window: '7D', points: [] },
      series('DDD', 0, 5), // zero baseline cannot be calculated
    ]);
    expect(ranked.map((r) => r.symbol)).toEqual(['BBB', 'AAA', 'CCC', 'DDD']);
    expect(ranked.map((r) => r.rank)).toEqual([1, null, null, null]);
    expect(ranked.slice(1).every((r) => r.changePercent === null)).toBe(true);
  });

  it('orders ties by the original company order', () => {
    const ranked = rankByPercentChange(companies, [
      series('DDD', 100, 110),
      series('BBB', 100, 110),
      series('AAA', 100, 110),
      series('CCC', 100, 110),
    ]);
    expect(ranked.map((r) => r.symbol)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });

  it('sorts unsorted points before measuring change and does not mutate its input', () => {
    const input: Series = {
      symbol: 'AAA',
      window: '1D',
      points: [
        { timestamp: 2, close: 110 },
        { timestamp: 1, close: 100 },
      ],
    };
    const [ranked] = rankByPercentChange(companies.slice(0, 1), [input]);
    expect(ranked?.changePercent).toBeCloseTo(10);
    expect(input.points.map((p) => p.timestamp)).toEqual([2, 1]);
  });

  it('returns every company even when there is no data at all', () => {
    const ranked = rankByPercentChange(companies, []);
    expect(ranked).toHaveLength(4);
    expect(ranked.every((r) => r.rank === null)).toBe(true);
  });
});

describe('formatPercentChange', () => {
  it.each([
    [1.254, '+1.25%'],
    [-3.5, '-3.50%'],
    [0, '0.00%'],
    [0.004, '0.00%'],
    [-0.004, '0.00%'],
    [120, '+120.00%'],
  ])('formats %d as %s', (value, expected) => {
    expect(formatPercentChange(value)).toBe(expected);
  });
});
