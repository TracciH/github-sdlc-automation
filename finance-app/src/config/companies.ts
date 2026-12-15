import type { Company } from '../domain/types';

/** The tracked set: IBM plus up to four competitors. Edit here to change the dashboard. */
export const COMPANIES: readonly Company[] = [
  { symbol: 'IBM', name: 'IBM' },
  { symbol: 'MSFT', name: 'Microsoft' },
  { symbol: 'ORCL', name: 'Oracle' },
  { symbol: 'SAP', name: 'SAP' },
  { symbol: 'CRM', name: 'Salesforce' },
];

export const MAX_COMPANIES = 5;
