import { describe, expect, it } from 'vitest';
import { tickFormatter } from './timeWindows';

describe('tickFormatter', () => {
  const morning = new Date(2026, 11, 10, 10, 0).getTime();
  const afternoon = new Date(2026, 11, 10, 14, 30).getTime();

  it('distinguishes two intraday points on the same day in the 7D window', () => {
    const format = tickFormatter('7D');
    expect(format(morning)).not.toBe(format(afternoon));
  });

  it('includes the date in the 7D window', () => {
    expect(tickFormatter('7D')(morning)).toMatch(/10/);
  });

  it('shows time only for the 1D window', () => {
    const label = tickFormatter('1D')(morning);
    expect(label).not.toMatch(/Dec/);
    expect(label).toMatch(/10/);
  });

  it('shows the date only for the 1Q window', () => {
    const format = tickFormatter('1Q');
    expect(format(morning)).toBe(format(afternoon));
  });
});
