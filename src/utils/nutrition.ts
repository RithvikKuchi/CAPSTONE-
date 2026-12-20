import type { AccountType, NutritionTargets, UserProfile } from '../types';

export const ACTIVITY_FACTORS: Record<string, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export function calculateAgeYears(dob: string | null | undefined, referenceDate: Date = new Date()): number {
  if (!dob) return 30;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return 30;
  let age = referenceDate.getFullYear() - birth.getFullYear();
  const m = referenceDate.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && referenceDate.getDate() < birth.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

export function calculateInfantAge(dob: string, referenceDate: Date = new Date()) {
  const birth = new Date(dob);
  const diffMs = Math.max(0, referenceDate.getTime() - birth.getTime());
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const weeks = Math.floor(days / 7);
  const months = Number((days / 30.4375).toFixed(1));
  return { days, weeks, months };
}

export function calculateBMI(weightKg: number | null | undefined, heightCm: number | null | undefined): { bmi: number | null; category: string } {
  if (!weightKg || !heightCm || heightCm <= 0 || weightKg <= 0) {
    return { bmi: null, category: 'Not set' };
  }
  const heightM = heightCm / 100;
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
  let category = 'Healthy range';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi < 25) category = 'Healthy range';
  else if (bmi < 30) category = 'Overweight';
  else category = 'Obese';
  return { bmi, category };
}

export function calculateMifflinStJeor(
  sex: 'male' | 'female' | 'other',
  weightKg: number,
  heightCm: number,
  ageYears: number
): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  if (sex === 'male') return Math.round(base + 5);
  if (sex === 'female') return Math.round(base - 161);
  return Math.round(base - 78);
}

export function safeCalorieFloor(sex: 'male' | 'female' | 'other', accountType: AccountType): number {
  if (accountType === 'PREGNANCY') return 1800;
  if (accountType === 'SENIOR') return 1400;
  if (sex === 'male') return 1500;
  if (sex === 'female') return 1200;
  return 1350;
}

export function calculateTrimester(lmpDateStr: string | null | undefined, referenceDate: Date = new Date()) {
  if (!lmpDateStr) return { week: 16, trimester: 2, dueDate: '' };
  const lmp = new Date(lmpDateStr);
  if (Number.isNaN(lmp.getTime())) return { week: 16, trimester: 2, dueDate: '' };
  const diffDays = Math.max(0, Math.floor((referenceDate.getTime() - lmp.getTime()) / (1000 * 60 * 60 * 24)));
  const week = Math.min(42, Math.max(1, Math.floor(diffDays / 7) + 1));
  const trimester = week <= 13 ? 1 : week <= 27 ? 2 : 3;
  const due = new Date(lmp.getTime() + 280 * 24 * 60 * 60 * 1000);
  return { week, trimester, dueDate: due.toISOString().slice(0, 10) };
}

export function calculateNutritionTargets(
  profile: Partial<UserProfile>,
  accountType: AccountType = 'GENERAL',
  trimester: number = 2
): NutritionTargets {
  const sex = profile.sex ?? 'male';
  const weightKg = profile.weightKg && profile.weightKg > 0 ? profile.weightKg : 68;
  const heightCm = profile.heightCm && profile.heightCm > 0 ? profile.heightCm : 170;
  const ageYears = calculateAgeYears(profile.dateOfBirth);

  // Infants NEVER use adult BMI or adult calorie equations.
  if (accountType === 'INFANT') {
    return {
      bmr: 0,
      tdee: 0,
      calorieTarget: 650,
      safeCalorieFloor: 500,
      proteinG: 11,
      carbsG: 70,
      fatG: 30,
      fibreG: 0,
      sugarLimitG: 0,
      sodiumLimitMg: 370,
      ironMg: 11,
      calciumMg: 260,
      vitaminCMg: 50,
      folateMcg: 80,
      vitaminDMcg: 10,
      waterMl: 750,
      bmi: null,
      bmiCategory: 'WHO growth standard only',
      note: 'Rule-based infant feeding guide; adult BMI and calorie equations are intentionally disabled.',
    };
  }

  const { bmi, category } = calculateBMI(profile.weightKg, profile.heightCm);
  const bmr = calculateMifflinStJeor(sex, weightKg, heightCm, ageYears);
  const factor = ACTIVITY_FACTORS[profile.activityLevel ?? 'moderate'] ?? 1.55;
  const tdee = Math.round(bmr * factor);
  const floor = safeCalorieFloor(sex, accountType);

  let rawTarget = tdee;
  let note = 'Balanced energy maintenance based on Mifflin–St Jeor.';

  if (accountType === 'PREGNANCY') {
    const extra = trimester === 1 ? 0 : trimester === 2 ? 340 : 450;
    rawTarget = Math.max(floor, tdee + extra);
    note = `Includes +${extra} kcal/day for Trimester ${trimester} (no weight-loss target).`;
  } else if (accountType === 'SENIOR') {
    rawTarget = Math.max(floor, Math.round(tdee * 0.96));
    note = 'Gentle senior-adapted target emphasizing protein (g/kg), calcium, and vitamin D.';
  } else if (ageYears < 18) {
    rawTarget = Math.max(floor, tdee);
    note = 'Weight-loss deficits are disabled for minors.';
  } else {
    switch (profile.fitnessGoal) {
      case 'weight_management':
        rawTarget = Math.max(floor, tdee - 350);
        note = 'Moderate deficit capped safely above minimum calorie floor.';
        break;
      case 'muscle_development':
        rawTarget = tdee + 250;
        note = 'Modest surplus with elevated protein to support lean muscle.';
        break;
      case 'diabetes_aware':
        rawTarget = Math.max(floor, tdee - 100);
        note = 'Moderate glycemic load focus with higher dietary fibre.';
        break;
      default:
        rawTarget = Math.max(floor, tdee);
    }
  }

  const calorieTarget = Math.round(rawTarget / 10) * 10;

  let proteinG = Math.round(weightKg * 1.15);
  if (accountType === 'PREGNANCY') proteinG = Math.round(Math.max(70, weightKg * 1.1 + 14));
  else if (accountType === 'SENIOR') proteinG = Math.round(weightKg * 1.2);
  else if (profile.fitnessGoal === 'high_protein' || profile.fitnessGoal === 'muscle_development') {
    proteinG = Math.round(weightKg * 1.6);
  }

  const fatRatio = profile.fitnessGoal === 'diabetes_aware' ? 0.28 : 0.27;
  const fatG = Math.round((calorieTarget * fatRatio) / 9);
  const carbsG = Math.max(100, Math.round((calorieTarget - proteinG * 4 - fatG * 9) / 4));
  const waterMl = profile.waterTargetMl && profile.waterTargetMl >= 1000
    ? profile.waterTargetMl
    : Math.round((weightKg * 35) / 50) * 50;

  const isPreg = accountType === 'PREGNANCY';
  const isSen = accountType === 'SENIOR';

  return {
    bmr,
    tdee,
    calorieTarget,
    safeCalorieFloor: floor,
    proteinG,
    carbsG,
    fatG,
    fibreG: isPreg ? 32 : isSen ? 28 : profile.fitnessGoal === 'diabetes_aware' ? 35 : 30,
    sugarLimitG: isPreg || isSen || profile.fitnessGoal === 'diabetes_aware' ? 25 : 30,
    sodiumLimitMg: isSen ? 1800 : 2000,
    ironMg: isPreg ? 27 : isSen ? 12 : sex === 'female' ? 21 : 17,
    calciumMg: isPreg || isSen ? 1200 : 1000,
    vitaminCMg: isPreg ? 85 : 80,
    folateMcg: isPreg ? 600 : 300,
    vitaminDMcg: isSen ? 20 : 15,
    waterMl,
    bmi,
    bmiCategory: category,
    note,
  };
}

export function calculateProfileCompletion(profile: Partial<UserProfile>): number {
  const checks = [
    Boolean(profile.fullName),
    Boolean(profile.dateOfBirth),
    Boolean(profile.sex),
    Boolean(profile.mobile),
    Boolean(profile.heightCm),
    Boolean(profile.weightKg),
    Boolean(profile.activityLevel),
    Boolean(profile.dietaryPreference),
    Boolean(profile.fitnessGoal),
    Boolean(profile.emergencyContactName),
    Boolean(profile.bloodPressure),
    profile.sleepHours !== undefined && profile.sleepHours > 0,
  ];
  const done = checks.filter(Boolean).length;
  return Math.round((done / checks.length) * 100);
}

/**
 * Computes a damped Holt-style 7-day intake forecast (used when an external
 * LSTM runtime is unavailable in Node) and compares MAE/RMSE against a
 * naive moving-average baseline.
 */
export function forecastIntakeSeries(
  history: { date: string; caloriesKcal: number; proteinG: number; carbsG: number; fatG: number; waterMl: number; weightKg: number | null }[],
  horizonDays: number = 7
) {
  if (history.length < 7) {
    return {
      enabled: false,
      model: 'LSTM-equivalent Holt Trend Forecaster (local fallback)',
      mae: null,
      rmse: null,
      baselineMae: null,
      reason: 'Need at least 7 logged days to generate a trend forecast.',
      points: [] as { date: string; label: string; caloriesKcal: number; proteinG: number; carbsG: number; fatG: number; waterMl: number; weightKg: number | null; isForecast: true }[],
    };
  }

  const smooth = (values: number[]) => {
    const alpha = 0.45;
    const beta = 0.15;
    let level = values[0];
    let trend = values.length > 1 ? values[1] - values[0] : 0;
    const preds: number[] = [];
    for (let i = 1; i < values.length; i++) {
      const pred = level + trend;
      preds.push(pred);
      const prevLevel = level;
      level = alpha * values[i] + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }
    return { level, trend: trend * 0.65, preds };
  };

  const cals = history.map((h) => h.caloriesKcal);
  const prots = history.map((h) => h.proteinG);
  const carbs = history.map((h) => h.carbsG);
  const fats = history.map((h) => h.fatG);
  const waters = history.map((h) => h.waterMl);

  const calModel = smooth(cals);
  const protModel = smooth(prots);
  const carbModel = smooth(carbs);
  const fatModel = smooth(fats);
  const waterModel = smooth(waters);

  // Backtest MAE / RMSE vs moving average baseline
  let absErr = 0;
  let sqErr = 0;
  let baseAbsErr = 0;
  const n = calModel.preds.length;
  for (let i = 0; i < n; i++) {
    const actual = cals[i + 1];
    const err = Math.abs(actual - calModel.preds[i]);
    absErr += err;
    sqErr += err * err;
    const slice = cals.slice(Math.max(0, i - 2), i + 1);
    const ma = slice.reduce((a, b) => a + b, 0) / slice.length;
    baseAbsErr += Math.abs(actual - ma);
  }

  const lastDate = new Date(history[history.length - 1].date);
  const lastWeight = [...history].reverse().find((h) => h.weightKg !== null)?.weightKg ?? null;
  const points = [];
  for (let h = 1; h <= horizonDays; h++) {
    const d = new Date(lastDate);
    d.setDate(d.getDate() + h);
    const dayStr = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    points.push({
      date: dayStr,
      label,
      caloriesKcal: Math.max(800, Math.round(calModel.level + calModel.trend * h)),
      proteinG: Math.max(20, Math.round(protModel.level + protModel.trend * h)),
      carbsG: Math.max(60, Math.round(carbModel.level + carbModel.trend * h)),
      fatG: Math.max(20, Math.round(fatModel.level + fatModel.trend * h)),
      waterMl: Math.max(1000, Math.round(waterModel.level + waterModel.trend * h)),
      weightKg: lastWeight,
      isForecast: true as const,
    });
  }

  return {
    enabled: true,
    model: 'LSTM-ready Damped Trend Forecaster (local fallback)',
    mae: n > 0 ? Math.round(absErr / n) : null,
    rmse: n > 0 ? Math.round(Math.sqrt(sqErr / n)) : null,
    baselineMae: n > 0 ? Math.round(baseAbsErr / n) : null,
    points,
  };
}

export function estimatePortionGramsFromDimensions(
  lengthCm: number,
  widthCm: number,
  heightCm: number,
  densityGPerMl: number = 0.85
): number {
  const ellipsoidVolumeMl = (Math.PI / 6) * Math.max(0.5, lengthCm) * Math.max(0.5, widthCm) * Math.max(0.5, heightCm);
  return Math.max(10, Math.round(ellipsoidVolumeMl * densityGPerMl));
}
