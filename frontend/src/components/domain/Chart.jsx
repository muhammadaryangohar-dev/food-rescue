// A chart with a table view of the same numbers. Recharts is loaded on demand.
import { Suspense, lazy, useState } from 'react';
import { Button, Loading, Panel } from '../ui/index.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { ChartLine as LineChartIcon } from 'lucide-react';

const ImpactChart = lazy(() => import('./ImpactChart.jsx'));

export const SERIES = {
  rescued: { key: 'rescued', name: 'Rescued', color: '#16805A' },
  prevented: { key: 'prevented', name: 'Prevented', color: '#C9782F', dash: '7 4' },
  lost: { key: 'lost', name: 'Lost', color: '#8E3B6E', dash: '2 3' },
};

export default function ChartPanel({ title, data, xKey, series, formatX = (v) => v, unit = 'servings', icon: Icon = LineChartIcon }) {
  const t = useT();
  const [table, setTable] = useState(false);
  series = series.map((s) => ({ ...s, name: t(s.name) }));
  const empty = !data.some((row) => series.some((s) => row[s.key] > 0));
  return (
    <Panel>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-3 text-[1rem] font-semibold">
          {/* the same icon badge as every other card header */}
          <span className="icon-chip sm" data-tone="green"><Icon size={16} strokeWidth={2} aria-hidden /></span>
          <span>{title} <span className="font-sans text-sm font-normal text-ink-soft">({t(unit)})</span></span>
        </h3>
        {!empty && <Button variant="quiet" size="sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>{table ? t('Show chart') : t('Show table')}</Button>}
      </div>
      {empty ? (
        <p className="py-10 text-center text-ink-soft">{t('No activity in this period yet.')}</p>
      ) : table ? (
        <div className="max-h-80 overflow-auto">
          <table className="data">
            <thead><tr><th scope="col">{t('Period')}</th>{series.map((s) => <th key={s.key} scope="col" className="text-right">{s.name}</th>)}</tr></thead>
            <tbody>{data.map((row) => <tr key={row[xKey]}><td>{formatX(row[xKey])}</td>{series.map((s) => <td key={s.key} className="text-right">{row[s.key] ?? 0}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <Suspense fallback={<Loading label={t('Drawing chart')} />}>
          <ImpactChart data={data} xKey={xKey} series={series} formatX={formatX} label={`${title}. ${t('Use "Show table" for the exact numbers.')}`} />
        </Suspense>
      )}
    </Panel>
  );
}
