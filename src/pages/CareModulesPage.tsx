import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Baby, CheckCircle2, HeartPulse, Moon, Plus, Syringe, Trash2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import type { AccountType } from '../types';

function CareHeader({
  title,
  subtitle,
  disclaimer,
  icon: Icon,
}: {
  moduleType?: AccountType;
  title: string;
  subtitle: string;
  disclaimer: string;
  icon: typeof HeartPulse;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <Icon className="w-6 h-6" style={{ color: 'var(--nc-primary)' }} />
            {title}
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--nc-muted)' }}>{subtitle}</p>
        </div>
      </div>
      <div className="text-[11px] px-3.5 py-2 rounded-xl border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
        {disclaimer}
      </div>
    </div>
  );
}

function FoodGuidanceGrid({ recs }: { recs: { prefer: { food: string; reason: string }[]; limit: { food: string; reason: string }[]; avoid: { food: string; reason: string }[] } }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {[
        { title: 'Foods to Prefer', items: recs.prefer, color: 'var(--nc-primary)' },
        { title: 'Foods to Limit', items: recs.limit, color: 'var(--nc-amber)' },
        { title: 'Foods to Avoid', items: recs.avoid, color: 'var(--nc-coral)' },
      ].map((col) => (
        <div key={col.title} className="nc-card p-5 space-y-2.5">
          <h3 className="text-sm font-bold" style={{ color: col.color }}>{col.title}</h3>
          {col.items.map((item) => (
            <div key={item.food} className="p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
              <div className="font-bold">{item.food}</div>
              <p className="mt-0.5 leading-relaxed" style={{ color: 'var(--nc-muted)' }}>{item.reason}</p>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PregnancyCarePage() {
  const { activeAccount, dataVersion } = useApp();
  const [data, setData] = useState<{
    profile: { week: number; trimester: number; dueDate: string; prePregnancyWeightKg: number; currentWeightKg: number; supplements: string };
    barGraph: { metric: string; consumed: number; target: number; unit: string }[];
    recommendations: { prefer: { food: string; reason: string }[]; limit: { food: string; reason: string }[]; avoid: { food: string; reason: string }[] };
    disclaimer: string;
  } | null>(null);

  useEffect(() => {
    if (!activeAccount) return;
    apiFetch<NonNullable<typeof data>>('/api/care/pregnancy').then(setData).catch(() => undefined);
  }, [activeAccount, dataVersion]);

  if (!data) return <div className="nc-card h-64 animate-pulse" />;

  const chartData = data.barGraph.map((b) => ({
    metric: b.metric,
    pct: Math.min(160, Math.round((b.consumed / Math.max(1, b.target)) * 100)),
    consumed: b.consumed,
    target: b.target,
    unit: b.unit,
  }));

  return (
    <div className="space-y-5">
      <CareHeader
        moduleType="PREGNANCY"
        title="Pregnancy Care"
        subtitle={`Trimester ${data.profile.trimester} · Week ${data.profile.week} · Estimated due date ${data.profile.dueDate}`}
        disclaimer={data.disclaimer}
        icon={HeartPulse}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Trimester', `T${data.profile.trimester} (Week ${data.profile.week})`],
          ['Pre-pregnancy', `${data.profile.prePregnancyWeightKg} kg`],
          ['Current weight', `${data.profile.currentWeightKg} kg`],
          ['Supplements (notes)', data.profile.supplements],
        ].map(([k, v]) => (
          <div key={k} className="nc-card p-4">
            <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>{k}</div>
            <div className="text-sm font-bold mt-1 leading-snug">{v}</div>
          </div>
        ))}
      </div>

      <div className="nc-card p-5">
        <h2 className="text-base font-bold mb-1">Trimester Nutrient Target Analysis (% Met Today)</h2>
        <p className="text-xs mb-4" style={{ color: 'var(--nc-muted)' }}>No weight-loss deficits are ever applied during pregnancy.</p>
        <div className="w-full h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
              <XAxis dataKey="metric" tick={{ fontSize: 12, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
              <YAxis unit="%" domain={[0, 120]} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(_v, _n, item) => [`${item.payload.consumed} / ${item.payload.target} ${item.payload.unit} (${item.payload.pct}%)`, 'Intake']}
                contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }}
              />
              <Bar dataKey="pct" name="% of Target" fill="var(--nc-primary)" radius={[8, 8, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <FoodGuidanceGrid recs={data.recommendations} />
    </div>
  );
}

interface InfantVaccine {
  id: number;
  vaccineName: string;
  ageDueWeeks: number;
  dueDate: string;
  completedDate: string | null;
  status: 'upcoming' | 'due' | 'completed' | 'overdue';
  notes: string;
}

interface InfantFeedLog {
  id: number;
  feedType: 'breast_milk' | 'formula' | 'solid';
  volumeMl: number;
  solidFood: string;
  notes: string;
  loggedAt: string;
}

interface InfantSleepLog {
  id: number;
  sleepHours: number;
  sleepDate: string;
  notes: string;
}

const VACCINE_STATUS_STYLES: Record<InfantVaccine['status'], { bg: string; color: string; label: string }> = {
  completed: { bg: 'var(--nc-mint)', color: 'var(--nc-mint-text)', label: 'Completed' },
  due: { bg: '#FEF3C7', color: '#92400E', label: 'Due' },
  overdue: { bg: '#FEE2E2', color: '#991B1B', label: 'Overdue' },
  upcoming: { bg: 'var(--nc-surface-subtle)', color: 'var(--nc-muted)', label: 'Upcoming' },
};

export function InfantCarePage() {
  const { activeAccount, dataVersion, bumpDataVersion, notify } = useApp();
  const [data, setData] = useState<{
    profile: { infantName: string; guardianName: string; age: { days: number; weeks: number; months: number }; feedingType: string; birthWeightKg: number; birthLengthCm?: number };
    feedingGuide: string;
    introduce: string[];
    avoid: string[];
    barSeries: { label: string; feedsCount: number; milkVolumeMl: number }[];
    sleepSeries: { date: string; label: string; sleepHours: number }[];
    whoChart: { month: number; whoMedianKg: number; whoMedianCm: number; childWeightKg: number | null; childLengthCm: number | null }[];
    feedLogs: InfantFeedLog[];
    vaccines: InfantVaccine[];
    dueVaccinesCount: number;
    sleepLogs: InfantSleepLog[];
    disclaimer: string;
  } | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  // Feed log form
  const [feedType, setFeedType] = useState<'breast_milk' | 'formula' | 'solid'>('breast_milk');
  const [volumeMl, setVolumeMl] = useState(140);
  const [solidFood, setSolidFood] = useState('');

  // Growth log form
  const [growthWeight, setGrowthWeight] = useState('7.6');
  const [growthLength, setGrowthLength] = useState('66.5');
  const [growthDate, setGrowthDate] = useState(today);

  // Vaccine form
  const [showVaccineForm, setShowVaccineForm] = useState(false);
  const [vaccineName, setVaccineName] = useState('');
  const [ageDueWeeks, setAgeDueWeeks] = useState(24);
  const [dueDate, setDueDate] = useState(today);
  const [vaccineStatus, setVaccineStatus] = useState<InfantVaccine['status']>('upcoming');
  const [vaccineNotes, setVaccineNotes] = useState('');

  // Sleep log form
  const [sleepHours, setSleepHours] = useState('13.5');
  const [sleepDate, setSleepDate] = useState(today);
  const [sleepNotes, setSleepNotes] = useState('');

  useEffect(() => {
    if (!activeAccount) return;
    apiFetch<NonNullable<typeof data>>('/api/care/infant').then(setData).catch(() => undefined);
  }, [activeAccount, dataVersion]);

  const logFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/care/infant/feed', {
        method: 'POST',
        body: JSON.stringify({ feedType, volumeMl: feedType === 'solid' ? 0 : volumeMl, solidFood }),
      });
      notify('Feed logged for infant');
      setSolidFood('');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const deleteFeed = async (id: number) => {
    try {
      await apiFetch(`/api/care/infant/feed/${id}`, { method: 'DELETE' });
      notify('Feed record removed');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const logGrowth = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/care/infant/growth', {
        method: 'POST',
        body: JSON.stringify({
          weightKg: Number(growthWeight),
          lengthCm: Number(growthLength),
          recordedDate: growthDate,
        }),
      });
      notify('Growth measurement saved');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const addVaccine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaccineName.trim()) return;
    try {
      await apiFetch('/api/care/infant/vaccines', {
        method: 'POST',
        body: JSON.stringify({
          vaccineName: vaccineName.trim(),
          ageDueWeeks: Number(ageDueWeeks) || 0,
          dueDate,
          status: vaccineStatus,
          notes: vaccineNotes.trim(),
        }),
      });
      notify('Vaccine added to schedule');
      setVaccineName('');
      setVaccineNotes('');
      setShowVaccineForm(false);
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const toggleVaccine = async (v: InfantVaccine) => {
    const nextStatus = v.status === 'completed' ? 'due' : 'completed';
    try {
      await apiFetch(`/api/care/infant/vaccines/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(nextStatus === 'completed' ? `Marked ${v.vaccineName} completed` : `Marked ${v.vaccineName} due`);
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const deleteVaccine = async (id: number) => {
    try {
      await apiFetch(`/api/care/infant/vaccines/${id}`, { method: 'DELETE' });
      notify('Vaccine removed');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const logSleep = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/care/infant/sleep', {
        method: 'POST',
        body: JSON.stringify({
          sleepHours: Number(sleepHours),
          sleepDate,
          notes: sleepNotes.trim(),
        }),
      });
      notify('Sleep record saved');
      setSleepNotes('');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const deleteSleep = async (id: number) => {
    try {
      await apiFetch(`/api/care/infant/sleep/${id}`, { method: 'DELETE' });
      notify('Sleep record removed');
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  if (!data) return <div className="nc-card h-64 animate-pulse" />;

  return (
    <div className="space-y-5">
      <CareHeader
        moduleType="INFANT"
        title="Infant Care (Guardian Managed)"
        subtitle={`${data.profile.infantName} · ${data.profile.age.months} months (${data.profile.age.weeks} weeks) · Guardian: ${data.profile.guardianName}`}
        disclaimer={data.disclaimer}
        icon={Baby}
      />

      {/* Quick Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="nc-card p-4">
          <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>Age</div>
          <div className="text-base font-bold font-mono-num mt-0.5">{data.profile.age.months} mo ({data.profile.age.weeks} wk)</div>
        </div>
        <div className="nc-card p-4">
          <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>Birth Weight / Length</div>
          <div className="text-base font-bold font-mono-num mt-0.5">
            {data.profile.birthWeightKg} kg · {data.profile.birthLengthCm ?? 49} cm
          </div>
        </div>
        <div className="nc-card p-4">
          <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>Vaccines Due / Overdue</div>
          <div className="text-base font-bold font-mono-num mt-0.5" style={{ color: data.dueVaccinesCount > 0 ? 'var(--nc-coral)' : 'var(--nc-primary)' }}>
            {data.dueVaccinesCount} pending
          </div>
        </div>
        <div className="nc-card p-4">
          <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>Avg Daily Sleep (7d)</div>
          <div className="text-base font-bold font-mono-num mt-0.5" style={{ color: '#3B7DD8' }}>
            {(() => {
              const active = data.sleepSeries.filter((s) => s.sleepHours > 0);
              const avg = active.length ? active.reduce((sum, s) => sum + s.sleepHours, 0) / active.length : 0;
              return `${avg.toFixed(1)} hrs`;
            })()}
          </div>
        </div>
      </div>

      <div className="nc-card p-5">
        <h2 className="text-sm font-bold mb-1">Age-Based Feeding Guide (Rule-Based Only)</h2>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--nc-muted)' }}>{data.feedingGuide}</p>
      </div>

      {/* Weight & Length WHO Tracking Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nc-card p-5">
          <h2 className="text-sm font-bold mb-3">Weight Tracking vs WHO Median (kg)</h2>
          <div className="w-full h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.whoChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(m) => `${m}m`} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <YAxis unit="kg" tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="whoMedianKg" name="WHO Median (kg)" stroke="var(--nc-muted)" strokeDasharray="5 4" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="childWeightKg" name="Infant (kg)" stroke="var(--nc-primary)" strokeWidth={2.5} connectNulls dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="nc-card p-5">
          <h2 className="text-sm font-bold mb-3">Length / Height Tracking vs WHO Median (cm)</h2>
          <div className="w-full h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.whoChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(m) => `${m}m`} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <YAxis unit="cm" domain={['dataMin - 4', 'dataMax + 4']} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="whoMedianCm" name="WHO Median (cm)" stroke="var(--nc-muted)" strokeDasharray="5 4" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="childLengthCm" name="Infant (cm)" stroke="#3B7DD8" strokeWidth={2.5} connectNulls dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Log Growth Measurement */}
      <form onSubmit={logGrowth} className="nc-card p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className="block text-xs font-semibold">
          Weight (kg)
          <input type="number" step="0.1" min="1" max="30" required value={growthWeight} onChange={(e) => setGrowthWeight(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
        </label>
        <label className="block text-xs font-semibold">
          Length / Height (cm)
          <input type="number" step="0.5" min="30" max="120" required value={growthLength} onChange={(e) => setGrowthLength(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
        </label>
        <label className="block text-xs font-semibold">
          Recorded Date
          <input type="date" required value={growthDate} onChange={(e) => setGrowthDate(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
        </label>
        <button type="submit" className="py-2.5 px-4 rounded-full text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}>
          Log Weight &amp; Length
        </button>
      </form>

      {/* Vaccine Schedule */}
      <section className="nc-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Syringe className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
            <h2 className="text-base font-bold">Vaccine Schedule</h2>
            {data.dueVaccinesCount > 0 && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: '#FEF3C7', color: '#92400E' }}>
                {data.dueVaccinesCount} due reminder{data.dueVaccinesCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowVaccineForm((s) => !s)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {showVaccineForm ? 'Cancel' : 'Add Vaccine'}
          </button>
        </div>

        {showVaccineForm && (
          <form onSubmit={addVaccine} className="p-4 rounded-2xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
            <label className="block text-xs font-semibold lg:col-span-2">
              Vaccine Name
              <input required value={vaccineName} onChange={(e) => setVaccineName(e.target.value)} placeholder="e.g. MMR-1, Rotavirus Dose 3" className="w-full mt-1 px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
            </label>
            <label className="block text-xs font-semibold">
              Age Due (weeks)
              <input type="number" min={0} max={520} value={ageDueWeeks} onChange={(e) => setAgeDueWeeks(Number(e.target.value))} className="w-full mt-1 px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
            </label>
            <label className="block text-xs font-semibold">
              Due Date
              <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
            </label>
            <label className="block text-xs font-semibold">
              Status
              <select value={vaccineStatus} onChange={(e) => setVaccineStatus(e.target.value as InfantVaccine['status'])} className="w-full mt-1 px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}>
                <option value="upcoming">Upcoming</option>
                <option value="due">Due</option>
                <option value="overdue">Overdue</option>
                <option value="completed">Completed</option>
              </select>
            </label>
            <label className="block text-xs font-semibold sm:col-span-2 lg:col-span-4">
              Notes (optional)
              <input value={vaccineNotes} onChange={(e) => setVaccineNotes(e.target.value)} placeholder="Clinic name, batch, or paediatrician note" className="w-full mt-1 px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
            </label>
            <button type="submit" className="py-2 px-4 rounded-full text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}>
              Save Vaccine
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b text-start" style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
                <th className="py-2 pe-3 text-start font-semibold">Vaccine</th>
                <th className="py-2 px-2 text-start font-semibold">Age</th>
                <th className="py-2 px-2 text-start font-semibold">Due Date</th>
                <th className="py-2 px-2 text-start font-semibold">Status</th>
                <th className="py-2 ps-2 text-end font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.vaccines.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-5 text-center" style={{ color: 'var(--nc-muted)' }}>
                    No vaccines scheduled yet. Click &ldquo;Add Vaccine&rdquo; to track upcoming doses.
                  </td>
                </tr>
              ) : (
                data.vaccines.map((v) => {
                  const st = VACCINE_STATUS_STYLES[v.status] || VACCINE_STATUS_STYLES.upcoming;
                  return (
                    <tr key={v.id} className="border-b last:border-0" style={{ borderColor: 'var(--nc-border)' }}>
                      <td className="py-2.5 pe-3">
                        <div className="font-semibold">{v.vaccineName}</div>
                        {v.notes && <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>{v.notes}</div>}
                      </td>
                      <td className="py-2.5 px-2 font-mono-num whitespace-nowrap">{v.ageDueWeeks} wk</td>
                      <td className="py-2.5 px-2 font-mono-num whitespace-nowrap">
                        {v.dueDate}
                        {v.completedDate && (
                          <div className="text-[10px]" style={{ color: 'var(--nc-primary)' }}>Done {v.completedDate}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ backgroundColor: st.bg, color: st.color }}>
                          {st.label}
                        </span>
                      </td>
                      <td className="py-2.5 ps-2 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleVaccine(v)}
                            title={v.status === 'completed' ? 'Mark as due' : 'Mark completed'}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                            style={{ borderColor: 'var(--nc-border)', color: v.status === 'completed' ? 'var(--nc-muted)' : 'var(--nc-primary)' }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {v.status === 'completed' ? 'Undo' : 'Complete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteVaccine(v.id)}
                            aria-label={`Delete ${v.vaccineName}`}
                            className="p-1.5 rounded-full cursor-pointer hover:opacity-75"
                            style={{ color: 'var(--nc-muted)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Milk Feeding & Sleep Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nc-card p-5">
          <h2 className="text-sm font-bold mb-3">7-Day Feeds &amp; Milk Volume (ml)</h2>
          <div className="w-full h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.barSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="milkVolumeMl" name="Milk volume (ml)" fill="#3B7DD8" radius={[6, 6, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="nc-card p-5">
          <h2 className="text-sm font-bold mb-3 flex items-center gap-1.5">
            <Moon className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
            7-Day Sleep Hours Log
          </h2>
          <div className="w-full h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.sleepSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <YAxis unit="h" domain={[0, 18]} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="sleepHours" name="Sleep (hrs)" fill="var(--nc-primary)" radius={[6, 6, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Log Feed + Log Sleep */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nc-card p-5 space-y-4">
          <form onSubmit={logFeed} className="space-y-3">
            <h3 className="text-sm font-bold">Log New Milk / Solid Feed</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select value={feedType} onChange={(e) => setFeedType(e.target.value as typeof feedType)} className="w-full px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}>
                <option value="breast_milk">Breast milk</option>
                <option value="formula">Formula</option>
                <option value="solid">Soft solid puree</option>
              </select>
              {feedType !== 'solid' ? (
                <input type="number" min={10} max={400} value={volumeMl} onChange={(e) => setVolumeMl(Number(e.target.value))} placeholder="Volume (ml)" className="w-full px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
              ) : (
                <input value={solidFood} onChange={(e) => setSolidFood(e.target.value)} placeholder="e.g. Smooth ragi porridge" className="w-full px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
              )}
            </div>
            <button type="submit" className="w-full py-2 rounded-full text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}>
              Save Feed Log
            </button>
          </form>

          <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--nc-border)' }}>
            <h4 className="text-xs font-bold">Milk Feeding Records ({data.feedLogs.length})</h4>
            <div className="max-h-56 overflow-y-auto space-y-1.5 pe-1">
              {data.feedLogs.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>No feeding logs yet.</p>
              ) : (
                data.feedLogs.slice(0, 15).map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                    <div className="min-w-0">
                      <span className="font-semibold capitalize">{f.feedType.replace('_', ' ')}</span>
                      <span className="ms-2 font-mono-num" style={{ color: 'var(--nc-primary)' }}>
                        {f.feedType === 'solid' ? (f.solidFood || 'Puree') : `${f.volumeMl} ml`}
                      </span>
                      <div className="text-[10px]" style={{ color: 'var(--nc-muted)' }}>
                        {new Date(f.loggedAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteFeed(f.id)}
                      aria-label="Delete feed log"
                      className="p-1.5 rounded cursor-pointer hover:opacity-75 shrink-0"
                      style={{ color: 'var(--nc-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="nc-card p-5 space-y-4">
          <form onSubmit={logSleep} className="space-y-3">
            <h3 className="text-sm font-bold">Log Sleep Hours</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input type="number" step="0.5" min="0.5" max="24" required value={sleepHours} onChange={(e) => setSleepHours(e.target.value)} placeholder="Hours (e.g. 13.5)" className="w-full px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
              <input type="date" required value={sleepDate} onChange={(e) => setSleepDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-xs font-mono-num" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
            </div>
            <input value={sleepNotes} onChange={(e) => setSleepNotes(e.target.value)} placeholder="Optional notes (e.g. 2 naps + overnight)" className="w-full px-3 py-2 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }} />
            <button type="submit" className="w-full py-2 rounded-full text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}>
              Save Sleep Log
            </button>
          </form>

          <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--nc-border)' }}>
            <h4 className="text-xs font-bold">Recent Sleep Logs ({data.sleepLogs.length})</h4>
            <div className="max-h-56 overflow-y-auto space-y-1.5 pe-1">
              {data.sleepLogs.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>No sleep records yet.</p>
              ) : (
                data.sleepLogs.slice(0, 15).map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                    <div className="min-w-0">
                      <span className="font-semibold font-mono-num">{s.sleepDate}</span>
                      <span className="ms-2 font-bold font-mono-num" style={{ color: 'var(--nc-primary)' }}>{s.sleepHours} hrs</span>
                      {s.notes && <div className="text-[10px] truncate" style={{ color: 'var(--nc-muted)' }}>{s.notes}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSleep(s.id)}
                      aria-label="Delete sleep log"
                      className="p-1.5 rounded cursor-pointer hover:opacity-75 shrink-0"
                      style={{ color: 'var(--nc-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Foods Guidance */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="nc-card p-5 space-y-2">
          <h3 className="text-sm font-bold" style={{ color: 'var(--nc-primary)' }}>Foods to Introduce (6m+)</h3>
          <ul className="text-xs space-y-1.5 list-disc ps-4" style={{ color: 'var(--nc-muted)' }}>
            {data.introduce.map((i) => <li key={i}>{i}</li>)}
          </ul>
        </div>
        <div className="nc-card p-5 space-y-2">
          <h3 className="text-sm font-bold" style={{ color: 'var(--nc-coral)' }}>Foods to Avoid (&lt;12m)</h3>
          <ul className="text-xs space-y-1.5 list-disc ps-4" style={{ color: 'var(--nc-muted)' }}>
            {data.avoid.map((i) => <li key={i}>{i}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function SeniorCarePage() {
  const { activeAccount, dataVersion } = useApp();
  const [data, setData] = useState<{
    profile: { mobility: string; chewingDifficulty: string; appetite: string; caregiverName: string; caregiverPhone: string; notes: string };
    barGraph: { metric: string; consumed: number; target: number; unit: string }[];
    recommendations: { prefer: { food: string; reason: string }[]; limit: { food: string; reason: string }[]; avoid: { food: string; reason: string }[] };
    disclaimer: string;
  } | null>(null);

  useEffect(() => {
    if (!activeAccount) return;
    apiFetch<NonNullable<typeof data>>('/api/care/senior').then(setData).catch(() => undefined);
  }, [activeAccount, dataVersion]);

  if (!data) return <div className="nc-card h-64 animate-pulse" />;

  const chartData = data.barGraph.map((b) => ({
    metric: b.metric,
    pct: Math.min(160, Math.round((b.consumed / Math.max(0.01, b.target)) * 100)),
    consumed: b.consumed,
    target: b.target,
    unit: b.unit,
  }));

  return (
    <div className="space-y-5">
      <CareHeader
        moduleType="SENIOR"
        title="Senior Care (60+)"
        subtitle={`Mobility: ${data.profile.mobility.replace('_', ' ')} · Texture: ${data.profile.chewingDifficulty} chewing difficulty · Appetite: ${data.profile.appetite}`}
        disclaimer={data.disclaimer}
        icon={Users}
      />

      <div className="nc-card p-5">
        <h2 className="text-base font-bold mb-1">7-Day Average vs Senior Nutrition Target (%)</h2>
        <p className="text-xs mb-4" style={{ color: 'var(--nc-muted)' }}>Focuses on protein (1.2 g/kg), hydration, calcium, vitamin D, and soluble fibre.</p>
        <div className="w-full h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
              <XAxis dataKey="metric" tick={{ fontSize: 12, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
              <YAxis unit="%" domain={[0, 120]} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(_v, _n, item) => [`${item.payload.consumed} / ${item.payload.target} ${item.payload.unit} (${item.payload.pct}%)`, '7-Day Avg']}
                contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '12px', fontSize: '12px' }}
              />
              <Bar dataKey="pct" name="% of Target" fill="var(--nc-amber)" radius={[8, 8, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <FoodGuidanceGrid recs={data.recommendations} />
    </div>
  );
}
