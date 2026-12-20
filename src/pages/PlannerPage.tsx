import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Check,
  Clock,
  Plus,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import { MealPlanCoachSidebar } from '../components/MealPlanCoachSidebar';
import type {
  DailyMealSlotCard,
  PlannerSlotKey,
  TodayMealPlanResponse,
  WeeklyMealPlanResponse,
} from '../types';

const MEAL_IMAGES: Record<PlannerSlotKey, string> = {
  breakfast: '/src/assets/images/meal_breakfast_bowl_1797775272890.jpg',
  lunch: '/src/assets/images/meal_lunch_thali_1797775272695.jpg',
  snack: '/src/assets/images/meal_evening_snack_1797775275282.jpg',
  dinner: '/src/assets/images/meal_dinner_plate_1797775274370.jpg',
};

const SLOT_ORDER: PlannerSlotKey[] = ['breakfast', 'lunch', 'snack', 'dinner'];

function MealThumb({ slot, alt }: { slot: PlannerSlotKey; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className="w-full aspect-[4/3] rounded-xl flex flex-col items-center justify-center gap-1.5"
        style={{ backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-primary)' }}
      >
        <Utensils className="w-7 h-7" aria-hidden="true" />
        <span className="text-[11px] font-semibold capitalize">{slot}</span>
      </div>
    );
  }
  return (
    <div className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-[var(--nc-surface-subtle)]">
      <img
        src={MEAL_IMAGES[slot]}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-200 hover:scale-[1.03]"
      />
    </div>
  );
}

function StatusLabel({ status }: { status: DailyMealSlotCard['status'] }) {
  if (status === 'taken') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0"
        style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }}
      >
        <Check className="w-3 h-3" aria-hidden="true" />
        Logged
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0"
        style={{ backgroundColor: 'rgba(242, 107, 79, 0.14)', color: 'var(--nc-coral)' }}
      >
        <X className="w-3 h-3" aria-hidden="true" />
        Skipped
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0"
        style={{ backgroundColor: 'rgba(242, 184, 75, 0.18)', color: '#9A6700' }}
      >
        <Clock className="w-3 h-3" aria-hidden="true" />
        Pending
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0"
      style={{ backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-muted)' }}
    >
      <Clock className="w-3 h-3" aria-hidden="true" />
      Upcoming
    </span>
  );
}

function DietIndicator({ diet, containsEgg }: { diet: 'veg' | 'nonveg'; containsEgg: boolean }) {
  const color = containsEgg ? '#D97706' : diet === 'nonveg' ? '#DC2626' : '#16A34A';
  const label = containsEgg ? 'Contains egg' : diet === 'nonveg' ? 'Non-vegetarian' : 'Vegetarian';
  return (
    <span
      className="w-3 h-3 rounded-[2px] border inline-flex items-center justify-center shrink-0"
      style={{ borderColor: color }}
      title={label}
      aria-label={label}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

export function PlannerPage() {
  const { activeAccount, isViewOnly, dataVersion, bumpDataVersion, notify } = useApp();
  const [plan, setPlan] = useState<TodayMealPlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busySlot, setBusySlot] = useState<PlannerSlotKey | null>(null);

  // Add / Swap Meal Modal
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapSlot, setSwapSlot] = useState<PlannerSlotKey>('breakfast');
  const [selectedDishes, setSelectedDishes] = useState<Record<string, boolean>>({});
  const [savingSwap, setSavingSwap] = useState(false);

  // Weekly Plan Modal
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [weekly, setWeekly] = useState<WeeklyMealPlanResponse | null>(null);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const [weeklyTab, setWeeklyTab] = useState<1 | 2>(1);

  useEffect(() => {
    if (!activeAccount) return;
    setLoading(true);
    apiFetch<TodayMealPlanResponse>('/api/meal-plan/today')
      .then((res) => setPlan(res))
      .catch((err) => notify((err as Error).message, 'error'))
      .finally(() => setLoading(false));
  }, [activeAccount, dataVersion]);

  const handleLogSlot = async (
    slot: PlannerSlotKey,
    status: 'taken' | 'skipped',
    dishes?: string[]
  ) => {
    if (!plan || isViewOnly) return;
    setBusySlot(slot);
    try {
      const updated = await apiFetch<TodayMealPlanResponse>('/api/meal-plan/log', {
        method: 'POST',
        body: JSON.stringify({ slot, status, dishes, date: plan.date }),
      });
      setPlan(updated);
      bumpDataVersion();
      const label = updated.meals.find((m) => m.slot === slot)?.label || slot;
      notify(status === 'taken' ? `${label} marked as taken` : `${label} marked as skipped`);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBusySlot(null);
    }
  };

  const openSwapModal = (slot?: PlannerSlotKey) => {
    if (!plan) return;
    const targetSlot = slot ?? plan.meals.find((m) => m.status !== 'taken')?.slot ?? 'breakfast';
    setSwapSlot(targetSlot);
    const meal = plan.meals.find((m) => m.slot === targetSlot);
    const initial: Record<string, boolean> = {};
    if (meal) {
      for (const name of meal.selectedDishes) initial[name] = true;
    }
    setSelectedDishes(initial);
    setSwapOpen(true);
  };

  const switchSwapSlot = (slot: PlannerSlotKey) => {
    setSwapSlot(slot);
    const meal = plan?.meals.find((m) => m.slot === slot);
    const initial: Record<string, boolean> = {};
    if (meal) {
      for (const name of meal.selectedDishes) initial[name] = true;
    }
    setSelectedDishes(initial);
  };

  const handleSaveSwap = async () => {
    if (!plan) return;
    const meal = plan.meals.find((m) => m.slot === swapSlot);
    if (!meal) return;
    const chosen = meal.availableItems.filter((i) => selectedDishes[i.name]).map((i) => i.name);
    if (chosen.length === 0) {
      notify('Select at least one item from today’s menu.', 'error');
      return;
    }
    setSavingSwap(true);
    try {
      await handleLogSlot(swapSlot, 'taken', chosen);
      setSwapOpen(false);
    } finally {
      setSavingSwap(false);
    }
  };

  const openWeeklyPlan = async () => {
    setWeeklyOpen(true);
    if (weekly) return;
    setWeeklyLoading(true);
    try {
      const res = await apiFetch<WeeklyMealPlanResponse>('/api/meal-plan/weekly');
      setWeekly(res);
      const todayDay = res.days.find((d) => d.isToday);
      if (todayDay && todayDay.week === 2) setWeeklyTab(2);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setWeeklyLoading(false);
    }
  };

  const activeSwapMeal = useMemo(
    () => plan?.meals.find((m) => m.slot === swapSlot) ?? null,
    [plan, swapSlot]
  );

  const selectedSwapMacros = useMemo(() => {
    if (!activeSwapMeal) return { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 };
    return activeSwapMeal.availableItems
      .filter((i) => selectedDishes[i.name])
      .reduce(
        (acc, i) => ({
          kcal: Math.round(acc.kcal + i.kcal),
          protein_g: Number((acc.protein_g + i.protein_g).toFixed(1)),
          carbs_g: Number((acc.carbs_g + i.carbs_g).toFixed(1)),
          fat_g: Number((acc.fat_g + i.fat_g).toFixed(1)),
          fiber_g: Number((acc.fiber_g + i.fiber_g).toFixed(1)),
        }),
        { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }
      );
  }, [activeSwapMeal, selectedDishes]);

  if (loading && !plan) {
    return (
      <div className="space-y-4">
        <div className="nc-card h-28 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="nc-card h-80 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (plan && !plan.applicable) {
    return (
      <div className="nc-card p-10 text-center space-y-3 max-w-xl mx-auto mt-8">
        <Utensils className="w-8 h-8 mx-auto" style={{ color: 'var(--nc-primary)' }} />
        <h1 className="text-lg font-bold">Daily Meal Plan Not Applicable</h1>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--nc-muted)' }}>
          {plan.note}
        </p>
        <Link
          to="/care/infant"
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold"
          style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
        >
          Open Infant Care Guide
        </Link>
      </div>
    );
  }

  if (!plan) return null;

  const progressPct = plan.targets.kcal > 0
    ? Math.min(100, Math.round((plan.consumed.kcal / plan.targets.kcal) * 100))
    : 0;

  const macroCards = [
    { key: 'protein', label: 'Protein', consumed: plan.consumed.protein_g, target: plan.targets.protein_g, color: 'var(--nc-primary)' },
    { key: 'carbs', label: 'Carbs', consumed: plan.consumed.carbs_g, target: plan.targets.carbs_g, color: '#2F855A' },
    { key: 'fat', label: 'Fat', consumed: plan.consumed.fat_g, target: plan.targets.fat_g, color: 'var(--nc-coral)' },
    { key: 'fiber', label: 'Fiber', consumed: plan.consumed.fiber_g, target: plan.targets.fiber_g, color: 'var(--nc-amber)' },
  ];

  const weeklyDays = (weekly?.days ?? []).filter((d) => d.week === weeklyTab);

  return (
    <div className="flex flex-col xl:flex-row gap-5 items-start">
      {/* Main Meal Planner Column */}
      <div className="flex-1 min-w-0 w-full space-y-5">
        {/* 1. Top Summary Card */}
        <section className="nc-card p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--nc-muted)' }}>
                <span className="font-semibold" style={{ color: 'var(--nc-primary)' }}>
                  Daily Menu
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{plan.dietaryPreference.replace('_', '-')}</span>
                {plan.specialLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span style={{ color: '#9A6700' }}>{plan.specialLabel}</span>
                  </>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5 text-balance">
                Today&apos;s Meal Plan{' '}
                <span className="font-normal text-lg" style={{ color: 'var(--nc-muted)' }} aria-hidden="true">•</span>{' '}
                <span className="font-semibold text-base sm:text-lg" style={{ color: 'var(--nc-muted)' }}>
                  {plan.dayLabel}
                </span>
              </h1>
            </div>

            {/* 4 Macro Readouts on Right */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              {macroCards.map((m) => {
                const pct = m.target > 0 ? Math.min(100, Math.round((m.consumed / m.target) * 100)) : 0;
                return (
                  <div
                    key={m.key}
                    className="rounded-xl px-3 py-2 border min-w-[104px]"
                    style={{
                      backgroundColor: 'var(--nc-surface-subtle)',
                      borderColor: 'var(--nc-border)',
                    }}
                  >
                    <div className="text-[11px] font-medium" style={{ color: 'var(--nc-muted)' }}>
                      {m.label}
                    </div>
                    <div className="text-xs font-bold font-mono-num mt-0.5 whitespace-nowrap">
                      <span style={{ color: 'var(--nc-text)' }}>{Math.round(m.consumed)}g</span>
                      <span className="font-normal" style={{ color: 'var(--nc-muted)' }}> / {Math.round(m.target)}g</span>
                    </div>
                    <div className="h-1.5 rounded-full mt-1.5 overflow-hidden" style={{ backgroundColor: 'var(--nc-ring-track)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{ width: `${pct}%`, backgroundColor: m.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Progress Bar Row */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold font-mono-num">
                Today: {plan.takenCount}/{plan.totalSlots} Taken{' '}
                <span style={{ color: 'var(--nc-muted)' }} className="font-normal">
                  ({plan.consumed.kcal.toLocaleString()} / {plan.targets.kcal.toLocaleString()} kcal)
                </span>
              </span>
              <span className="font-mono-num font-semibold" style={{ color: 'var(--nc-primary)' }}>
                {progressPct}%
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nc-ring-track)' }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%`, backgroundColor: 'var(--nc-primary)' }}
              />
            </div>
          </div>
        </section>

        {/* 2. 2×2 Meal Cards Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5" aria-label="Recommended Meals">
          {plan.meals.map((meal) => {
            const isBusy = busySlot === meal.slot;
            const isTaken = meal.status === 'taken';
            const isSkipped = meal.status === 'skipped';
            return (
              <article
                key={meal.slot}
                className="nc-card p-3.5 flex flex-col gap-2.5 transition-shadow duration-200"
              >
                {/* Header Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base font-bold truncate">{meal.label}</h2>
                    <span className="text-xs font-mono-num shrink-0" style={{ color: 'var(--nc-muted)' }}>
                      {meal.time}
                    </span>
                  </div>
                  <StatusLabel status={meal.status} />
                </div>

                {/* Image + Info */}
                <div className="grid grid-cols-1 sm:grid-cols-[148px_minmax(0,1fr)] gap-3.5 items-stretch">
                  <MealThumb slot={meal.slot} alt={`${meal.label}: ${meal.activeCombo}`} />
                  <div className="flex flex-col justify-between gap-2 min-w-0">
                    <div>
                      <p className="text-sm font-bold leading-snug line-clamp-3">
                        {meal.activeCombo}
                      </p>
                      <p className="text-[11px] font-mono-num mt-1.5" style={{ color: 'var(--nc-muted)' }}>
                        <strong style={{ color: 'var(--nc-text)' }}>{meal.macros.kcal} kcal</strong>
                        {' · '}
                        {Math.round(meal.macros.protein_g)}g P
                        {' · '}
                        {Math.round(meal.macros.carbs_g)}g C
                        {' · '}
                        {Math.round(meal.macros.fat_g)}g F
                      </p>
                      {meal.specialNote && (
                        <p className="text-[11px] mt-1" style={{ color: '#9A6700' }}>
                          {meal.specialNote}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openSwapModal(meal.slot)}
                      disabled={isViewOnly}
                      className="text-[11px] font-semibold text-start hover:underline cursor-pointer disabled:opacity-50 w-fit"
                      style={{ color: 'var(--nc-primary)' }}
                    >
                      Customize from {meal.availableItems.length} options
                    </button>
                  </div>
                </div>

                {/* Yes / No Toggle */}
                <div className="pt-2.5 border-t space-y-2" style={{ borderColor: 'var(--nc-border)' }}>
                  <div className="text-xs font-medium" style={{ color: 'var(--nc-muted)' }}>
                    Did I take this food today?
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusy || isViewOnly}
                      aria-pressed={isTaken}
                      onClick={() => handleLogSlot(meal.slot, 'taken', meal.selectedDishes)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      style={
                        isTaken
                          ? {
                              backgroundColor: 'var(--nc-primary)',
                              borderColor: 'var(--nc-primary)',
                              color: 'var(--nc-primary-text)',
                            }
                          : {
                              backgroundColor: 'var(--nc-bg)',
                              borderColor: 'var(--nc-border)',
                              color: 'var(--nc-text)',
                            }
                      }
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Yes, Taken
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || isViewOnly}
                      aria-pressed={isSkipped}
                      onClick={() => handleLogSlot(meal.slot, 'skipped', meal.selectedDishes)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      style={
                        isSkipped
                          ? {
                              backgroundColor: 'rgba(242, 107, 79, 0.16)',
                              borderColor: 'var(--nc-coral)',
                              color: 'var(--nc-coral)',
                            }
                          : {
                              backgroundColor: 'var(--nc-bg)',
                              borderColor: 'var(--nc-border)',
                              color: 'var(--nc-text)',
                            }
                      }
                    >
                      <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      No, Skipped
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {/* 3. Bottom Summary Bar */}
        <section className="nc-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold font-mono-num">
              Total tracked today: {plan.consumed.kcal.toLocaleString()} / {plan.targets.kcal.toLocaleString()} kcal
            </div>
            <div className="text-xs font-mono-num" style={{ color: 'var(--nc-muted)' }}>
              {plan.remaining.kcal.toLocaleString()} kcal remaining · {Math.round(plan.remaining.protein_g)}g protein left
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isViewOnly}
              onClick={() => openSwapModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--nc-primary)',
                color: 'var(--nc-primary-text)',
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Meal
            </button>
            <button
              type="button"
              onClick={openWeeklyPlan}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold border cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--nc-card)',
                borderColor: 'var(--nc-border)',
                color: 'var(--nc-text)',
              }}
            >
              <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
              View Weekly Plan
            </button>
          </div>
        </section>
      </div>

      {/* 4. Right Sidebar — AI Nutrition Coach */}
      <div className="w-full xl:w-[320px] shrink-0">
        <MealPlanCoachSidebar
          plan={plan}
          onLogSlot={handleLogSlot}
          onOpenSwapModal={openSwapModal}
          disabled={isViewOnly}
        />
      </div>

      {/* + Add / Swap Meal Modal */}
      {swapOpen && activeSwapMeal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add or swap meal items from today's menu"
        >
          <div className="nc-card-lg w-full max-w-2xl p-5 md:p-6 max-h-[88vh] flex flex-col relative">
            <button
              type="button"
              onClick={() => setSwapOpen(false)}
              aria-label="Close meal selector"
              className="absolute top-4 end-4 p-1.5 rounded-full cursor-pointer hover:bg-[var(--nc-surface-subtle)]"
              style={{ color: 'var(--nc-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="pe-8 mb-3">
              <div className="text-[11px] font-semibold" style={{ color: 'var(--nc-primary)' }}>
                Today&apos;s Daily Menu
              </div>
              <h3 className="text-lg font-extrabold mt-0.5">Add or Swap Meal Items</h3>
            </div>

            {/* Slot Tabs */}
            <div className="flex gap-1.5 overflow-x-auto pb-3 border-b" style={{ borderColor: 'var(--nc-border)' }}>
              {SLOT_ORDER.map((slotKey) => {
                const slotCard = plan.meals.find((m) => m.slot === slotKey);
                const active = swapSlot === slotKey;
                return (
                  <button
                    key={slotKey}
                    type="button"
                    onClick={() => switchSwapSlot(slotKey)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--nc-primary)',
                            borderColor: 'var(--nc-primary)',
                            color: 'var(--nc-primary-text)',
                          }
                        : {
                            backgroundColor: 'var(--nc-bg)',
                            borderColor: 'var(--nc-border)',
                            color: 'var(--nc-text)',
                          }
                    }
                  >
                    {slotCard?.label} · {slotCard?.time}
                  </button>
                );
              })}
            </div>

            {/* Options List */}
            <div className="overflow-y-auto flex-1 py-3 space-y-2 pr-1">
              {activeSwapMeal.availableItems.map((item) => {
                const checked = Boolean(selectedDishes[item.name]);
                return (
                  <label
                    key={`${item.name}-${item.course}`}
                    className="flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors"
                    style={{
                      backgroundColor: checked ? 'var(--nc-mint)' : 'var(--nc-surface-subtle)',
                      borderColor: checked ? 'var(--nc-primary)' : 'var(--nc-border)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedDishes((prev) => ({ ...prev, [item.name]: !prev[item.name] }))
                      }
                      className="mt-1 accent-[#2E6B43]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                        <DietIndicator diet={item.diet} containsEgg={item.containsEgg} />
                        <span>{item.name}</span>
                        {item.recommended && (
                          <span
                            className="text-[10px] font-semibold"
                            style={{ color: 'var(--nc-primary)' }}
                          >
                            Recommended
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num mt-0.5" style={{ color: 'var(--nc-muted)' }}>
                        {item.kcal} kcal · P {item.protein_g}g · C {item.carbs_g}g · F {item.fat_g}g · Fi {item.fiber_g}g
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div
              className="pt-3 border-t flex flex-wrap items-center justify-between gap-3"
              style={{ borderColor: 'var(--nc-border)' }}
            >
              <div className="text-xs font-mono-num">
                Selected: <strong>{selectedSwapMacros.kcal} kcal</strong> ·{' '}
                <strong style={{ color: 'var(--nc-primary)' }}>{selectedSwapMacros.protein_g}g protein</strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSwapOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold border cursor-pointer"
                  style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingSwap}
                  onClick={handleSaveSwap}
                  className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                >
                  {savingSwap ? 'Saving...' : 'Save & Log Meal'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Weekly Plan Modal (14-Day Rotating Schedule) */}
      {weeklyOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Weekly rotating meal plan"
        >
          <div className="nc-card-lg w-full max-w-5xl p-5 md:p-6 max-h-[90vh] flex flex-col relative">
            <button
              type="button"
              onClick={() => setWeeklyOpen(false)}
              aria-label="Close weekly plan"
              className="absolute top-4 end-4 p-1.5 rounded-full cursor-pointer hover:bg-[var(--nc-surface-subtle)]"
              style={{ color: 'var(--nc-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-wrap items-end justify-between gap-3 pe-8 mb-4">
              <div>
                <div className="text-[11px] font-semibold" style={{ color: 'var(--nc-primary)' }}>
                  Recommended Meals · 14-Day Rotating Schedule
                </div>
                <h3 className="text-lg font-extrabold mt-0.5">Weekly Meal Plan</h3>
              </div>

              <div
                className="inline-flex p-1 rounded-full border"
                style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)' }}
              >
                {([1, 2] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWeeklyTab(w)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
                    style={
                      weeklyTab === w
                        ? { backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }
                        : { color: 'var(--nc-text)' }
                    }
                  >
                    Week {w} (Days {w === 1 ? '1–7' : '8–14'})
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-auto flex-1">
              {weeklyLoading ? (
                <div className="h-64 rounded-2xl animate-pulse" style={{ backgroundColor: 'var(--nc-surface-subtle)' }} />
              ) : (
                <table className="w-full min-w-[780px] border-collapse text-xs">
                  <thead>
                    <tr style={{ backgroundColor: 'var(--nc-surface-subtle)' }}>
                      <th className="text-start px-3 py-2.5 border-b font-semibold" style={{ borderColor: 'var(--nc-border)' }}>
                        Day
                      </th>
                      {SLOT_ORDER.map((slotKey) => (
                        <th
                          key={slotKey}
                          className="text-start px-3 py-2.5 border-b font-semibold capitalize"
                          style={{ borderColor: 'var(--nc-border)' }}
                        >
                          {slotKey}
                        </th>
                      ))}
                      <th className="text-end px-3 py-2.5 border-b font-semibold" style={{ borderColor: 'var(--nc-border)' }}>
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {weeklyDays.map((day) => (
                      <tr
                        key={day.cycleDay}
                        style={{
                          backgroundColor: day.isToday ? 'var(--nc-mint)' : undefined,
                        }}
                      >
                        <td className="px-3 py-3 border-b align-top whitespace-nowrap" style={{ borderColor: 'var(--nc-border)' }}>
                          <div className="font-bold">
                            {day.weekday}
                            {day.isToday && (
                              <span
                                className="ms-1.5 text-[10px] font-bold"
                                style={{ color: 'var(--nc-primary)' }}
                              >
                                Today
                              </span>
                            )}
                          </div>
                          <div className="text-[10px]" style={{ color: 'var(--nc-muted)' }}>
                            Day {day.cycleDay}
                            {day.specialLabel ? ` · ${day.specialLabel}` : ''}
                          </div>
                        </td>
                        {SLOT_ORDER.map((slotKey) => {
                          const s = day.slots[slotKey];
                          return (
                            <td key={slotKey} className="px-3 py-3 border-b align-top" style={{ borderColor: 'var(--nc-border)' }}>
                              <div className="font-medium leading-snug">{s.recommendedCombo}</div>
                              <div className="text-[10px] font-mono-num mt-0.5 whitespace-nowrap" style={{ color: 'var(--nc-muted)' }}>
                                {s.totals.kcal} kcal · {Math.round(s.totals.protein_g)}g P
                              </div>
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 border-b align-top text-end font-mono-num whitespace-nowrap" style={{ borderColor: 'var(--nc-border)' }}>
                          <div className="font-bold">{day.totals.kcal} kcal</div>
                          <div className="text-[10px]" style={{ color: 'var(--nc-primary)' }}>
                            {Math.round(day.totals.protein_g)}g protein
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
