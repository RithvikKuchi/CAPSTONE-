import mealCatalogRaw from '../data/meal_catalog.json' with { type: 'json' };
import type { AccountType, NutritionTargets, UserProfile } from '../src/types';
import type { VerifiedLabSignal } from './recommender';

export type PlannerSlotKey = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export interface CatalogDish {
  name: string;
  course: string;
  diet: 'veg' | 'nonveg';
  containsEgg: boolean;
  highlighted: boolean;
  ambiguousDiet: boolean;
  vegSubstitute: boolean;
  qty: number | null;
  unit: string | null;
  modifier: string | null;
  allergens: string[];
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface CatalogDay {
  cycleDay: number;
  week: number;
  weekday: string;
  weekdayIndex: number;
  specialLabel: string | null;
  slots: Record<PlannerSlotKey, CatalogDish[]>;
}

export interface MealMacroSummary {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface MealSlotItemOption {
  name: string;
  course: string;
  diet: 'veg' | 'nonveg';
  containsEgg: boolean;
  qty: number | null;
  unit: string | null;
  modifier: string | null;
  recommended: boolean;
  reason: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface PersistedMealSlotLog {
  slot: PlannerSlotKey;
  status: 'taken' | 'skipped';
  comboLabel: string;
  dishes: string[];
  macros: MealMacroSummary;
  updatedAt: string;
}

export interface DailyMealSlotCard {
  slot: PlannerSlotKey;
  label: string;
  time: string;
  hour24: number;
  status: 'taken' | 'skipped' | 'pending' | 'upcoming';
  loggedAt: string | null;
  recommendedCombo: string;
  activeCombo: string;
  recommendedDishes: string[];
  selectedDishes: string[];
  macros: MealMacroSummary;
  recommendedMacros: MealMacroSummary;
  availableItems: MealSlotItemOption[];
  specialNote: string | null;
}

export interface TodayMealPlanResponse {
  applicable: boolean;
  note?: string;
  date: string;
  dayLabel: string;
  weekday: string;
  cycleDay: number;
  week: number;
  specialLabel: string | null;
  dietaryPreference: string;
  activityLevel: string;
  portionScale: number;
  allergiesFiltered: string[];
  targets: MealMacroSummary;
  consumed: MealMacroSummary;
  remaining: MealMacroSummary;
  takenCount: number;
  skippedCount: number;
  totalSlots: number;
  meals: DailyMealSlotCard[];
}

export interface WeeklyMealPlanDay {
  cycleDay: number;
  week: number;
  weekday: string;
  weekdayShort: string;
  weekdayIndex: number;
  isToday: boolean;
  specialLabel: string | null;
  slots: Record<PlannerSlotKey, {
    slot: PlannerSlotKey;
    label: string;
    time: string;
    recommendedCombo: string;
    items: MealSlotItemOption[];
    totals: MealMacroSummary;
    specialNote: string | null;
  }>;
  totals: MealMacroSummary;
}

export interface WeeklyMealPlanResponse {
  applicable: boolean;
  note?: string;
  todayCycleDay: number;
  dietaryPreference: string;
  targets: MealMacroSummary;
  days: WeeklyMealPlanDay[];
}

export const SLOT_META: Record<PlannerSlotKey, { label: string; time: string; hour24: number }> = {
  breakfast: { label: 'Breakfast', time: '7:30 AM', hour24: 7.5 },
  lunch: { label: 'Lunch', time: '1:00 PM', hour24: 13 },
  snack: { label: 'Snack', time: '4:30 PM', hour24: 16.5 },
  dinner: { label: 'Dinner', time: '7:30 PM', hour24: 19.5 },
};

export const SLOT_KEYS: PlannerSlotKey[] = ['breakfast', 'lunch', 'snack', 'dinner'];

const ACTIVITY_PORTION_SCALE: Record<string, number> = {
  sedentary: 0.85,
  light: 0.95,
  moderate: 1.0,
  active: 1.15,
  very_active: 1.28,
};

function norm(v: string): string {
  return v.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function round1(n: number): number {
  return Number(n.toFixed(1));
}

function isAllowedByDiet(dish: CatalogDish, dietPref: string): boolean {
  const pref = dietPref || 'vegetarian';
  if (pref === 'vegan') {
    if (dish.diet === 'nonveg' || dish.containsEgg) return false;
    if ((dish.allergens ?? []).includes('dairy')) return false;
    return true;
  }
  if (pref === 'vegetarian' || pref === 'jain') {
    if (dish.diet === 'nonveg' || dish.containsEgg) return false;
    if (pref === 'jain' && /\bonion\b|\bgarlic\b|\baloo\b|\bpotato\b|\bbeetroot\b|\bcarrot\b/i.test(dish.name)) {
      return false;
    }
    return true;
  }
  if (pref === 'eggetarian') {
    if (dish.diet === 'nonveg' && !dish.containsEgg) return false;
    return true;
  }
  return true;
}

function isAllowedByAllergens(dish: CatalogDish, blocked: Set<string>): boolean {
  if (blocked.size === 0) return true;
  return !(dish.allergens ?? []).some((a) => blocked.has(norm(a)));
}

function isHighSugarItem(dish: CatalogDish): boolean {
  return dish.course === 'dessert' || /chocos|jam|boost|cold beverage|sweet boondi|payasam|kheer|custard|burfi|ladoo|ice cream|prasada|nelavanka/i.test(dish.name);
}

function formatDishShort(dish: CatalogDish | MealSlotItemOption): string {
  if (dish.qty && dish.unit && /boiled egg/i.test(dish.name)) {
    return `${dish.qty} ${dish.name}${dish.qty > 1 && !dish.name.endsWith('s') ? 's' : ''}`;
  }
  return dish.name.replace(/\s*\([^)]*\)\s*/g, '').trim() || dish.name;
}

function buildComboLabel(dishes: MealSlotItemOption[]): string {
  if (dishes.length === 0) return 'Balanced daily serving';
  const ordered = dishes.slice().sort((a, b) => {
    const rank = (d: MealSlotItemOption) => {
      if (d.containsEgg || (d.diet === 'nonveg' && d.course === 'curry')) return 0;
      if (d.course === 'main' || /biryani/i.test(d.name)) return 1;
      if (/ragi malt|oat malt/i.test(d.name)) return 2;
      if (d.course === 'snack' || d.course === 'curry') return 2;
      if (d.course === 'dal' || d.course === 'side') return 3;
      if (d.course === 'bread' || d.course === 'rice') return 4;
      if (d.course === 'fruit') return 5;
      return 6;
    };
    return rank(a) - rank(b);
  });
  return ordered.slice(0, 4).map(formatDishShort).join(' + ');
}

function scaleDish(dish: CatalogDish, scale: number): MealMacroSummary {
  const effective = dish.course === 'pickle' || dish.course === 'fruit' ? 1 : scale;
  return {
    kcal: Math.round(dish.kcal * effective),
    protein_g: round1(dish.protein_g * effective),
    carbs_g: round1(dish.carbs_g * effective),
    fat_g: round1(dish.fat_g * effective),
    fiber_g: round1(dish.fiber_g * effective),
  };
}

export function sumMacros(items: MealMacroSummary[]): MealMacroSummary {
  return {
    kcal: Math.round(items.reduce((s, i) => s + i.kcal, 0)),
    protein_g: round1(items.reduce((s, i) => s + i.protein_g, 0)),
    carbs_g: round1(items.reduce((s, i) => s + i.carbs_g, 0)),
    fat_g: round1(items.reduce((s, i) => s + i.fat_g, 0)),
    fiber_g: round1(items.reduce((s, i) => s + i.fiber_g, 0)),
  };
}

/**
 * Deterministically maps any real calendar date to a valid day (1..14)
 * in the Tuesday-through-Monday 2-week rotating menu cycle.
 */
export function resolveCycleDayForDate(date: Date = new Date()): number {
  const utcDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  // Anchor on a Tuesday (1970-01-06 was Tuesday) so Day 1 = Tuesday .. Day 7 = Monday, Day 8 = Tuesday .. Day 14 = Monday
  const tuesdayEpoch = Date.UTC(1970, 0, 6);
  const diffDays = Math.floor((utcDay - tuesdayEpoch) / 86_400_000);
  const mod = ((diffDays % 14) + 14) % 14;
  return mod + 1;
}

export function formatDayHeading(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function getBlockedAllergens(profile: Partial<UserProfile>): Set<string> {
  const blocked = new Set([
    ...(profile.allergies ?? []).map(norm),
    ...(profile.intolerances ?? []).map(norm),
  ]);
  if (blocked.has('milk') || blocked.has('lactose')) blocked.add('dairy');
  if (blocked.has('wheat')) blocked.add('gluten');
  if (blocked.has('peanut') || blocked.has('groundnut')) blocked.add('peanuts');
  if (blocked.has('nut') || blocked.has('nuts') || blocked.has('almond')) blocked.add('tree_nuts');
  if (blocked.has('egg')) blocked.add('eggs');
  return blocked;
}

function pickRecommendedForSlot(
  dishes: CatalogDish[],
  slot: PlannerSlotKey,
  dietPref: string,
  scale: number,
  avoidHighSugar: boolean,
  lowIron: boolean,
  lowVitD: boolean
): MealSlotItemOption[] {
  const items: MealSlotItemOption[] = dishes.map((d) => ({
    name: d.name,
    course: d.course,
    diet: d.diet,
    containsEgg: d.containsEgg,
    qty: d.qty,
    unit: d.unit,
    modifier: d.modifier,
    recommended: false,
    reason: null,
    ...scaleDish(d, scale),
  }));

  const mark = (pred: (d: MealSlotItemOption) => boolean, limit: number, reason: string) => {
    let picked = 0;
    for (const d of items) {
      if (picked >= limit) break;
      if (d.recommended) continue;
      if (avoidHighSugar && isHighSugarItem({ name: d.name, course: d.course } as CatalogDish)) continue;
      if (pred(d)) {
        d.recommended = true;
        d.reason = reason;
        picked++;
      }
    }
    return picked;
  };

  if (slot === 'breakfast') {
    if (dietPref === 'non_vegetarian' || dietPref === 'eggetarian') {
      mark((d) => d.containsEgg, 1, 'High-protein breakfast anchor');
    } else {
      mark((d) => /sweet corn|sweet potato/i.test(d.name), 1, 'Whole-food morning side');
    }
    mark((d) => /ragi malt|oat malt/i.test(d.name), 1, lowIron ? 'Iron & millet drink' : 'Wholesome grain malt');
    mark((d) => d.course === 'main', 1, 'Balanced morning energy');
    mark((d) => d.course === 'fruit', 1, 'Fresh fruit & fiber');
    if (lowVitD) mark((d) => norm(d.name) === 'milk', 1, 'Calcium & vitamin D support');
  } else if (slot === 'lunch') {
    if (dietPref === 'non_vegetarian') {
      const nv = mark((d) => d.diet === 'nonveg' && !d.containsEgg, 1, 'High-protein lunch main');
      if (nv === 0) mark((d) => d.course === 'curry' || /biryani/i.test(d.name), 1, 'Balanced lunch curry');
    } else {
      mark((d) => /paneer biryani|mushroom biryani/i.test(d.name) || d.course === 'curry', 1, 'Primary lunch main');
    }
    mark((d) => d.course === 'dal', 1, 'Plant protein & fiber');
    mark((d) => d.course === 'side' && !/chips|fryums|papad|boti/i.test(d.name), 1, 'Cooked vegetable side');
    mark((d) => d.course === 'bread', 1, 'Whole-wheat flatbread');
    if (!items.some((d) => d.recommended && /biryani/i.test(d.name))) {
      mark((d) => d.course === 'rice' && /steamed/i.test(d.name), 1, 'Measured rice serving');
    }
    mark((d) => d.course === 'salad', 1, 'Fresh raw fiber');
    mark((d) => d.course === 'curd', 1, 'Cooling probiotic curd');
  } else if (slot === 'snack') {
    const picked = mark(
      (d) =>
        d.course === 'snack' &&
        (!avoidHighSugar || !/vada pav|veg puff|pani puri/i.test(d.name)),
      1,
      'Afternoon protein & energy snack'
    );
    if (picked === 0) {
      mark((d) => d.course === 'snack', 1, 'Measured afternoon snack');
    }
    mark((d) => d.course === 'beverage' && !/cold beverage/i.test(d.name), 1, 'Warm afternoon beverage');
  } else if (slot === 'dinner') {
    if (dietPref === 'non_vegetarian') {
      const nv = mark((d) => d.diet === 'nonveg' && !d.containsEgg, 1, 'Lean protein dinner main');
      const egg = nv === 0 ? mark((d) => d.containsEgg, 1, 'Protein-rich egg dinner') : 0;
      if (nv === 0 && egg === 0) mark((d) => d.course === 'curry' || d.course === 'main', 1, 'Balanced dinner main');
    } else if (dietPref === 'eggetarian') {
      const egg = mark((d) => d.containsEgg, 1, 'Protein-rich egg dinner');
      if (egg === 0) mark((d) => d.course === 'curry' || d.course === 'main', 1, 'Balanced dinner main');
    } else {
      mark((d) => d.course === 'curry' || d.course === 'main', 1, 'Primary vegetarian dinner');
    }
    mark((d) => d.course === 'dal', 1, 'Lentil protein & fiber');
    mark((d) => d.course === 'bread', 1, 'Whole-wheat chapathi');
    if (!items.some((d) => d.recommended && d.course === 'rice')) {
      mark((d) => d.course === 'rice' && /steamed/i.test(d.name), 1, 'Light steamed rice');
    }
    mark((d) => d.course === 'curd', 1, 'Probiotic dinner side');
    mark((d) => d.course === 'salad', 1, 'Fresh salad');
  }

  if (!items.some((d) => d.recommended) && items.length > 0) {
    items[0].recommended = true;
    items[0].reason = 'Best available safe option';
  }
  return items;
}

function getCatalogDays(): CatalogDay[] {
  return (mealCatalogRaw as { days: CatalogDay[] }).days;
}

function getFallbackDinner(): CatalogDish[] {
  return (mealCatalogRaw as { fallbackDinner: CatalogDish[] }).fallbackDinner ?? [];
}

function deriveDefaultStatus(slot: PlannerSlotKey, now: Date): 'pending' | 'upcoming' {
  const currentHour = now.getHours() + now.getMinutes() / 60;
  return currentHour >= SLOT_META[slot].hour24 ? 'pending' : 'upcoming';
}

export function buildTodayMealPlan(
  profile: Partial<UserProfile>,
  targets: NutritionTargets,
  accountType: AccountType = 'GENERAL',
  verifiedLabs: VerifiedLabSignal[] = [],
  logs: PersistedMealSlotLog[] = [],
  now: Date = new Date()
): TodayMealPlanResponse {
  const isoDate = now.toISOString().slice(0, 10);
  const cycleDay = resolveCycleDayForDate(now);
  const dayLabel = formatDayHeading(now);
  const dietPref = profile.dietaryPreference ?? 'vegetarian';
  const activityLevel = profile.activityLevel ?? 'moderate';
  const scale = ACTIVITY_PORTION_SCALE[activityLevel] ?? 1.0;

  const macroTargets: MealMacroSummary = {
    kcal: Math.round(targets.calorieTarget),
    protein_g: round1(targets.proteinG),
    carbs_g: round1(targets.carbsG),
    fat_g: round1(targets.fatG),
    fiber_g: round1(targets.fibreG),
  };

  if (accountType === 'INFANT') {
    return {
      applicable: false,
      note: 'Adult daily meal plans do not apply to Infant Care accounts. Use the age-based feeding guide inside Infant Care.',
      date: isoDate,
      dayLabel,
      weekday: now.toLocaleDateString('en-US', { weekday: 'long' }),
      cycleDay,
      week: cycleDay <= 7 ? 1 : 2,
      specialLabel: null,
      dietaryPreference: dietPref,
      activityLevel,
      portionScale: 1,
      allergiesFiltered: [],
      targets: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
      consumed: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
      remaining: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
      takenCount: 0,
      skippedCount: 0,
      totalSlots: 4,
      meals: [],
    };
  }

  const allDays = getCatalogDays();
  const day = allDays.find((d) => d.cycleDay === cycleDay) ?? allDays[0];
  const blocked = getBlockedAllergens(profile);
  const avoidHighSugar =
    verifiedLabs.some((l) => /glucose|hba1c|sugar/i.test(l.name) && l.status === 'Above') ||
    profile.diabetesStatus === 'type1' ||
    profile.diabetesStatus === 'type2' ||
    profile.diabetesStatus === 'prediabetes' ||
    profile.diabetesStatus === 'gestational' ||
    profile.fitnessGoal === 'diabetes_aware';
  const lowIron = verifiedLabs.some((l) => /haemoglobin|hemoglobin|iron|ferritin/i.test(l.name) && l.status === 'Below');
  const lowVitD = verifiedLabs.some((l) => /vitamin d|25-oh/i.test(l.name) && l.status === 'Below');

  const logBySlot = new Map(logs.map((l) => [l.slot, l]));
  const fallbackDinner = getFallbackDinner();

  const meals: DailyMealSlotCard[] = SLOT_KEYS.map((slot) => {
    const meta = SLOT_META[slot];
    let rawDishes = day.slots[slot] ?? [];
    let specialNote: string | null = null;
    if (slot === 'dinner' && rawDishes.length === 0) {
      rawDishes = fallbackDinner;
      specialNote = day.specialLabel
        ? `${day.specialLabel} evening — showing balanced recommended dinner.`
        : 'Showing balanced recommended dinner.';
    }
    const safeDishes = rawDishes.filter((d) => isAllowedByDiet(d, dietPref) && isAllowedByAllergens(d, blocked));
    const options = pickRecommendedForSlot(safeDishes, slot, dietPref, scale, avoidHighSugar, lowIron, lowVitD);
    const recItems = options.filter((o) => o.recommended);
    const recMacros = sumMacros(recItems);
    const recommendedCombo = buildComboLabel(recItems);
    const persisted = logBySlot.get(slot);

    if (persisted) {
      return {
        slot,
        label: meta.label,
        time: meta.time,
        hour24: meta.hour24,
        status: persisted.status,
        loggedAt: persisted.updatedAt,
        recommendedCombo,
        activeCombo: persisted.comboLabel || recommendedCombo,
        recommendedDishes: recItems.map((i) => i.name),
        selectedDishes: persisted.dishes.length > 0 ? persisted.dishes : recItems.map((i) => i.name),
        macros: persisted.status === 'taken' ? persisted.macros : recMacros,
        recommendedMacros: recMacros,
        availableItems: options,
        specialNote,
      };
    }

    return {
      slot,
      label: meta.label,
      time: meta.time,
      hour24: meta.hour24,
      status: deriveDefaultStatus(slot, now),
      loggedAt: null,
      recommendedCombo,
      activeCombo: recommendedCombo,
      recommendedDishes: recItems.map((i) => i.name),
      selectedDishes: recItems.map((i) => i.name),
      macros: recMacros,
      recommendedMacros: recMacros,
      availableItems: options,
      specialNote,
    };
  });

  const takenMeals = meals.filter((m) => m.status === 'taken');
  const skippedCount = meals.filter((m) => m.status === 'skipped').length;
  const consumed = sumMacros(takenMeals.map((m) => m.macros));
  const remaining: MealMacroSummary = {
    kcal: Math.max(0, Math.round(macroTargets.kcal - consumed.kcal)),
    protein_g: Math.max(0, round1(macroTargets.protein_g - consumed.protein_g)),
    carbs_g: Math.max(0, round1(macroTargets.carbs_g - consumed.carbs_g)),
    fat_g: Math.max(0, round1(macroTargets.fat_g - consumed.fat_g)),
    fiber_g: Math.max(0, round1(macroTargets.fiber_g - consumed.fiber_g)),
  };

  return {
    applicable: true,
    date: isoDate,
    dayLabel,
    weekday: day.weekday,
    cycleDay: day.cycleDay,
    week: day.week,
    specialLabel: day.specialLabel,
    dietaryPreference: dietPref,
    activityLevel,
    portionScale: scale,
    allergiesFiltered: [...blocked],
    targets: macroTargets,
    consumed,
    remaining,
    takenCount: takenMeals.length,
    skippedCount,
    totalSlots: 4,
    meals,
  };
}

export function buildWeeklyMealPlan(
  profile: Partial<UserProfile>,
  targets: NutritionTargets,
  accountType: AccountType = 'GENERAL',
  verifiedLabs: VerifiedLabSignal[] = [],
  now: Date = new Date()
): WeeklyMealPlanResponse {
  const todayCycleDay = resolveCycleDayForDate(now);
  const dietPref = profile.dietaryPreference ?? 'vegetarian';
  const activityLevel = profile.activityLevel ?? 'moderate';
  const scale = ACTIVITY_PORTION_SCALE[activityLevel] ?? 1.0;

  const macroTargets: MealMacroSummary = {
    kcal: Math.round(targets.calorieTarget),
    protein_g: round1(targets.proteinG),
    carbs_g: round1(targets.carbsG),
    fat_g: round1(targets.fatG),
    fiber_g: round1(targets.fibreG),
  };

  if (accountType === 'INFANT') {
    return {
      applicable: false,
      note: 'Weekly adult meal plans do not apply to Infant Care accounts.',
      todayCycleDay,
      dietaryPreference: dietPref,
      targets: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
      days: [],
    };
  }

  const blocked = getBlockedAllergens(profile);
  const avoidHighSugar =
    verifiedLabs.some((l) => /glucose|hba1c|sugar/i.test(l.name) && l.status === 'Above') ||
    profile.diabetesStatus === 'type1' ||
    profile.diabetesStatus === 'type2' ||
    profile.diabetesStatus === 'prediabetes' ||
    profile.diabetesStatus === 'gestational' ||
    profile.fitnessGoal === 'diabetes_aware';
  const lowIron = verifiedLabs.some((l) => /haemoglobin|hemoglobin|iron|ferritin/i.test(l.name) && l.status === 'Below');
  const lowVitD = verifiedLabs.some((l) => /vitamin d|25-oh/i.test(l.name) && l.status === 'Below');
  const fallbackDinner = getFallbackDinner();

  const days: WeeklyMealPlanDay[] = getCatalogDays().map((day) => {
    const slots = {} as WeeklyMealPlanDay['slots'];
    const slotTotalsList: MealMacroSummary[] = [];
    for (const slot of SLOT_KEYS) {
      let rawDishes = day.slots[slot] ?? [];
      let specialNote: string | null = null;
      if (slot === 'dinner' && rawDishes.length === 0) {
        rawDishes = fallbackDinner;
        specialNote = day.specialLabel ? `${day.specialLabel} — balanced fallback dinner` : 'Balanced fallback dinner';
      }
      const safe = rawDishes.filter((d) => isAllowedByDiet(d, dietPref) && isAllowedByAllergens(d, blocked));
      const items = pickRecommendedForSlot(safe, slot, dietPref, scale, avoidHighSugar, lowIron, lowVitD);
      const recs = items.filter((i) => i.recommended);
      const totals = sumMacros(recs);
      slotTotalsList.push(totals);
      slots[slot] = {
        slot,
        label: SLOT_META[slot].label,
        time: SLOT_META[slot].time,
        recommendedCombo: buildComboLabel(recs),
        items,
        totals,
        specialNote,
      };
    }
    return {
      cycleDay: day.cycleDay,
      week: day.week,
      weekday: day.weekday,
      weekdayShort: day.weekday.slice(0, 3),
      weekdayIndex: day.weekdayIndex,
      isToday: day.cycleDay === todayCycleDay,
      specialLabel: day.specialLabel,
      slots,
      totals: sumMacros(slotTotalsList),
    };
  });

  return {
    applicable: true,
    todayCycleDay,
    dietaryPreference: dietPref,
    targets: macroTargets,
    days,
  };
}
