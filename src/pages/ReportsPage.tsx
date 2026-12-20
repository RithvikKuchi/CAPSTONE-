import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, Cell, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDown, ArrowUp, Check, CheckCircle2, FileText, Sparkles, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import type { ExtractedLabParam, HealthReportSummary } from '../types';

interface ReportAnalysis {
  hasVerifiedReport: boolean;
  reportDate: string | null;
  dietaryPreference: string;
  barGraph: {
    name: string;
    value: number;
    unit: string;
    refMax: number | null;
    refMin: number | null;
    referenceRange: string;
    status: 'Below' | 'Within' | 'Above' | 'No reference range';
    pctOfRefMax: number;
    color: string;
  }[];
  observations: string[];
  dietRecommendations: { title: string; foods: string[]; reason: string }[];
  missingDataNotes: string[];
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'Within') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--nc-primary)' }}>
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Within
      </span>
    );
  }
  if (status === 'Below') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold" style={{ color: '#B45309' }}>
        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
        Below
      </span>
    );
  }
  if (status === 'Above') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--nc-coral)' }}>
        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
        Above
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--nc-muted)' }}>
      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
      No reference range
    </span>
  );
}

export function ReportsPage() {
  const { t } = useTranslation();
  const { activeAccount, dataVersion, bumpDataVersion, notify } = useApp();
  const [reports, setReports] = useState<HealthReportSummary[]>([]);
  const [analysis, setAnalysis] = useState<ReportAnalysis | null>(null);
  const [uploading, setUploading] = useState(false);
  const [edits, setEdits] = useState<Record<number, number>>({});
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!activeAccount) return;
    setBlockedMessage(null);
    apiFetch<{ reports: HealthReportSummary[]; analysis: ReportAnalysis }>('/api/reports')
      .then((res) => {
        setReports(res.reports);
        setAnalysis(res.analysis || null);
      })
      .catch((err) => {
        const msg = err.message || 'Could not load reports.';
        if (/view-only|restricted|read-only/i.test(msg)) {
          setBlockedMessage(msg);
          setReports([]);
          setAnalysis(null);
        } else {
          notify(msg, 'error');
        }
      });
  }, [activeAccount, dataVersion]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiFetch('/api/reports/upload', { method: 'POST', body: fd });
      notify('Report uploaded — review and verify extracted values below');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleVerify = async (report: HealthReportSummary) => {
    const parameters = report.parameters.map((p) => ({
      id: p.id,
      value: edits[p.id] !== undefined ? edits[p.id] : p.value,
    }));
    await apiFetch(`/api/reports/${report.id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ parameters }),
    });
    notify('Lab report verified! Your meal plan and diet recommendations are updated.');
    bumpDataVersion();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/reports/${id}`, { method: 'DELETE' });
    notify('Report deleted');
    bumpDataVersion();
  };

  if (blockedMessage) {
    return (
      <div className="nc-card p-8 text-center space-y-2">
        <h1 className="text-xl font-extrabold">{t('reports.title', 'Health Reports & Lab Analysis')}</h1>
        <p className="text-sm" style={{ color: 'var(--nc-muted)' }}>
          {blockedMessage}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{t('reports.title', 'Health Reports & Lab Analysis')}</h1>
          <p className="text-xs mt-1" style={{ color: 'var(--nc-muted)' }}>
            Actual verified lab parameters only. Educational status labels (Below / Within / Above range) are not medical diagnoses.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}>
          <Upload className="w-4 h-4" />
          {uploading ? 'Extracting...' : t('reports.uploadReport', 'Upload PDF / JPG / PNG')}
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
            }}
          />
        </label>
      </div>

      {/* Multi-colored Bar Graph Analysis + Observations + Report Diet Recommendations */}
      {analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="nc-card p-5 space-y-3">
            <div>
              <h2 className="text-base font-bold">{t('reports.analysisChart', 'Verified Lab Analysis Graph')}</h2>
              <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
                % of upper reference limit · Text labels accompany every colour for clarity:
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                <StatusBadge status="Within" />
                <StatusBadge status="Below" />
                <StatusBadge status="Above" />
                <StatusBadge status="No reference range" />
              </div>
            </div>
            {analysis.barGraph.length > 0 ? (
              <>
                <div className="w-full h-60" role="img" aria-label="Bar chart showing verified lab values as a percentage of their upper reference limit with status labels.">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analysis.barGraph} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--nc-muted)' }} angle={-15} textAnchor="end" interval={0} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} unit="%" />
                      <Tooltip
                        formatter={(_val, _name, item) => {
                          const row = item.payload as ReportAnalysis['barGraph'][number];
                          const refLabel = row.refMax != null ? `Ref: ${row.referenceRange}` : 'No reference range';
                          return [`${row.value} ${row.unit} (${row.status})`, refLabel];
                        }}
                        contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Bar dataKey="pctOfRefMax" radius={[8, 8, 0, 0]} maxBarSize={38}>
                        {analysis.barGraph.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5 pt-2 border-t text-xs" style={{ borderColor: 'var(--nc-border)' }}>
                  {analysis.barGraph.map((row) => (
                    <div key={row.name} className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{row.name}</span>
                      <span className="flex items-center gap-3 shrink-0 font-mono-num">
                        <span style={{ color: 'var(--nc-muted)' }}>
                          {row.value} {row.unit} {row.refMax != null ? `(${row.referenceRange})` : ''}
                        </span>
                        <StatusBadge status={row.status} />
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="p-6 rounded-xl border text-xs text-center" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
                {analysis.missingDataNotes[0] || 'No verified lab parameters available yet.'}
              </div>
            )}
          </div>

          <div className="nc-card p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
                {t('reports.dietRecs', 'Recommended Diet Based on Report')}
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
                Personalized for your {analysis.dietaryPreference.replace('_', '-')} preference
                {analysis.reportDate ? ` · Report date: ${analysis.reportDate}` : ''}
              </p>
            </div>
            {analysis.dietRecommendations.length > 0 ? (
              <div className="space-y-3">
                {analysis.dietRecommendations.map((rec) => (
                  <div key={rec.title} className="p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                    <div className="font-bold mb-0.5">{rec.title}</div>
                    <p className="mb-1.5" style={{ color: 'var(--nc-muted)' }}>{rec.reason}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {rec.foods.map((food) => (
                        <span key={food} className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }}>
                          {food}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {analysis.observations.length > 0 && (
              <div className="pt-2 border-t" style={{ borderColor: 'var(--nc-border)' }}>
                <div className="text-xs font-bold mb-1.5">{t('reports.observations', 'Key Health Observations')}</div>
                <ul className="space-y-1 text-xs" style={{ color: 'var(--nc-muted)' }}>
                  {analysis.observations.map((obs, idx) => (
                    <li key={idx}>• {obs}</li>
                  ))}
                </ul>
              </div>
            )}

            {analysis.missingDataNotes.length > 0 && analysis.hasVerifiedReport && (
              <p className="text-[11px]" style={{ color: 'var(--nc-amber)' }}>
                {analysis.missingDataNotes.join(' ')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Reports list */}
      <div className="space-y-4">
        {reports.length === 0 ? (
          <div className="nc-card p-10 text-center text-xs" style={{ color: 'var(--nc-muted)' }}>
            No health reports uploaded yet. Upload a PDF, JPG, or PNG lab sheet to review extracted parameters.
          </div>
        ) : (
          reports.map((rep) => (
            <div key={rep.id} className="nc-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-5 h-5" style={{ color: 'var(--nc-primary)' }} />
                  <div>
                    <h3 className="text-sm font-bold">{rep.filename}</h3>
                    <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
                      {rep.category} · {rep.reportDate} · {rep.verified ? 'Verified' : 'Pending your review'} · {rep.ocrMethod}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!rep.verified && (
                    <button
                      type="button"
                      onClick={() => handleVerify(rep)}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Confirm & Verify
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(rep.id)}
                    aria-label={`Delete ${rep.filename}`}
                    className="p-2 rounded-full border cursor-pointer"
                    style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-coral)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-start" style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
                      <th className="py-2 text-start font-semibold">Parameter</th>
                      <th className="py-2 text-start font-semibold">Value</th>
                      <th className="py-2 text-start font-semibold">Reference Range</th>
                      <th className="py-2 text-end font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rep.parameters.map((p: ExtractedLabParam) => (
                      <tr key={p.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--nc-border)' }}>
                        <td className="py-2.5 font-medium">{p.name}</td>
                        <td className="py-2.5 font-mono-num">
                          {rep.verified ? (
                            `${p.value} ${p.unit}`
                          ) : (
                            <input
                              type="number"
                              step="0.1"
                              value={edits[p.id] ?? p.value}
                              onChange={(e) => setEdits((prev) => ({ ...prev, [p.id]: Number(e.target.value) }))}
                              className="w-24 px-2 py-1 rounded-lg border text-xs font-mono-num"
                              style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                            />
                          )}
                        </td>
                        <td className="py-2.5 font-mono-num" style={{ color: 'var(--nc-muted)' }}>{p.referenceRange || 'No reference range'}</td>
                        <td className="py-2.5 text-end">
                          <StatusBadge status={p.referenceRange ? p.status : 'No reference range'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
