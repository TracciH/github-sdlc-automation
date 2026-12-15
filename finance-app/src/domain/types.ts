export type TimeWindow = '1D' | '7D' | '1Q';

export interface Company {
  symbol: string;
  name: string;
}

export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
}

export interface PricePoint {
  /** Epoch milliseconds. */
  timestamp: number;
  close: number;
}

export interface Series {
  symbol: string;
  window: TimeWindow;
  points: PricePoint[];
}
