import type { TimeWindow } from './types';

export const TIME_WINDOWS: readonly { id: TimeWindow; label: string }[] = [
  { id: '1D', label: 'Current day' },
  { id: '7D', label: 'Last 7 days' },
  { id: '1Q', label: 'Last quarter' },
];
