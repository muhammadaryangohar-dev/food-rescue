// Recharts line chart for impact trend rows. Colours were checked with the dataviz
// palette validator; line style also differs so colour is never the only cue.
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function ImpactChart({ data, xKey, series, formatX, height = 300, label }) {
  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey={xKey} tickFormatter={formatX} tick={{ fontSize: 12, fill: 'var(--color-ink-soft)' }} stroke="var(--color-sand-deep)" tickLine={false} minTickGap={28} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--color-ink-soft)' }} axisLine={false} tickLine={false} width={48} />
          <Tooltip labelFormatter={formatX} contentStyle={{ borderRadius: 10, border: '1px solid var(--color-sand-deep)', background: 'var(--color-surface)', color: 'var(--color-ink)', fontSize: 13 }} itemStyle={{ color: 'var(--color-ink)' }} />
          <Legend itemSorter={null} iconType="plainline" wrapperStyle={{ fontSize: 13, paddingTop: 8 }} formatter={(v) => <span style={{ color: 'var(--color-ink)' }}>{v}</span>} />
          {series.map((s) => (
            <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} dot={false} activeDot={{ r: 4.5, stroke: 'var(--color-surface)', strokeWidth: 2 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
