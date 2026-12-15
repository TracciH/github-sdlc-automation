import type { TimeWindow } from './types';

export const TIME_WINDOWS: readonly { id: TimeWindow; label: string }[] = [
  { id: '1D', label: 'Current day' },
  { id: '7D', label: 'Last 7 days' },
  { id: '1Q', label: 'Last quarter' },
];

export function windowLabel(window: TimeWindow): string {
  return TIME_WINDOWS.find((w) => w.id === window)?.label ?? window;
}

const TICK_OPTIONS: Record<TimeWindow, Intl.DateTimeFormatOptions> = {
  '1D': { hour: '2-digit', minute: '2-digit' },
  // 7D data is intraday (several points per day), so the date alone would repeat.
  '7D': { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
  '1Q': { month: 'short', day: 'numeric' },
};

/** X-axis tick formatter: time for the current day, date and time for 7 days, date for the quarter. */
export function tickFormatter(window: TimeWindow): (timestamp: number) => string {
  const format = new Intl.DateTimeFormat(undefined, TICK_OPTIONS[window]);
  return (timestamp) => format.format(timestamp);
}
