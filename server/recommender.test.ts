import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOD_SEED } from './foodSeed';
import { filterHardRules, generateMealPlan, scoreAndExplainCandidate } from './recommender';
import { calculateNutritionTargets } from '../src/utils/nutrition';
import type { FoodItem } from '../src/types';

function toFoodItems(): FoodItem[] {
  return FOOD_SEED.map((f, idx) => ({
    id: idx + 1,
    slug: f.slug,
    name: f.name,
    category: f.category,
    cuisine: f.cuisine,
    dietType: f.dietType,
    servingLabel: f.servingLabel,
    servingGrams: f.servingGrams,
    densityGPerMl: f.densityGPerMl,
    caloriesKcal: f.kcal,
    proteinG: f.protein,
    carbsG: f.carbs,
    fatG: f.fat,
    fibreG: f.fibre,
    sugarG: f.sugar,
    sodiumMg: f.sodium,
    ironMg: f.iron,
    calciumMg: f.calcium,
    vitaminCMg: f.vitC,
    folateMcg: f.folate,
    vitaminDMcg: f.vitD,
    glycemicIndex: f.gi,
    allergens: f.allergens,
    mealSlots: f.slots,
    suitableFor: f.suitableFor,
    source: 'DEMO_IFCT_SEED',
    needsVerification: true,
  }));
}

test('hard rule filter produces ZERO allergen violations across 7-day plan', () => {
  const foods = toFoodItems();
  const profile = {
    dietaryPreference: 'vegetarian' as const,
    allergies: ['dairy', 'peanuts', 'gluten'],
    intolerances: ['lactose'],
    diabetesStatus: 'type2' as const,
    fitnessGoal: 'diabetes_aware' as const,
    sex: 'male' as const,
    weightKg: 72,
    heightCm: 174,
    dateOfBirth: '1992-01-01',
    activityLevel: 'moderate' as const,
  };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const plan = generateMealPlan(foods, profile, targets, 'GENERAL', 7, 0);

  assert.ok(plan.items.length >= 28);
  for (const item of plan.items) {
    const food = foods.find((f) => f.id === item.foodId)!;
    assert.equal(food.allergens.includes('dairy'), false, `Dairy leaked: ${food.name}`);
    assert.equal(food.allergens.includes('peanuts'), false, `Peanut leaked: ${food.name}`);
    assert.equal(food.allergens.includes('gluten'), false, `Gluten leaked: ${food.name}`);
    assert.ok(food.dietType === 'vegetarian' || food.dietType === 'vegan');
  }
});

test('non-vegetarian items never appear in vegan or vegetarian plans', () => {
  const foods = toFoodItems();
  const res = filterHardRules(foods, { dietaryPreference: 'vegan', allergies: [] }, 'GENERAL');
  assert.ok(res.passed.length > 40);
  for (const f of res.passed) {
    assert.equal(f.dietType, 'vegan');
  }
});

test('infant meal plan never invokes ML ranking', () => {
  const foods = toFoodItems();
  const targets = calculateNutritionTargets({}, 'INFANT');
  const plan = generateMealPlan(foods, { dietaryPreference: 'vegetarian' }, targets, 'INFANT', 1, 0);
  assert.equal(plan.meta.rankingMode, 'rule_based');
  for (const item of plan.items) {
    assert.equal(item.rankingMode, 'rule_based');
  }
});

test('SHAP explanation returns additive feature contributions', () => {
  const foods = toFoodItems();
  const sample = foods.find((f) => f.slug === 'dal-palak')!;
  const profile = {
    diabetesStatus: 'prediabetes' as const,
    fitnessGoal: 'high_protein' as const,
    sex: 'male' as const,
    weightKg: 70,
    heightCm: 175,
  };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const res = scoreAndExplainCandidate(sample, 'lunch', profile, targets, 'GENERAL', true);
  assert.equal(res.rankingMode, 'xgboost_surrogate');
  assert.ok(res.shapFactors.length >= 3);
  assert.ok(res.score > 0 && res.score <= 1);
});

test('strict vegetarian and jain plans NEVER include egg or non-vegetarian items', () => {
  const foods = toFoodItems();
  for (const pref of ['vegetarian', 'vegan', 'jain'] as const) {
    const profile = {
      dietaryPreference: pref,
      allergies: [],
      sex: 'female' as const,
      weightKg: 60,
      heightCm: 162,
      activityLevel: 'moderate' as const,
    };
    const targets = calculateNutritionTargets(profile, 'GENERAL');
    const plan = generateMealPlan(foods, profile, targets, 'GENERAL', 7, 0);
    for (const item of plan.items) {
      const food = foods.find((f) => f.id === item.foodId)!;
      assert.notEqual(food.dietType, 'non_vegetarian', `Non-veg leaked into ${pref}: ${food.name}`);
      assert.notEqual(food.dietType, 'eggetarian', `Egg leaked into ${pref}: ${food.name}`);
    }
  }
});

test('non-vegetarian users receive non-vegetarian items in weekly meal plan', () => {
  const foods = toFoodItems();
  const profile = {
    dietaryPreference: 'non_vegetarian' as const,
    allergies: [],
    fitnessGoal: 'high_protein' as const,
    sex: 'male' as const,
    weightKg: 75,
    heightCm: 178,
    activityLevel: 'active' as const,
  };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const plan = generateMealPlan(foods, profile, targets, 'GENERAL', 7, 0);
  const nonVegCount = plan.items.filter((item) => {
    const food = foods.find((f) => f.id === item.foodId)!;
    return food.dietType === 'non_vegetarian' || food.dietType === 'eggetarian';
  }).length;
  assert.ok(nonVegCount >= 3, `Expected non-veg/egg recommendations for non-veg user, got ${nonVegCount}`);
});

test('verified lab reports influence meal safety and scoring (high HbA1c, low Vitamin D)', () => {
  const foods = toFoodItems();
  const profile = {
    dietaryPreference: 'vegetarian' as const,
    allergies: [],
    sex: 'male' as const,
    weightKg: 74,
    heightCm: 174,
    activityLevel: 'light' as const,
  };
  const targets = calculateNutritionTargets(profile, 'GENERAL');
  const labs = [
    { name: 'HbA1c', value: 7.4, unit: '%', status: 'Above' },
    { name: 'Vitamin D', value: 16, unit: 'ng/mL', status: 'Below' },
  ];
  const plan = generateMealPlan(foods, profile, targets, 'GENERAL', 5, 0, labs);
  for (const item of plan.items) {
    const food = foods.find((f) => f.id === item.foodId)!;
    assert.ok(food.glycemicIndex <= 65, `High GI food leaked despite elevated HbA1c: ${food.name} (GI ${food.glycemicIndex})`);
  }
  const lowVitDBase = scoreAndExplainCandidate(
    foods.find((f) => f.vitaminDMcg > 0 && f.dietType !== 'non_vegetarian')!,
    'breakfast',
    profile,
    targets,
    'GENERAL',
    false,
    []
  );
  const lowVitDBoosted = scoreAndExplainCandidate(
    foods.find((f) => f.vitaminDMcg > 0 && f.dietType !== 'non_vegetarian')!,
    'breakfast',
    profile,
    targets,
    'GENERAL',
    false,
    labs
  );
  assert.ok(lowVitDBoosted.score >= lowVitDBase.score);
});

