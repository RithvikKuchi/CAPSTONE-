import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTodayMealPlan, buildWeeklyMealPlan, resolveCycleDayForDate } from './mealCatalog';
import { calculateNutritionTargets } from '../src/utils/nutrition';

test('resolveCycleDayForDate maps weekdays strictly across the 14-day Tue-Mon cycle', () => {
  const tuesday = new Date(2026, 11, 22); // Dec 22, 2026 is Tuesday
  const day = resolveCycleDayForDate(tuesday);
  assert.ok(day === 1 || day === 8, `Expected Tuesday to map to Day 1 or 8, got ${day}`);

  const nextDay = new Date(2026, 11, 23);
  const wedDay = resolveCycleDayForDate(nextDay);
  assert.equal(wedDay, day + 1);
});

test('buildTodayMealPlan returns 4 meal slots with balanced combos and available items', () => {
  const profile = { dietaryPreference: 'vegetarian' as const, activityLevel: 'moderate' as const, sex: 'male' as const, weightKg: 70, heightCm: 174 };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const plan = buildTodayMealPlan(profile, targets, 'GENERAL', [], [], new Date(2026, 11, 20));

  assert.equal(plan.applicable, true);
  assert.equal(plan.meals.length, 4);
  assert.deepEqual(plan.meals.map((m) => m.slot), ['breakfast', 'lunch', 'snack', 'dinner']);
  for (const meal of plan.meals) {
    assert.ok(meal.recommendedCombo.length > 0);
    assert.ok(meal.availableItems.length > 0);
    assert.ok(meal.macros.kcal > 0);
  }
  assert.equal(plan.takenCount, 0);
  assert.equal(plan.consumed.kcal, 0);
});

test('buildTodayMealPlan accurately totals taken vs skipped meals and never leaks banned labels', () => {
  const profile = { dietaryPreference: 'non_vegetarian' as const, activityLevel: 'moderate' as const, sex: 'male' as const, weightKg: 72, heightCm: 175 };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const plan = buildTodayMealPlan(
    profile,
    targets,
    'GENERAL',
    [],
    [
      {
        slot: 'breakfast',
        status: 'taken',
        comboLabel: '2 Boiled Eggs + Ragi Malt + Poha + Banana',
        dishes: ['Boiled Egg', 'Ragi Malt', 'Poha', 'Banana'],
        macros: { kcal: 625, protein_g: 24.1, carbs_g: 86.1, fat_g: 21.0, fiber_g: 8.9 },
        updatedAt: new Date().toISOString(),
      },
      {
        slot: 'snack',
        status: 'skipped',
        comboLabel: 'Sweet Corn',
        dishes: ['Sweet Corn'],
        macros: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
        updatedAt: new Date().toISOString(),
      },
    ],
    new Date(2026, 11, 20)
  );

  assert.equal(plan.takenCount, 1);
  assert.equal(plan.skippedCount, 1);
  assert.equal(plan.consumed.kcal, 625);
  assert.equal(plan.meals.find((m) => m.slot === 'breakfast')?.status, 'taken');
  assert.equal(plan.meals.find((m) => m.slot === 'snack')?.status, 'skipped');

  const serialized = JSON.stringify(plan);
  assert.equal(/NBH|Student Dining Menu|03\/11|16\/11|001_5812|001\.pdf/i.test(serialized), false);
});

test('buildWeeklyMealPlan covers all 14 rotating days with strict dietary filtering', () => {
  const profile = { dietaryPreference: 'vegetarian' as const, activityLevel: 'moderate' as const };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const weekly = buildWeeklyMealPlan(profile, targets, 'GENERAL', [], new Date(2026, 11, 20));
  assert.equal(weekly.applicable, true);
  assert.equal(weekly.days.length, 14);
  for (const day of weekly.days) {
    for (const slot of Object.values(day.slots)) {
      for (const item of slot.items) {
        assert.equal(item.diet, 'veg');
        assert.equal(item.containsEgg, false);
      }
    }
  }
  const serialized = JSON.stringify(weekly);
  assert.equal(/NBH|Student Dining Menu|03\/11|16\/11|001_5812|001\.pdf/i.test(serialized), false);
});
