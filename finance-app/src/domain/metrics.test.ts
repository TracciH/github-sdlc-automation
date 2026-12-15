import { describe, expect, it } from 'vitest';
import { FinanceError } from './errors';
import { buildComparisonData, buildPriceData, normalizePoints, percentChange, validateSymbol } from './metrics';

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
