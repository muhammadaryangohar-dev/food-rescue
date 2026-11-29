// A chart with a table view of the same numbers. Recharts is loaded on demand.
import { Suspense, lazy, useState } from 'react';
import { Button, Loading, Panel } from '../ui/index.jsx';

const ImpactChart = lazy(() => import('./ImpactChart.jsx'));

export const SERIES = {
  rescued: { key: 'rescued', name: 'Rescued', color: '#16805A' },
  prevented: { key: 'prevented', name: 'Prevented', color: '#C9782F', dash: '7 4' },
  lost: { key: 'lost', name: 'Lost', color: '#8E3B6E', dash: '2 3' },
};

export default function ChartPanel({ title, data, xKey, series, formatX = (v) => v, unit = 'servings' }) {
  const [table, setTable] = useState(false);
  const empty = !data.some((row) => series.some((s) => row[s.key] > 0));
  return (
    <Panel>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{title} <span className="font-sans text-sm font-normal text-ink-soft">({unit})</span></h3>
        {!empty && <Button variant="quiet" size="sm" onClick={() => setTable((t) => !t)} aria-pressed={table}>{table ? 'Show chart' : 'Show table'}</Button>}
      </div>
      {empty ? (
        <p className="py-10 text-center text-ink-soft">No activity in this period yet.</p>
      ) : table ? (
        <div className="max-h-80 overflow-auto">
          <table className="data">
            <thead><tr><th scope="col">Period</th>{series.map((s) => <th key={s.key} scope="col" className="text-right">{s.name}</th>)}</tr></thead>
            <tbody>{data.map((row) => <tr key={row[xKey]}><td>{formatX(row[xKey])}</td>{series.map((s) => <td key={s.key} className="text-right">{row[s.key] ?? 0}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <Suspense fallback={<Loading label="Drawing chart" />}>
          <ImpactChart data={data} xKey={xKey} series={series} formatX={formatX} label={`${title}. Use "Show table" for the exact numbers.`} />
        </Suspense>
      )}
    </Panel>
  );
}
