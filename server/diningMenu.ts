import diningMenuRaw from '../data/nbh_dining_menu.json' with { type: 'json' };
import type { AccountType, NutritionTargets, UserProfile } from '../src/types';
import type { VerifiedLabSignal } from './recommender';

export type MenuSlotKey = 'breakfast' | 'lunch' | 'hitea' | 'dinner';

interface RawDish {
  name: string;
  raw?: string;
  course: string;
  diet: 'veg' | 'nonveg';
  containsEgg?: boolean;
  fontRed?: boolean;
  highlighted?: boolean;
  ambiguousDiet?: boolean;
  vegSubstituteForEggSlot?: boolean;
  qty?: number;
  unit?: string;
  modifier?: string;
  allergens?: string[];
}

interface RawDay {
  cycleDay: number;
  sourceDate: string;
  weekday: string;
  weekdayIndex: number;
  week: number;
  specialEvent: string | null;
  slots: Record<MenuSlotKey, RawDish[]>;
}

export interface EstimatedNutrition {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  gi: number;
}

export interface DiningDishView {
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
  recommended: boolean;
  nutrition: EstimatedNutrition;
  allergens: string[];
  reason?: string;
}

export interface DiningSlotPlan {
  slot: MenuSlotKey;
  label: string;
  specialEventNote: string | null;
  dishes: DiningDishView[];
  totals: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number;
  };
}

export interface DiningDayPlan {
  cycleDay: number;
  sourceDate: string;
  weekday: string;
  weekdayShort: string;
  weekdayIndex: number;
  week: number;
  isToday: boolean;
  specialEvent: string | null;
  slots: Record<MenuSlotKey, DiningSlotPlan>;
  totals: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number;
  };
}

export interface DiningTimetableResponse {
  applicable: boolean;
  note?: string;
  source: string;
  sourcePdf: string;
  dietaryPreference: string;
  activityLevel: string;
  portionScale: number;
  week: '1' | '2' | 'all';
  targetCalories: number;
  targetProteinG: number;
  allergiesFiltered: string[];
  labGuidance: string[];
  days: DiningDayPlan[];
  reviewReport: typeof diningMenuRaw.reviewReport;
  needsClinicianReview: boolean;
}

const SLOT_LABELS: Record<MenuSlotKey, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  hitea: 'Hi-Tea',
  dinner: 'Dinner',
};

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

function estimateDishNutrition(dish: RawDish, scale: number): EstimatedNutrition {
  const n = dish.name.toLowerCase();
  let base: EstimatedNutrition = { kcal: 140, proteinG: 4, carbsG: 20, fatG: 4.5, fibreG: 2.5, gi: 52 };

  if (n.includes('boiled egg')) {
    base = { kcal: 155, proteinG: 12.6, carbsG: 1.1, fatG: 10.6, fibreG: 0, gi: 0 };
  } else if (n.includes('chicken dum biryani') || n.includes('chicken fry piece biryani')) {
    base = { kcal: 420, proteinG: 24, carbsG: 48, fatG: 14, fibreG: 2, gi: 58 };
  } else if (n.includes('chicken fried rice')) {
    base = { kcal: 380, proteinG: 19, carbsG: 46, fatG: 13, fibreG: 2.5, gi: 62 };
  } else if (n.includes('chicken')) {
    base = { kcal: 270, proteinG: 25, carbsG: 6, fatG: 16, fibreG: 1, gi: 20 };
  } else if (n.includes('egg bhurji') || n.includes('egg roast')) {
    base = { kcal: 220, proteinG: 14, carbsG: 5, fatG: 16, fibreG: 1, gi: 15 };
  } else if (n.includes('paneer biryani') || n.includes('mushroom biryani')) {
    base = { kcal: 360, proteinG: 13, carbsG: 46, fatG: 13, fibreG: 3.2, gi: 55 };
  } else if (n.includes('paneer')) {
    base = { kcal: 260, proteinG: 14, carbsG: 9, fatG: 18, fibreG: 1.5, gi: 28 };
  } else if (n.includes('soya bean')) {
    base = { kcal: 220, proteinG: 21, carbsG: 14, fatG: 8, fibreG: 6, gi: 32 };
  } else if (n.includes('rajma') || n.includes('channa') || n.includes('lobiya')) {
    base = { kcal: 210, proteinG: 11, carbsG: 28, fatG: 6, fibreG: 7, gi: 34 };
  } else if (n.includes('sundal') || n.includes('tallimpu')) {
    base = { kcal: 165, proteinG: 8.5, carbsG: 23, fatG: 4, fibreG: 6.5, gi: 30 };
  } else if (n.includes('pappu') || n.includes('dal') || n.includes('sambar')) {
    base = { kcal: 150, proteinG: 7.5, carbsG: 20, fatG: 4.2, fibreG: 5, gi: 36 };
  } else if (n.includes('rasam') || n.includes('charu') || n.includes('pulusu')) {
    base = { kcal: 55, proteinG: 1.6, carbsG: 8, fatG: 1.8, fibreG: 1.8, gi: 35 };
  } else if (n.includes('ragi idly') || n.includes('millet') || n.includes('broken wheat') || n.includes('pesarattu')) {
    base = { kcal: 210, proteinG: 7.2, carbsG: 35, fatG: 4.2, fibreG: 5.5, gi: 42 };
  } else if (n.includes('idly') || n.includes('dosa') || n.includes('uttappam')) {
    base = { kcal: 195, proteinG: 5.2, carbsG: 34, fatG: 4, fibreG: 2.8, gi: 55 };
  } else if (n.includes('pongal') || n.includes('kichadi') || n.includes('khichdi') || n.includes('khichadi') || n.includes('bisibella') || n.includes('upma') || n.includes('bath') || n.includes('poha') || n.includes('uggani')) {
    base = { kcal: 245, proteinG: 6.2, carbsG: 38, fatG: 7.5, fibreG: 3.4, gi: 54 };
  } else if (n.includes('medu wada') || n.includes('bonda') || n.includes('pakoda') || n.includes('dal vada') || n.includes('vada pav') || n.includes('veg puff') || n.includes('pani puri') || n.includes('aloo 65') || n.includes('pakodi')) {
    base = { kcal: 260, proteinG: 6, carbsG: 31, fatG: 12, fibreG: 2.8, gi: 64 };
  } else if (n.includes('sweet corn') || n.includes('sweet potato')) {
    base = { kcal: 125, proteinG: 3.5, carbsG: 26, fatG: 1.2, fibreG: 3.8, gi: 48 };
  } else if (n.includes('paratha')) {
    base = { kcal: 230, proteinG: 5.5, carbsG: 32, fatG: 9, fibreG: 3.6, gi: 56 };
  } else if (n.includes('chapati')) {
    base = { kcal: 110, proteinG: 3.6, carbsG: 20, fatG: 1.8, fibreG: 3.2, gi: 46 };
  } else if (n.includes('steamed rice') || n.includes('curd rice')) {
    base = { kcal: 185, proteinG: 3.8, carbsG: 39, fatG: 1, fibreG: 0.8, gi: 72 };
  } else if (n.includes('pulao') || n.includes('rice') || n.includes('pulihora') || n.includes('bagara')) {
    base = { kcal: 235, proteinG: 4.8, carbsG: 40, fatG: 6.2, fibreG: 2.2, gi: 62 };
  } else if (n.includes('salad') || n.includes('onion')) {
    base = { kcal: 32, proteinG: 1.2, carbsG: 6, fatG: 0.2, fibreG: 2.2, gi: 22 };
  } else if (n.includes('curd') || n.includes('raita')) {
    base = { kcal: 92, proteinG: 5.1, carbsG: 6.5, fatG: 4.8, fibreG: 0.3, gi: 34 };
  } else if (n.includes('ragi malt') || n.includes('oat malt')) {
    base = { kcal: 120, proteinG: 4, carbsG: 20, fatG: 2.5, fibreG: 2.4, gi: 44 };
  } else if (n.includes('banana')) {
    base = { kcal: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4, fibreG: 3.1, gi: 51 };
  } else if (n.includes('pickle') || n.includes('pachadi')) {
    base = { kcal: 38, proteinG: 0.8, carbsG: 4, fatG: 2.2, fibreG: 1.1, gi: 30 };
  } else if (n.includes('chutney')) {
    base = { kcal: 95, proteinG: 3.4, carbsG: 6, fatG: 6.5, fibreG: 1.8, gi: 28 };
  } else if (n.includes('maggi') || n.includes('noodles')) {
    base = { kcal: 295, proteinG: 6.8, carbsG: 42, fatG: 11, fibreG: 2, gi: 68 };
  } else if (n.includes('masala popcorn') || n.includes('bhel') || n.includes('muri')) {
    base = { kcal: 155, proteinG: 4, carbsG: 26, fatG: 3.8, fibreG: 3.4, gi: 58 };
  } else if (n.includes('boiled peanut')) {
    base = { kcal: 190, proteinG: 8.5, carbsG: 9, fatG: 14, fibreG: 3.8, gi: 18 };
  } else if (n.includes('milk, tea') || n.includes('milk') || n.includes('boost')) {
    base = { kcal: 110, proteinG: 4.2, carbsG: 12, fatG: 4.8, fibreG: 0, gi: 38 };
  } else if (n.includes('payasam') || n.includes('kheer') || n.includes('custard') || n.includes('burfi') || n.includes('ladoo') || n.includes('boondi') || n.includes('ice cream') || n.includes('prasada') || n.includes('nelavanka')) {
    base = { kcal: 215, proteinG: 4.2, carbsG: 32, fatG: 7.8, fibreG: 0.8, gi: 74 };
  } else if (n.includes('poriyal') || n.includes('talimpu') || n.includes('vepudu') || n.includes('fry') || n.includes('bhindi') || n.includes('gourd') || n.includes('brinjal') || n.includes('drumstick') || n.includes('kura')) {
    base = { kcal: 115, proteinG: 2.8, carbsG: 12, fatG: 6.2, fibreG: 3.8, gi: 38 };
  } else if (n.includes('chips') || n.includes('fryums') || n.includes('papad') || n.includes('boti')) {
    base = { kcal: 140, proteinG: 1.8, carbsG: 16, fatG: 7.8, fibreG: 1.2, gi: 66 };
  } else if (n.includes('rusk') || n.includes('bread') || n.includes('flakes') || n.includes('chocos')) {
    base = { kcal: 165, proteinG: 3.6, carbsG: 28, fatG: 4, fibreG: 1.8, gi: 65 };
  }

  // Keep fixed discrete items like Boiled Egg/Banana unscaled if small or gently scaled for activity
  const effectiveScale = dish.course === 'pickle' || dish.course === 'fruit' ? 1 : scale;
  return {
    kcal: Math.round(base.kcal * effectiveScale),
    proteinG: Number((base.proteinG * effectiveScale).toFixed(1)),
    carbsG: Number((base.carbsG * effectiveScale).toFixed(1)),
    fatG: Number((base.fatG * effectiveScale).toFixed(1)),
    fibreG: Number((base.fibreG * effectiveScale).toFixed(1)),
    gi: base.gi,
  };
}

function isAllowedByDiet(dish: RawDish, dietPref: string): boolean {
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
  return true; // non_vegetarian allows all
}

function isAllowedByAllergens(dish: RawDish, blockedAllergens: Set<string>): boolean {
  if (blockedAllergens.size === 0) return true;
  return !(dish.allergens ?? []).some((a) => blockedAllergens.has(norm(a)));
}

function isSugaryDessertOrSnack(dish: RawDish): boolean {
  return dish.course === 'dessert' || /chocos|jam|boost|cold beverage|sweet boondi|payasam|kheer|custard|burfi|ladoo|ice cream|prasada|nelavanka/i.test(dish.name);
}

function selectRecommendedDishes(
  available: RawDish[],
  slot: MenuSlotKey,
  dietPref: string,
  scale: number,
  avoidHighSugar: boolean,
  lowIron: boolean,
  lowVitD: boolean
): DiningDishView[] {
  const mapped: DiningDishView[] = available.map((dish) => {
    const nut = estimateDishNutrition(dish, scale);
    return {
      name: dish.name,
      course: dish.course,
      diet: dish.diet,
      containsEgg: Boolean(dish.containsEgg),
      highlighted: Boolean(dish.highlighted),
      ambiguousDiet: Boolean(dish.ambiguousDiet),
      vegSubstitute: Boolean(dish.vegSubstituteForEggSlot),
      qty: dish.qty ?? null,
      unit: dish.unit ?? null,
      modifier: dish.modifier ?? null,
      recommended: false,
      nutrition: nut,
      allergens: dish.allergens ?? [],
    };
  });

  const mark = (pred: (d: DiningDishView) => boolean, limit: number, reason: string) => {
    let picked = 0;
    for (const d of mapped) {
      if (picked >= limit) break;
      if (d.recommended) continue;
      if (avoidHighSugar && isSugaryDessertOrSnack({ name: d.name, course: d.course, diet: d.diet })) continue;
      if (pred(d)) {
        d.recommended = true;
        d.reason = reason;
        picked++;
      }
    }
    return picked;
  };

  if (slot === 'breakfast') {
    mark((d) => d.course === 'main', 1, 'Primary breakfast energy');
    if (dietPref === 'non_vegetarian' || dietPref === 'eggetarian') {
      mark((d) => d.containsEgg, 1, 'High-protein egg option');
    } else {
      mark((d) => d.vegSubstitute, 1, 'Vegetarian substitute');
    }
    mark((d) => /ragi malt|oat malt/i.test(d.name), 1, lowIron ? 'Iron & millet drink' : 'Wholesome morning malt');
    mark((d) => d.course === 'fruit', 1, 'Daily fruit & fibre');
    mark((d) => d.course === 'condiment' && !avoidHighSugar, 1, 'Pairing accompaniment');
    if (lowVitD) mark((d) => norm(d.name) === 'milk', 1, 'Calcium & Vitamin D drink');
  } else if (slot === 'lunch') {
    if (dietPref === 'non_vegetarian') {
      const nv = mark((d) => d.diet === 'nonveg' && !d.containsEgg, 1, 'Featured non-veg protein dish');
      if (nv === 0) mark((d) => d.course === 'curry' || /biryani/i.test(d.name), 1, 'Balanced main curry');
    } else {
      mark((d) => /paneer biryani|mushroom biryani/i.test(d.name) || d.course === 'curry', 1, 'Primary veg curry / biryani');
    }
    mark((d) => d.course === 'side' && !/chips|fryums|papad|boti/i.test(d.name), 1, 'Cooked vegetable fibre');
    mark((d) => d.course === 'dal', 1, 'Plant protein & iron');
    mark((d) => d.course === 'bread', 1, 'Whole-wheat flatbread');
    if (!mapped.some((d) => d.recommended && /biryani/i.test(d.name))) {
      mark((d) => d.course === 'rice' && !/steamed/i.test(d.name), 1, 'Flavoured rice serving');
    }
    mark((d) => d.course === 'salad', 1, 'Fresh raw fibre & Vitamin C');
    mark((d) => d.course === 'curd', 1, lowVitD ? 'Probiotic & calcium' : 'Cooling curd');
  } else if (slot === 'hitea') {
    const pick = mark(
      (d) =>
        d.course === 'snack' &&
        (!avoidHighSugar || !/vada pav|veg puff|pani puri/i.test(d.name)),
      1,
      'Evening snack option'
    );
    if (pick === 0) {
      mark((d) => d.course === 'snack', 1, 'Light portion snack');
    }
    mark((d) => d.course === 'beverage' && !/cold beverage/i.test(d.name), 1, 'Warm evening beverage');
  } else if (slot === 'dinner') {
    if (dietPref === 'non_vegetarian') {
      const nv = mark((d) => d.diet === 'nonveg' && !d.containsEgg, 1, 'Featured non-veg dinner');
      const egg = nv === 0 ? mark((d) => d.containsEgg, 1, 'Featured egg dinner') : 0;
      if (nv === 0 && egg === 0) mark((d) => d.course === 'curry' || d.course === 'main', 1, 'Primary dinner dish');
    } else if (dietPref === 'eggetarian') {
      const egg = mark((d) => d.containsEgg, 1, 'Featured egg dinner');
      if (egg === 0) mark((d) => d.course === 'curry' || d.course === 'main', 1, 'Primary dinner dish');
    } else {
      mark((d) => d.course === 'curry' || d.course === 'main', 1, 'Primary vegetarian dinner');
    }
    mark((d) => d.course === 'dal', 1, 'Dinner lentil protein');
    mark((d) => d.course === 'bread', 1, 'Whole-wheat chapati');
    if (!mapped.some((d) => d.recommended && d.course === 'rice')) {
      mark((d) => d.course === 'rice' && /steamed/i.test(d.name), 1, 'Measured rice serving');
    }
    mark((d) => d.course === 'curd', 1, 'Probiotic dinner pairing');
    mark((d) => d.course === 'salad', 1, 'Fresh salad');
  }

  // Fallback if everything was filtered out (e.g., strict allergens)
  if (!mapped.some((d) => d.recommended) && mapped.length > 0) {
    mapped[0].recommended = true;
    mapped[0].reason = 'Best available safe option';
  }

  return mapped;
}

export function buildDiningTimetable(
  profile: Partial<UserProfile>,
  targets: NutritionTargets,
  accountType: AccountType = 'GENERAL',
  verifiedLabs: VerifiedLabSignal[] = [],
  week: '1' | '2' | 'all' = '1',
  todayWeekdayIndex: number = new Date().getDay()
): DiningTimetableResponse {
  const dietPref = profile.dietaryPreference ?? 'vegetarian';
  const activityLevel = profile.activityLevel ?? 'moderate';
  const scale = ACTIVITY_PORTION_SCALE[activityLevel] ?? 1.0;

  if (accountType === 'INFANT') {
    return {
      applicable: false,
      note: 'Adult daily meal plans do not apply to Infant Care accounts. Use the age-based feeding guide and milk/solid logs inside Infant Care.',
      source: 'Daily Menu',
      sourcePdf: '',
      dietaryPreference: dietPref,
      activityLevel,
      portionScale: 1,
      week,
      targetCalories: 0,
      targetProteinG: 0,
      allergiesFiltered: [],
      labGuidance: [],
      days: [],
      reviewReport: diningMenuRaw.reviewReport,
      needsClinicianReview: true,
    };
  }

  const blockedAllergens = new Set([
    ...(profile.allergies ?? []).map(norm),
    ...(profile.intolerances ?? []).map(norm),
  ]);
  if (blockedAllergens.has('milk') || blockedAllergens.has('lactose')) blockedAllergens.add('dairy');
  if (blockedAllergens.has('wheat')) blockedAllergens.add('gluten');
  if (blockedAllergens.has('peanut') || blockedAllergens.has('groundnut')) blockedAllergens.add('peanuts');
  if (blockedAllergens.has('nut') || blockedAllergens.has('nuts') || blockedAllergens.has('almond')) blockedAllergens.add('tree_nuts');
  if (blockedAllergens.has('egg')) blockedAllergens.add('eggs');

  const highGlucose =
    verifiedLabs.some((l) => /glucose|hba1c|sugar/i.test(l.name) && l.status === 'Above') ||
    profile.diabetesStatus === 'type1' ||
    profile.diabetesStatus === 'type2' ||
    profile.diabetesStatus === 'prediabetes' ||
    profile.diabetesStatus === 'gestational' ||
    profile.fitnessGoal === 'diabetes_aware';
  const lowIron = verifiedLabs.some((l) => /haemoglobin|hemoglobin|iron|ferritin/i.test(l.name) && l.status === 'Below');
  const lowVitD = verifiedLabs.some((l) => /vitamin d|25-oh/i.test(l.name) && l.status === 'Below');

  const labGuidance: string[] = [];
  if (highGlucose) labGuidance.push('Lower-GI & sugar-conscious: sugary desserts and sweet cereals are skipped in your recommended picks.');
  if (lowIron) labGuidance.push('Iron support: ragi malt, dals, and green leafy sides are prioritized.');
  if (lowVitD) labGuidance.push('Vitamin D & calcium support: curd, milk, and safe egg options (if permitted) are highlighted.');
  if (dietPref === 'vegetarian' || dietPref === 'vegan' || dietPref === 'jain') {
    labGuidance.push(`Strict ${dietPref} filter active: zero non-veg or egg dishes across all 14 days.`);
  } else if (dietPref === 'non_vegetarian') {
    labGuidance.push('Includes featured egg & chicken dishes paired with balanced vegetarian sides.');
  }

  const rawDays = (diningMenuRaw.days as RawDay[]).slice();
  const filteredRawDays =
    week === '1'
      ? rawDays.filter((d) => d.week === 1)
      : week === '2'
        ? rawDays.filter((d) => d.week === 2)
        : rawDays;

  // Strictly order Sunday (0) → Saturday (6) inside each week!
  filteredRawDays.sort((a, b) => {
    if (a.week !== b.week) return a.week - b.week;
    return a.weekdayIndex - b.weekdayIndex;
  });

  const fallbackDiwali = diningMenuRaw.fallbackDiwaliDinner as RawDish[];

  const days: DiningDayPlan[] = filteredRawDays.map((day) => {
    const slots = {} as Record<MenuSlotKey, DiningSlotPlan>;
    const dayTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 };

    for (const slotKey of ['breakfast', 'lunch', 'hitea', 'dinner'] as MenuSlotKey[]) {
      let rawList = day.slots[slotKey] ?? [];
      let specialEventNote: string | null = null;
      if (slotKey === 'dinner' && rawList.length === 0 && day.specialEvent) {
        rawList = fallbackDiwali;
        specialEventNote = `${day.specialEvent} (no dish list in PDF) — showing balanced fallback dinner.`;
      }

      const safeDishes = rawList.filter(
        (d) => isAllowedByDiet(d, dietPref) && isAllowedByAllergens(d, blockedAllergens)
      );
      const dishViews = selectRecommendedDishes(
        safeDishes,
        slotKey,
        dietPref,
        scale,
        highGlucose,
        lowIron,
        lowVitD
      );

      const recDishes = dishViews.filter((d) => d.recommended);
      const slotTotals = {
        kcal: Math.round(recDishes.reduce((s, d) => s + d.nutrition.kcal, 0)),
        proteinG: Number(recDishes.reduce((s, d) => s + d.nutrition.proteinG, 0).toFixed(1)),
        carbsG: Number(recDishes.reduce((s, d) => s + d.nutrition.carbsG, 0).toFixed(1)),
        fatG: Number(recDishes.reduce((s, d) => s + d.nutrition.fatG, 0).toFixed(1)),
        fibreG: Number(recDishes.reduce((s, d) => s + d.nutrition.fibreG, 0).toFixed(1)),
      };

      dayTotals.kcal += slotTotals.kcal;
      dayTotals.proteinG = Number((dayTotals.proteinG + slotTotals.proteinG).toFixed(1));
      dayTotals.carbsG = Number((dayTotals.carbsG + slotTotals.carbsG).toFixed(1));
      dayTotals.fatG = Number((dayTotals.fatG + slotTotals.fatG).toFixed(1));
      dayTotals.fibreG = Number((dayTotals.fibreG + slotTotals.fibreG).toFixed(1));

      slots[slotKey] = {
        slot: slotKey,
        label: SLOT_LABELS[slotKey],
        specialEventNote,
        dishes: dishViews,
        totals: slotTotals,
      };
    }

    return {
      cycleDay: day.cycleDay,
      sourceDate: day.sourceDate,
      weekday: day.weekday,
      weekdayShort: day.weekday.slice(0, 3),
      weekdayIndex: day.weekdayIndex,
      week: day.week,
      isToday: day.weekdayIndex === todayWeekdayIndex,
      specialEvent: day.specialEvent,
      slots,
      totals: dayTotals,
    };
  });

  return {
    applicable: true,
    source: 'Daily Menu',
    sourcePdf: '',
    dietaryPreference: dietPref,
    activityLevel,
    portionScale: scale,
    week,
    targetCalories: targets.calorieTarget,
    targetProteinG: targets.proteinG,
    allergiesFiltered: [...blockedAllergens],
    labGuidance,
    days,
    reviewReport: diningMenuRaw.reviewReport,
    needsClinicianReview: true,
  };
}
