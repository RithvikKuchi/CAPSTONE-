import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Camera,
  Check,
  Droplets,
  FileText,
  MessageSquareHeart,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import { NutrientBarGraph } from '../components/NutrientBarGraph';
import { CoachPanel } from '../components/CoachPanel';
import type { DashboardResponse } from '../types';

const MEAL_BREAKFAST_IMG = '/src/assets/images/meal_indian_breakfast_1797670460604.jpg';
const MEAL_LUNCH_IMG = '/src/assets/images/meal_indian_lunch_1797670463182.jpg';

const SLOT_LABEL: Record<string, string> = {
  breakfast: 'Breakfast',
  mid_morning: 'Mid-morning',
  lunch: 'Lunch',
  evening_snack: 'Evening snack',
  dinner: 'Dinner',
};

function CalorieRing({ consumed, target }: { consumed: number; target: number }) {
  const pct = Math.min(100, target > 0 ? Math.round((consumed / target) * 100) : 0);
  const rem = Math.max(0, target - consumed);
  const r = 56;
  const circ = 2 * Math.PI * r;
  const dash = circ * (1 - pct / 100);
  return (
    <div className="relative w-36 h-36 shrink-0 mx-auto">
      <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-label={`Calories ${consumed} of ${target}`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--nc-ring-track)" strokeWidth="12" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke="var(--nc-primary)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dash}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-extrabold font-mono-num leading-none">{consumed}</span>
        <span className="text-[11px] mt-0.5" style={{ color: 'var(--nc-muted)' }}>
          / {target} kcal
        </span>
        <span className="text-[10px] font-semibold mt-1" style={{ color: 'var(--nc-primary)' }}>
          {rem} left
        </span>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { activeAccount, dataVersion, bumpDataVersion, notify, coachOpen, setCoachOpen, theme } = useApp();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [range, setRange] = useState<'week' | 'month'>('week');
  const [liveMode, setLiveMode] = useState(true);
  const [showWeight, setShowWeight] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(() => {
    if (!activeAccount || activeAccount.accountType === 'INFANT') return;
    apiFetch<DashboardResponse>(`/api/nutrition/dashboard?range=${range}`)
      .then((res) => setData(res))
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [activeAccount, range, notify]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, dataVersion]);

  if (activeAccount?.accountType === 'INFANT') {
    return <Navigate to="/care/infant" replace />;
  }

  const handleAddWater = async () => {
    try {
      const res = await apiFetch<{ waterMl: number }>('/api/nutrition/water', {
        method: 'POST',
        body: JSON.stringify({ amountMl: 250 }),
      });
      notify(`Logged +250 ml water (${res.waterMl} ml today)`);
      if (liveMode) bumpDataVersion();
      else loadDashboard();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleMarkMealEaten = async (mealId: number, mealName: string) => {
    try {
      await apiFetch(`/api/meals/${mealId}/eat`, { method: 'POST' });
      notify(`Logged ${mealName} to today's intake`);
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-5 animate-pulse">
        <div className="nc-card h-28" />
        <div className="nc-card h-44" />
        <div className="nc-card h-72" />
      </div>
    );
  }

  if (!data) return null;

  const firstName = data.account.displayName.split(' ')[0];
  const todayFormatted = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const waterPct = data.targets.waterMl > 0 ? Math.min(100, Math.round((data.today.waterMl / data.targets.waterMl) * 100)) : 0;
  const calRemaining = Math.max(0, data.targets.calorieTarget - data.today.caloriesKcal);

  const macroCards = [
    { label: t('dashboard.protein'), cur: data.today.proteinG, target: data.targets.proteinG, unit: 'g', color: 'var(--nc-primary)' },
    { label: t('dashboard.carbs'), cur: data.today.carbsG, target: data.targets.carbsG, unit: 'g', color: 'var(--nc-coral)' },
    { label: t('dashboard.fat'), cur: data.today.fatG, target: data.targets.fatG, unit: 'g', color: 'var(--nc-amber)' },
    { label: t('dashboard.fibre'), cur: data.today.fibreG, target: data.targets.fibreG, unit: 'g', color: theme === 'dark' ? '#63B8A6' : '#3C8D7C' },
    { label: t('dashboard.water'), cur: data.today.waterMl, target: data.targets.waterMl, unit: 'ml', color: '#4B8EDB', isWater: true },
  ];

  const proteinColor = theme === 'dark' ? '#5BBF7D' : '#2E6B43';
  const carbsColor = theme === 'dark' ? '#FF8A70' : '#F26B4F';
  const fatColor = theme === 'dark' ? '#F5C65C' : '#F2B84B';

  return (
    <div className="flex flex-col xl:flex-row gap-5 items-start">
      {/* Main Dashboard Column */}
      <div className="flex-1 min-w-0 w-full space-y-5">
        {/* 1. Welcome Card */}
        <section className="nc-card p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs mb-1" style={{ color: 'var(--nc-muted)' }}>
              <span>{todayFormatted}</span>
              <span aria-hidden="true">·</span>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }}
              >
                {t(`categories.${data.category || data.account.accountType}`, data.account.accountType)}
              </span>
              {data.dietaryPreference && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border" style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}>
                  {data.dietaryPreference.replace('_', '-')} · {(data.activityLevel || 'moderate').replace('_', ' ')}
                </span>
              )}
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {t('dashboard.welcome', { name: firstName })}
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--nc-muted)' }}>
              Hydration at <strong className="font-mono-num" style={{ color: 'var(--nc-text)' }}>{waterPct}%</strong>
              <span className="mx-2">·</span>
              <strong className="font-mono-num" style={{ color: 'var(--nc-text)' }}>{calRemaining} kcal</strong> remaining today
              <span className="mx-2">·</span>
              Focus: balanced protein &amp; fibre
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            {data.dietProgress && (
              <div className="w-44">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span style={{ color: 'var(--nc-muted)' }}>{t('dashboard.dietProgress', 'Daily Diet Progress')}</span>
                  <span className="font-bold font-mono-num" style={{ color: 'var(--nc-primary)' }}>
                    {data.dietProgress.mealCompletionPct}%
                  </span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nc-ring-track)' }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${data.dietProgress.mealCompletionPct}%`, backgroundColor: 'var(--nc-primary)' }}
                  />
                </div>
                <div className="text-[11px] mt-1 font-mono-num" style={{ color: 'var(--nc-muted)' }}>
                  {data.dietProgress.eatenMeals} / {data.dietProgress.plannedMeals} planned meals logged
                </div>
              </div>
            )}
            {!coachOpen && (
              <button
                type="button"
                onClick={() => setCoachOpen(true)}
                className="hidden xl:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }}
              >
                <MessageSquareHeart className="w-4 h-4" />
                Coach
              </button>
            )}
          </div>
        </section>

        {/* 2. Macro Tracker */}
        <section className="nc-card p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-4">
            <h2 className="text-base font-bold">{t('dashboard.macroTracker')}</h2>
            <span className="text-xs font-mono-num" style={{ color: 'var(--nc-muted)' }}>
              Target: {data.targets.calorieTarget} kcal · BMI {data.targets.bmi ?? 'N/A'} ({data.targets.bmiCategory})
            </span>
          </div>
          <div className="flex flex-col md:flex-row items-center gap-6">
            <CalorieRing consumed={data.today.caloriesKcal} target={data.targets.calorieTarget} />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 flex-1 w-full">
              {macroCards.map((m) => {
                const pct = Math.min(100, m.target > 0 ? Math.round((m.cur / m.target) * 100) : 0);
                return (
                  <div
                    key={m.label}
                    className="rounded-2xl p-3 border flex flex-col justify-between min-w-0"
                    style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--nc-muted)' }}>{m.label}</span>
                      <span className="text-[11px] font-mono-num font-bold shrink-0">{pct}%</span>
                    </div>
                    <div className="mb-2">
                      <div className="text-base font-extrabold font-mono-num leading-tight">{m.cur}</div>
                      <div className="text-[11px] font-mono-num whitespace-nowrap" style={{ color: 'var(--nc-muted)' }}>
                        of {m.target}{m.unit}
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nc-ring-track)' }}>
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: m.color }} />
                    </div>
                    {m.isWater && (
                      <button
                        type="button"
                        onClick={handleAddWater}
                        className="mt-2.5 w-full inline-flex items-center justify-center gap-1 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--nc-card)', color: '#3B7DD8', border: '1px solid var(--nc-border)' }}
                      >
                        <Droplets className="w-3 h-3" />
                        {t('dashboard.addWater')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. Intake Trend */}
        <section className="nc-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold">{t('dashboard.intakeTrend')}</h2>
              <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>
                {data.forecastMeta.enabled
                  ? `Dashed trend: ${data.forecastMeta.model} (MAE ${data.forecastMeta.mae} kcal vs baseline ${data.forecastMeta.baselineMae} kcal)`
                  : data.forecastMeta.reason || 'Not enough data yet for 7-day forecast.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setLiveMode(!liveMode)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer"
                style={
                  liveMode
                    ? { backgroundColor: 'var(--nc-mint)', borderColor: 'var(--nc-primary)', color: 'var(--nc-mint-text)' }
                    : { backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }
                }
              >
                {t('dashboard.live')}: {liveMode ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setShowWeight(!showWeight)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer"
                style={
                  showWeight
                    ? { backgroundColor: 'var(--nc-primary)', borderColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }
                    : { backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }
                }
              >
                {t('dashboard.weightBmi')}
              </button>
              <div className="flex p-0.5 rounded-lg border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                <button
                  type="button"
                  onClick={() => setRange('week')}
                  className="px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer"
                  style={range === 'week' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' } : { color: 'var(--nc-muted)' }}
                >
                  {t('dashboard.weekly')}
                </button>
                <button
                  type="button"
                  onClick={() => setRange('month')}
                  className="px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer"
                  style={range === 'month' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' } : { color: 'var(--nc-muted)' }}
                >
                  {t('dashboard.monthly')}
                </button>
              </div>
            </div>
          </div>

          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.intakeTrend} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--nc-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={{ stroke: 'var(--nc-border)' }} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                {showWeight && (
                  <YAxis yAxisId="right" orientation="right" domain={['dataMin - 2', 'dataMax + 2']} tick={{ fontSize: 11, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} unit="kg" />
                )}
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--nc-card)',
                    borderColor: 'var(--nc-border)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--nc-text)',
                  }}
                />
                <Bar yAxisId="left" dataKey="proteinG" name="Protein (g)" stackId="macros" fill={proteinColor} radius={[0, 0, 0, 0]} maxBarSize={32} />
                <Bar yAxisId="left" dataKey="carbsG" name="Carbs (g)" stackId="macros" fill={carbsColor} radius={[0, 0, 0, 0]} maxBarSize={32} />
                <Bar yAxisId="left" dataKey="fatG" name="Fat (g)" stackId="macros" fill={fatColor} radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="proteinG"
                  name="Protein trend"
                  stroke={proteinColor}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3 }}
                />
                {showWeight && (
                  <Line yAxisId="right" type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="#4B8EDB" strokeWidth={2.5} dot={{ r: 3 }} />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-4 mt-3 text-[11px]" style={{ color: 'var(--nc-muted)' }}>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: proteinColor }} />Protein</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: carbsColor }} />Carbs</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: fatColor }} />Fat</span>
            <span className="ms-auto">Last 4 points reflect projected trend estimate (dashed)</span>
          </div>
        </section>

        {/* 4. Today's Meal Plan Carousel */}
        <section className="nc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">{t('dashboard.todaysMeals')}</h2>
            <Link to="/planner" className="text-xs font-semibold inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--nc-primary)' }}>
              {t('dashboard.viewAll')}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {data.todayMeals.map((meal, idx) => (
              <div
                key={meal.id}
                className="rounded-2xl border overflow-hidden flex flex-col"
                style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}
              >
                {idx === 0 || idx === 2 ? (
                  <img
                    src={idx === 0 ? MEAL_BREAKFAST_IMG : MEAL_LUNCH_IMG}
                    alt={meal.foodName}
                    referrerPolicy="no-referrer"
                    className="w-full h-24 object-cover"
                  />
                ) : (
                  <div
                    className="w-full h-24 flex flex-col items-center justify-center p-2 text-center border-b"
                    style={{
                      borderColor: 'var(--nc-border)',
                      backgroundColor:
                        theme === 'dark'
                          ? 'rgba(91,191,125,0.08)'
                          : idx === 1
                          ? '#FDF4E1'
                          : idx === 3
                          ? '#FDECE7'
                          : '#E8F3EB',
                    }}
                  >
                    <span
                      className="text-lg font-extrabold font-mono-num"
                      style={{ color: idx === 1 ? '#B7791F' : idx === 3 ? '#C2412D' : 'var(--nc-primary)' }}
                    >
                      {meal.caloriesKcal}
                    </span>
                    <span className="text-[10px] font-semibold" style={{ color: 'var(--nc-muted)' }}>
                      kcal · GI {meal.glycemicIndex}
                    </span>
                  </div>
                )}
                <div className="p-3 flex-1 flex flex-col">
                  <span className="text-[11px] font-semibold" style={{ color: 'var(--nc-muted)' }}>
                    {SLOT_LABEL[meal.mealSlot] || meal.mealSlot}
                  </span>
                  <h3 className="text-sm font-bold leading-snug mt-0.5 line-clamp-2">{meal.foodName}</h3>
                  <p className="text-xs font-mono-num mt-1" style={{ color: 'var(--nc-muted)' }}>
                    {meal.servingLabel} · {meal.caloriesKcal} kcal
                  </p>
                  <p className="text-[11px] mt-1.5" style={{ color: 'var(--nc-primary)' }}>
                    {[
                      meal.allergenSafe ? 'Allergen-Safe' : null,
                      meal.diabetesAware ? 'Diabetes-Aware' : null,
                      meal.highFibre ? 'High Fibre' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <button
                    type="button"
                    disabled={meal.eaten}
                    onClick={() => handleMarkMealEaten(meal.id, meal.foodName)}
                    className="mt-auto pt-2.5 w-full flex items-center justify-center gap-1 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer disabled:opacity-70"
                    style={
                      meal.eaten
                        ? { backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }
                        : { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)', border: '1px solid var(--nc-border)' }
                    }
                  >
                    {meal.eaten && <Check className="w-3 h-3" />}
                    {meal.eaten ? 'Logged' : 'Mark eaten'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4b. Today's Meal Plan */}
        {data.todayMenuPlan && (
          <section className="nc-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold">
                  Today&apos;s Meal Plan ({data.todayMenuPlan.weekday})
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
                  Daily Menu · Cycle Day {data.todayMenuPlan.cycleDay}
                  {data.todayMenuPlan.specialEvent ? ` · Festive Special` : ''}
                </p>
              </div>
              <Link
                to="/planner"
                className="text-xs font-semibold inline-flex items-center gap-1 hover:underline"
                style={{ color: 'var(--nc-primary)' }}
              >
                Open Meal Planner
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(['breakfast', 'lunch', 'hitea', 'dinner'] as const).map((slotKey) => {
                const slot = data.todayMenuPlan!.slots[slotKey];
                const recs = slot.dishes.filter((d) => d.recommended).slice(0, 3);
                return (
                  <div
                    key={slotKey}
                    className="rounded-2xl border p-3.5 flex flex-col justify-between gap-2"
                    style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-bold" style={{ color: 'var(--nc-muted)' }}>
                          {slot.label}
                        </span>
                        <span className="text-[10px] font-mono-num font-semibold" style={{ color: 'var(--nc-primary)' }}>
                          {slot.totals.kcal} kcal
                        </span>
                      </div>
                      {slot.specialEventNote && (
                        <div className="text-[10px] font-semibold mb-1" style={{ color: '#B45309' }}>
                          Diwali fallback dinner
                        </div>
                      )}
                      <ul className="space-y-1">
                        {recs.map((dish) => {
                          const color = dish.containsEgg ? '#D97706' : dish.diet === 'nonveg' ? '#DC2626' : '#16A34A';
                          return (
                            <li key={dish.name} className="flex items-start gap-1.5 text-xs leading-snug">
                              <span
                                className="w-2.5 h-2.5 rounded-[2px] border inline-flex items-center justify-center shrink-0 mt-1"
                                style={{ borderColor: color }}
                              >
                                <span className="w-1 h-1 rounded-full" style={{ backgroundColor: color }} />
                              </span>
                              <span className="font-medium truncate">{dish.name}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num pt-1.5 border-t whitespace-nowrap" style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
                      <span><strong style={{ color: 'var(--nc-primary)' }}>{slot.totals.proteinG}g</strong> protein</span>
                      <span>{slot.dishes.length} opts</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 5. Specialized Modules 2x2 Grid (includes Daily Intake Nutrient Bar Graph!) */}
        <section>
          <h2 className="text-base font-bold mb-3">{t('dashboard.specialized')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Tile 1: AI Food Scanner */}
            <div className="nc-card p-5 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-3">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Camera className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
                    AI Food Scanner
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--nc-muted)' }}>
                    {data.lastScan
                      ? `Last scan: ${data.lastScan.foodName} (${Math.round(data.lastScan.confidence * 100)}% match · ${data.lastScan.caloriesKcal} kcal)`
                      : 'Scan or search 155+ Indian & global foods.'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                    <div className="font-bold font-mono-num">155+</div>
                    <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>Catalog foods</div>
                  </div>
                  <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                    <div className="font-bold font-mono-num">3 Modes</div>
                    <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>Scan · Upload · Search</div>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Link
                  to="/scanner"
                  className="px-4 py-2 rounded-full text-xs font-semibold"
                  style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                >
                  Open Scanner
                </Link>
                <Link
                  to="/coach"
                  className="px-3.5 py-2 rounded-full text-xs font-semibold border inline-flex items-center gap-1"
                  style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }}
                >
                  <MessageSquareHeart className="w-3.5 h-3.5" style={{ color: 'var(--nc-primary)' }} />
                  Junk Food in Coach
                </Link>
              </div>
            </div>

            {/* Tile 2: Recommended Diet Based on Health Report & Profile */}
            <div className="nc-card p-5 flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
                  {t('dashboard.recommendedDiet', 'Recommended Diet (Health Report)')}
                </h3>
                <p className="text-xs mt-1" style={{ color: 'var(--nc-muted)' }}>
                  {data.recommendedDiet?.basedOnReport
                    ? `Tailored from your verified labs · ${(data.dietaryPreference || 'vegetarian').replace('_', '-')}`
                    : `Based on your saved profile · ${(data.dietaryPreference || 'vegetarian').replace('_', '-')}`}
                </p>
                <div className="mt-2.5 space-y-1.5">
                  {(data.recommendedDiet?.summary || []).slice(0, 2).map((line, i) => (
                    <p key={i} className="text-xs leading-snug">{line}</p>
                  ))}
                  {data.recommendedDiet?.foods && data.recommendedDiet.foods.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {data.recommendedDiet.foods.slice(0, 4).map((f) => (
                        <div key={f.name} className="px-2.5 py-1.5 rounded-xl border text-[11px]" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
                          <div className="font-semibold truncate">{f.name}</div>
                          <div style={{ color: 'var(--nc-primary)' }}>{f.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Link to="/reports" className="text-xs font-semibold inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--nc-primary)' }}>
                  View report analysis &amp; diet <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link to="/planner" className="text-xs font-semibold inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--nc-text)' }}>
                  See my timetable <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <p className="text-[10px]" style={{ color: 'var(--nc-muted)' }}>
                General guidance, not medical advice.
              </p>
            </div>

            {/* Tile 3: Health Report OCR */}
            <div className="nc-card p-5 flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <FileText className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
                  Health Report OCR
                </h3>
                {data.latestVerifiedLabs ? (
                  <div className="mt-2 space-y-1.5">
                    <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
                      Latest verified report: {data.latestVerifiedLabs.reportDate}
                    </p>
                    {data.latestVerifiedLabs.parameters.map((p) => (
                      <div key={p.name} className="flex items-center justify-between text-xs border-b pb-1" style={{ borderColor: 'var(--nc-border)' }}>
                        <span>{p.name}</span>
                        <span className="font-mono-num font-semibold">
                          {p.value} {p.unit} ·{' '}
                          <span style={{ color: p.status === 'Within' ? 'var(--nc-primary)' : 'var(--nc-coral)' }}>
                            {p.status}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs mt-2" style={{ color: 'var(--nc-muted)' }}>
                    No verified lab reports yet. Upload PDF, JPG, or PNG to extract and confirm values.
                  </p>
                )}
              </div>
              <Link to="/reports" className="text-xs font-semibold inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--nc-primary)' }}>
                Upload or review reports <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* Tile 4: Daily Intake Nutrient Bar Graph (replaces Knowledge Graph!) */}
            <div className="nc-card p-5">
              <NutrientBarGraph
                todayData={data.nutrientBreakdownToday}
                weekData={data.nutrientBreakdownWeek}
                compact
              />
            </div>
          </div>
        </section>

        {/* 6. Recent Activity & Insights */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="nc-card p-5">
            <h2 className="text-sm font-bold mb-3">Recent Activity</h2>
            <div className="space-y-2.5">
              {data.recentActivity.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>No activity logged today yet.</p>
              ) : (
                data.recentActivity.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-xs border-b pb-2 last:border-b-0 last:pb-0" style={{ borderColor: 'var(--nc-border)' }}>
                    <span className="font-medium truncate">{item.title}</span>
                    <span className="font-mono-num shrink-0 ms-2" style={{ color: 'var(--nc-muted)' }}>{item.subtitle}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="nc-card p-5">
            <h2 className="text-sm font-bold mb-3">Personalized Insights</h2>
            <div className="space-y-2.5">
              {data.insights.map((ins) => (
                <div
                  key={ins.id}
                  className="text-xs p-3 rounded-xl border"
                  style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}
                >
                  <span className="font-semibold me-1.5" style={{ color: ins.severity === 'positive' ? 'var(--nc-primary)' : ins.severity === 'attention' ? 'var(--nc-coral)' : '#3B7DD8' }}>
                    {ins.severity === 'positive' ? 'On track' : ins.severity === 'attention' ? 'Attention' : 'Tip'} ·
                  </span>
                  {ins.fallback}
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 7. Docked AI Nutrition Coach Panel (Desktop Right Rail) */}
      {coachOpen && (
        <aside className="hidden xl:block w-80 2xl:w-[340px] shrink-0 xl:sticky xl:top-20 xl:self-start">
          <CoachPanel onClose={() => setCoachOpen(false)} />
        </aside>
      )}
    </div>
  );
}
