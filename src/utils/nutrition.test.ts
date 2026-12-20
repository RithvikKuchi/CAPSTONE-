import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBMI,
  calculateInfantAge,
  calculateMifflinStJeor,
  calculateNutritionTargets,
  calculateTrimester,
  estimatePortionGramsFromDimensions,
  forecastIntakeSeries,
  safeCalorieFloor,
} from './nutrition';

test('calculateBMI computes value and category accurately', () => {
  const res = calculateBMI(70, 175);
  assert.equal(res.bmi, 22.9);
  assert.equal(res.category, 'Healthy range');
  assert.equal(calculateBMI(50, 175).category, 'Underweight');
  assert.equal(calculateBMI(null, 175).bmi, null);
});

test('calculateMifflinStJeor matches published equation', () => {
  assert.equal(calculateMifflinStJeor('male', 70, 175, 30), 1649);
  assert.equal(calculateMifflinStJeor('female', 60, 165, 28), 1330);
});

test('safeCalorieFloor enforces non-harmful minimums across account types', () => {
  assert.equal(safeCalorieFloor('female', 'GENERAL'), 1200);
  assert.equal(safeCalorieFloor('male', 'GENERAL'), 1500);
  assert.equal(safeCalorieFloor('female', 'PREGNANCY'), 1800);
  assert.equal(safeCalorieFloor('male', 'SENIOR'), 1400);
});

test('infant account disables adult BMI and calorie formulas', () => {
  const targets = calculateNutritionTargets({ heightCm: 68, weightKg: 8, sex: 'male' }, 'INFANT');
  assert.equal(targets.bmi, null);
  assert.equal(targets.bmr, 0);
  assert.equal(targets.bmiCategory, 'WHO growth standard only');
});

test('pregnancy target adds trimester energy with no weight-loss deficit', () => {
  const t1 = calculateNutritionTargets({ sex: 'female', weightKg: 62, heightCm: 162, dateOfBirth: '1996-05-01', activityLevel: 'light' }, 'PREGNANCY', 1);
  const t3 = calculateNutritionTargets({ sex: 'female', weightKg: 62, heightCm: 162, dateOfBirth: '1996-05-01', activityLevel: 'light' }, 'PREGNANCY', 3);
  assert.ok(t3.calorieTarget >= t1.calorieTarget + 400);
});

test('calculateTrimester and calculateInfantAge compute expected windows', () => {
  const ref = new Date('2026-12-19');
  const preg = calculateTrimester('2026-08-01', ref);
  assert.equal(preg.trimester, 2);
  assert.ok(preg.week >= 18 && preg.week <= 23);

  const infant = calculateInfantAge('2026-05-19', ref);
  assert.ok(infant.months >= 6.8 && infant.months <= 7.2);
});

test('forecastIntakeSeries disables under 7 days and computes MAE/RMSE with >=7 days', () => {
  const shortHist = Array.from({ length: 4 }, (_, i) => ({
    date: `2026-12-0${i + 1}`,
    caloriesKcal: 1850,
    proteinG: 75,
    carbsG: 220,
    fatG: 55,
    waterMl: 2000,
    weightKg: 70,
  }));
  assert.equal(forecastIntakeSeries(shortHist).enabled, false);

  const fullHist = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, '0')}`,
    caloriesKcal: 1800 + i * 20,
    proteinG: 75 + i,
    carbsG: 215,
    fatG: 56,
    waterMl: 2100,
    weightKg: 70 - i * 0.05,
  }));
  const f = forecastIntakeSeries(fullHist, 7);
  assert.equal(f.enabled, true);
  assert.equal(f.points.length, 7);
  assert.ok(f.mae !== null && f.rmse !== null);
});

test('estimatePortionGramsFromDimensions returns reasonable approximate weight', () => {
  const g = estimatePortionGramsFromDimensions(10, 10, 4, 0.85);
  assert.ok(g > 150 && g < 210);
});
