import type { TimeWindow } from './types';

export const TIME_WINDOWS: readonly { id: TimeWindow; label: string }[] = [
  { id: '1D', label: 'Current day' },
  { id: '7D', label: 'Last 7 days' },
  { id: '1Q', label: 'Last quarter' },
];

export function windowLabel(window: TimeWindow): string {
  return TIME_WINDOWS.find((w) => w.id === window)?.label ?? window;
}

/** X-axis tick formatter: time of day for the current day, calendar date otherwise. */
export function tickFormatter(window: TimeWindow): (timestamp: number) => string {
  const options: Intl.DateTimeFormatOptions =
    window === '1D' ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' };
  const format = new Intl.DateTimeFormat(undefined, options);
  return (timestamp) => format.format(timestamp);
}
