import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiningTimetable } from './diningMenu';
import { calculateNutritionTargets } from '../src/utils/nutrition';

test('NBH dining timetable orders Week 1 and Week 2 strictly Sunday to Saturday', () => {
  const profile = { dietaryPreference: 'vegetarian' as const, activityLevel: 'moderate' as const, sex: 'male' as const, weightKg: 70, heightCm: 174 };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const expectedOrder = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const w1 = buildDiningTimetable(profile, targets, 'GENERAL', [], '1', 0);
  const w2 = buildDiningTimetable(profile, targets, 'GENERAL', [], '2', 0);
  const all = buildDiningTimetable(profile, targets, 'GENERAL', [], 'all', 0);

  assert.equal(w1.days.length, 7);
  assert.equal(w2.days.length, 7);
  assert.equal(all.days.length, 14);
  assert.deepEqual(w1.days.map((d) => d.weekday), expectedOrder);
  assert.deepEqual(w2.days.map((d) => d.weekday), expectedOrder);
});

test('strict vegetarian, vegan, and jain timetables contain ZERO non-veg or egg dishes across all 14 days', () => {
  for (const pref of ['vegetarian', 'vegan', 'jain'] as const) {
    const profile = { dietaryPreference: pref, activityLevel: 'moderate' as const, sex: 'female' as const, weightKg: 60, heightCm: 162 };
    const targets = calculateNutritionTargets(profile, 'GENERAL');
    const res = buildDiningTimetable(profile, targets, 'GENERAL', [], 'all', 2);

    assert.equal(res.applicable, true);
    for (const day of res.days) {
      for (const slot of Object.values(day.slots)) {
        for (const dish of slot.dishes) {
          assert.equal(dish.diet, 'veg', `Non-veg leaked into ${pref} on ${day.weekday} ${slot.slot}: ${dish.name}`);
          assert.equal(dish.containsEgg, false, `Egg leaked into ${pref} on ${day.weekday} ${slot.slot}: ${dish.name}`);
        }
      }
    }
  }
});

test('non-vegetarian timetable includes featured chicken and egg dishes from the PDF', () => {
  const profile = { dietaryPreference: 'non_vegetarian' as const, activityLevel: 'active' as const, sex: 'male' as const, weightKg: 75, heightCm: 178 };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const res = buildDiningTimetable(profile, targets, 'GENERAL', [], 'all', 0);

  const nonVegRecs = res.days.flatMap((d) =>
    Object.values(d.slots).flatMap((s) => s.dishes.filter((dish) => dish.recommended && dish.diet === 'nonveg'))
  );
  assert.ok(nonVegRecs.some((d) => /chicken dum biryani/i.test(d.name)), 'Expected Chicken Dum Biryani');
  assert.ok(nonVegRecs.some((d) => /chicken fry piece biryani/i.test(d.name)), 'Expected Chicken Fry Piece Biryani');
  assert.ok(nonVegRecs.some((d) => /boiled egg/i.test(d.name)), 'Expected Boiled Egg');
  assert.ok(nonVegRecs.some((d) => /chicken vepudu|chicken chettinad|chicken lababdar/i.test(d.name)), 'Expected featured chicken dinner');
});

test('Diwali Menu special event day falls back gracefully to a balanced dinner', () => {
  const profile = { dietaryPreference: 'vegetarian' as const, activityLevel: 'moderate' as const };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const res = buildDiningTimetable(profile, targets, 'GENERAL', [], '1', 0);
  const sunday = res.days[0];
  assert.equal(sunday.weekday, 'Sunday');
  assert.equal(sunday.specialEvent, 'Diwali Menu');
  assert.ok(sunday.slots.dinner.specialEventNote?.includes('Diwali Menu'));
  assert.ok(sunday.slots.dinner.dishes.length >= 3);
});

test('activity level scales target calories and portion multiplier upward', () => {
  const sedProfile = { dietaryPreference: 'vegetarian' as const, activityLevel: 'sedentary' as const, sex: 'male' as const, weightKg: 72, heightCm: 174 };
  const actProfile = { ...sedProfile, activityLevel: 'very_active' as const };
  const sedRes = buildDiningTimetable(sedProfile, calculateNutritionTargets(sedProfile, 'GENERAL'), 'GENERAL', [], '1', 1);
  const actRes = buildDiningTimetable(actProfile, calculateNutritionTargets(actProfile, 'GENERAL'), 'GENERAL', [], '1', 1);

  assert.ok(actRes.targetCalories > sedRes.targetCalories);
  assert.ok(actRes.portionScale > sedRes.portionScale);
  assert.ok(actRes.days[0].totals.kcal > sedRes.days[0].totals.kcal);
});

test('Infant accounts are excluded from the dining menu timetable', () => {
  const res = buildDiningTimetable({}, calculateNutritionTargets({}, 'INFANT'), 'INFANT', [], '1', 0);
  assert.equal(res.applicable, false);
  assert.equal(res.days.length, 0);
});
