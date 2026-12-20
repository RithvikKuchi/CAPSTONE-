import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { Maximize2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { DashboardNutrientRow } from '../types';

const SEGMENT_COLORS_LIGHT = ['#2E6B43', '#539468', '#F26B4F', '#F2B84B', '#7EB592', '#9C8CC4'];
const SEGMENT_COLORS_DARK = ['#5BBF7D', '#3D9960', '#FF8A70', '#F5C65C', '#8ED3A7', '#B2A4D8'];

interface NutrientBarGraphProps {
  todayData: DashboardNutrientRow[];
  weekData: DashboardNutrientRow[];
  compact?: boolean;
}

export function NutrientBarGraph({ todayData, weekData, compact = false }: NutrientBarGraphProps) {
  const { theme } = useApp();
  const [period, setPeriod] = useState<'today' | 'week'>('today');
  const [expanded, setExpanded] = useState(false);

  const palette = theme === 'dark' ? SEGMENT_COLORS_DARK : SEGMENT_COLORS_LIGHT;
  const rows = period === 'today' ? todayData : weekData;

  const chartData = useMemo(() => {
    return rows.map((row) => {
      const entry: Record<string, string | number | DashboardNutrientRow['contributors'] | DashboardNutrientRow> = {
        label: row.label,
        totalPct: Math.min(180, row.percent),
        rawRow: row,
      };
      row.contributors.forEach((c, idx) => {
        entry[`c${idx}`] = c.percent;
      });
      return entry;
    });
  }, [rows]);

  const maxContributors = Math.max(1, ...rows.map((r) => r.contributors.length));

  const renderChart = (heightPx: number) => (
    <div style={{ width: '100%', height: heightPx }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 8, left: -16, bottom: compact ? 26 : 12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: compact ? 9.5 : 12, fill: 'var(--nc-muted)' }}
            axisLine={{ stroke: 'var(--nc-border)' }}
            tickLine={false}
            interval={0}
            angle={compact ? -28 : 0}
            textAnchor={compact ? 'end' : 'middle'}
          />
          <YAxis
            unit="%"
            domain={[0, (max: number) => Math.max(100, Math.ceil(max / 20) * 20)]}
            tick={{ fontSize: 11, fill: 'var(--nc-muted)' }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine y={100} stroke="var(--nc-primary)" strokeDasharray="4 4" strokeOpacity={0.7} />
          <Tooltip
            cursor={{ fill: 'var(--nc-surface-subtle)', opacity: 0.6 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const raw = (payload[0].payload as { rawRow: DashboardNutrientRow }).rawRow;
              return (
                <div
                  className="rounded-xl p-3 border shadow-lg text-xs max-w-[240px]"
                  style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                >
                  <div className="font-bold mb-1 flex items-center justify-between gap-3">
                    <span>{raw.label}</span>
                    <span className="font-mono-num" style={{ color: 'var(--nc-primary)' }}>
                      {raw.percent}%
                    </span>
                  </div>
                  <div className="mb-2 pb-1.5 border-b font-mono-num" style={{ color: 'var(--nc-muted)', borderColor: 'var(--nc-border)' }}>
                    {raw.consumed} / {raw.target} {raw.unit}
                  </div>
                  {raw.contributors.length === 0 ? (
                    <div style={{ color: 'var(--nc-muted)' }}>No logged food contributors yet.</div>
                  ) : (
                    <div className="space-y-1">
                      {raw.contributors.map((c, idx) => (
                        <div key={c.foodName} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 truncate">
                            <span
                              className="w-2 h-2 rounded-sm shrink-0"
                              style={{ backgroundColor: palette[idx % palette.length] }}
                            />
                            <span className="truncate">{c.foodName}</span>
                          </span>
                          <span className="font-mono-num shrink-0" style={{ color: 'var(--nc-muted)' }}>
                            {c.amount}
                            {raw.unit} ({c.percent}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          />
          {Array.from({ length: maxContributors }).map((_, idx) => (
            <Bar
              key={idx}
              dataKey={`c${idx}`}
              stackId="nutrients"
              fill={palette[idx % palette.length]}
              radius={idx === maxContributors - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
              maxBarSize={compact ? 24 : 38}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );

  return (
    <>
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className={`${compact ? 'text-sm' : 'text-base'} font-bold`}>Daily Intake Nutrient Bar Graph</h3>
            <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
              % of daily target stacked by food contributors
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex p-0.5 rounded-lg border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
              <button
                type="button"
                onClick={() => setPeriod('today')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap"
                style={
                  period === 'today'
                    ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' }
                    : { color: 'var(--nc-muted)' }
                }
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setPeriod('week')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap"
                style={
                  period === 'week'
                    ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' }
                    : { color: 'var(--nc-muted)' }
                }
              >
                Last 7d
              </button>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Expand nutrient bar graph"
              className="p-1.5 rounded-lg border cursor-pointer"
              style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {renderChart(compact ? 210 : 280)}
      </div>

      {expanded && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="nc-card-lg w-full max-w-5xl p-6 relative">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Close expanded graph"
              className="absolute top-4 end-4 p-1.5 rounded-full border cursor-pointer"
              style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pe-10">
              <div>
                <h2 className="text-xl font-bold">Daily Intake Nutrient Breakdown</h2>
                <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>
                  Hover any bar to inspect exact foods, grams, and contribution to your target. Dashed line marks 100%.
                </p>
              </div>
              <div className="flex p-0.5 rounded-lg border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                <button
                  type="button"
                  onClick={() => setPeriod('today')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                  style={period === 'today' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' } : { color: 'var(--nc-muted)' }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setPeriod('week')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                  style={period === 'week' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' } : { color: 'var(--nc-muted)' }}
                >
                  Last 7 days
                </button>
              </div>
            </div>
            {renderChart(380)}
          </div>
        </div>
      )}
    </>
  );
}
