export const FINANCE_ERROR_CODES = [
  'INVALID_SYMBOL',
  'UPSTREAM_UNAVAILABLE',
  'NETWORK',
  'NO_DATA',
  'RATE_LIMITED',
] as const;

export type FinanceErrorCode = (typeof FINANCE_ERROR_CODES)[number];

export function isFinanceErrorCode(value: unknown): value is FinanceErrorCode {
  return typeof value === 'string' && (FINANCE_ERROR_CODES as readonly string[]).includes(value);
}

export class FinanceError extends Error {
  readonly code: FinanceErrorCode;

  constructor(code: FinanceErrorCode, message: string) {
    super(message);
    this.name = 'FinanceError';
    this.code = code;
  }
}

/** Maps any thrown value to a short, user-safe message (no internals exposed). */
export function toUserMessage(error: unknown): string {
  if (error instanceof FinanceError) {
    switch (error.code) {
      case 'INVALID_SYMBOL':
        return 'That ticker symbol is not valid.';
      case 'NO_DATA':
        return 'No data is available for this period.';
      case 'NETWORK':
        return 'Network problem. Please try again.';
      case 'RATE_LIMITED':
        return 'Too many requests. Please wait a moment.';
      case 'UPSTREAM_UNAVAILABLE':
        return 'Market data is temporarily unavailable.';
    }
  }
  return 'Something went wrong. Please try again.';
}
