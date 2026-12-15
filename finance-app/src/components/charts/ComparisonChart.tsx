import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ComparisonRow } from '../../domain/metrics';

const COLORS = ['#0f62fe', '#8a3ffc', '#009d9a', '#d02670', '#b28600', '#198038'];

interface ComparisonChartProps {
  data: ComparisonRow[];
  symbols: readonly string[];
  /** Formats the X axis tick; differs per time window. */
  formatTick: (timestamp: number) => string;
  height?: number;
  /** Decimal places on the Y axis; use 2 for raw prices, 0 for values rebased to 100. */
  tickDecimals?: number;
}

/** Multi-line chart. Only place that imports the chart library. */
export function ComparisonChart({ data, symbols, formatTick, height = 280, tickDecimals = 0 }: ComparisonChartProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis dataKey="timestamp" tickFormatter={formatTick} minTickGap={32} />
        <YAxis domain={['auto', 'auto']} tickFormatter={(v: number) => v.toFixed(tickDecimals)} width={52} />
        <Tooltip
          labelFormatter={(label) => formatTick(Number(label))}
          formatter={(value) => (typeof value === 'number' ? value.toFixed(2) : String(value))}
        />
        <Legend />
        {symbols.map((symbol, i) => (
          <Line
            key={symbol}
            type="monotone"
            dataKey={symbol}
            stroke={COLORS[i % COLORS.length]}
            dot={false}
            strokeWidth={2}
            connectNulls
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
