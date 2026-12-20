export type AccountType = 'GENERAL' | 'PREGNANCY' | 'INFANT' | 'SENIOR';
export type ThemeMode = 'light' | 'dark';
export type LanguageCode =
  | 'en'
  | 'hi'
  | 'kn'
  | 'te'
  | 'ta'
  | 'ml'
  | 'bn'
  | 'mr'
  | 'gu'
  | 'pa'
  | 'ur'
  | 'or'
  | 'as'
  | 'ne'
  | 'sa'
  | 'mai'
  | 'kok'
  | 'doi'
  | 'brx'
  | 'ks'
  | 'sd'
  | 'sat'
  | 'mni'
  | 'es'
  | 'fr'
  | 'de'
  | 'ar'
  | 'zh'
  | 'ja'
  | 'pt';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  uniqueId: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface AccountSummary {
  id: number;
  userId: number;
  accountType: AccountType;
  displayName: string;
  onboardingCompleted: boolean;
  isDemo: boolean;
  createdAt: string;
  isViewOnly?: boolean;
  linkId?: number;
  ownerUserId?: number;
  ownerName?: string;
}

export interface LinkedAccountItem {
  linkId: number;
  ownerUserId: number;
  ownerAccountId: number;
  ownerName: string;
  ownerUniqueId: string;
  viewerUserId: number;
  viewerName: string;
  viewerUniqueId: string;
  accountType: AccountType;
  displayName: string;
  createdAt: string;
}

export interface UserProfile {
  accountId: number;
  fullName: string;
  dateOfBirth: string | null;
  sex: 'male' | 'female' | 'other';
  mobile: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  preferredLanguage: LanguageCode;
  heightCm: number | null;
  weightKg: number | null;
  targetWeightKg: number | null;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  bloodPressure: string;
  bloodGlucoseMgDl: number | null;
  diabetesStatus: 'none' | 'prediabetes' | 'type1' | 'type2' | 'gestational';
  conditions: string[];
  allergies: string[];
  intolerances: string[];
  dietaryPreference: 'vegetarian' | 'eggetarian' | 'non_vegetarian' | 'vegan' | 'jain';
  restrictions: string[];
  medications: string;
  sleepHours: number;
  waterTargetMl: number;
  fitnessGoal: 'balanced' | 'weight_management' | 'muscle_development' | 'high_protein' | 'diabetes_aware' | 'vegetarian';
  foodPreferences: string;
  updatedAt: string;
}

export interface NutritionTargets {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  safeCalorieFloor: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  sugarLimitG: number;
  sodiumLimitMg: number;
  ironMg: number;
  calciumMg: number;
  vitaminCMg: number;
  folateMcg: number;
  vitaminDMcg: number;
  waterMl: number;
  bmi: number | null;
  bmiCategory: string;
  note: string;
}

export interface FoodItem {
  id: number;
  slug: string;
  name: string;
  category: string;
  cuisine: string;
  dietType: 'vegetarian' | 'eggetarian' | 'non_vegetarian' | 'vegan';
  servingLabel: string;
  servingGrams: number;
  densityGPerMl: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  sugarG: number;
  sodiumMg: number;
  ironMg: number;
  calciumMg: number;
  vitaminCMg: number;
  folateMcg: number;
  vitaminDMcg: number;
  glycemicIndex: number;
  allergens: string[];
  mealSlots: string[];
  suitableFor: string[];
  source: string;
  needsVerification: boolean;
  translations?: Record<string, string>;
}

export interface JunkFoodItem {
  id: number;
  slug: string;
  name: string;
  category: string;
  servingDescription: string;
  servingGrams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  fibreG: number;
  alternativeSlugs: string[];
  portionTip: string;
  source: string;
  needsVerification: boolean;
}

export interface FoodLogEntry {
  id: number;
  accountId: number;
  foodId: number | null;
  junkFoodId: number | null;
  foodName: string;
  mealSlot: 'breakfast' | 'mid_morning' | 'lunch' | 'evening_snack' | 'dinner' | 'junk' | 'other';
  grams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  sugarG: number;
  sodiumMg: number;
  ironMg: number;
  calciumMg: number;
  vitaminCMg: number;
  folateMcg: number;
  vitaminDMcg: number;
  tag: string;
  source: string;
  isEstimate: boolean;
  loggedAt: string;
}

export interface MealPlanItem {
  id: number;
  mealSlot: 'breakfast' | 'mid_morning' | 'lunch' | 'evening_snack' | 'dinner';
  dayOfWeek: number;
  foodId: number;
  foodName: string;
  servingLabel: string;
  grams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  glycemicIndex: number;
  allergenSafe: boolean;
  diabetesAware: boolean;
  highFibre: boolean;
  score: number;
  rankingMode: 'xgboost_surrogate' | 'rule_based';
  shapFactors: { feature: string; label: string; impact: number; direction: 'positive' | 'negative' }[];
  eaten: boolean;
}

export interface DashboardNutrientContributor {
  foodName: string;
  amount: number;
  percent: number;
  grams: number;
}

export interface DashboardNutrientRow {
  key: string;
  label: string;
  unit: string;
  consumed: number;
  target: number;
  percent: number;
  contributors: DashboardNutrientContributor[];
}

export interface DashboardResponse {
  account: AccountSummary;
  category?: AccountType;
  dietaryPreference?: UserProfile['dietaryPreference'];
  activityLevel?: UserProfile['activityLevel'];
  profileCompletionPct: number;
  targets: NutritionTargets;
  today: {
    caloriesKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number;
    waterMl: number;
    sugarG: number;
    sodiumMg: number;
    ironMg: number;
    calciumMg: number;
    vitaminCMg: number;
    folateMcg: number;
    vitaminDMcg: number;
  };
  intakeTrend: {
    date: string;
    label: string;
    proteinG: number;
    carbsG: number;
    fatG: number;
    caloriesKcal: number;
    waterMl: number;
    weightKg: number | null;
    isForecast?: boolean;
  }[];
  forecastMeta: {
    enabled: boolean;
    model: string;
    mae: number | null;
    rmse: number | null;
    baselineMae: number | null;
    reason?: string;
  };
  todayMeals: MealPlanItem[];
  todayMenuPlan?: DiningDayPlan | null;
  dietProgress?: {
    plannedMeals: number;
    eatenMeals: number;
    mealCompletionPct: number;
    caloriesPct: number;
    proteinPct: number;
  };
  recommendedDiet?: {
    basedOnReport: boolean;
    dietaryPreference: string;
    activityLevel: string;
    summary: string[];
    foods: { name: string; servingLabel: string; dietType: string; caloriesKcal: number; proteinG: number; reason: string }[];
  };
  nutrientBreakdownToday: DashboardNutrientRow[];
  nutrientBreakdownWeek: DashboardNutrientRow[];
  lastScan: {
    id: number;
    foodName: string;
    confidence: number;
    caloriesKcal: number;
    createdAt: string;
  } | null;
  junkSummary: {
    weeklyCount: number;
    weeklyCalories: number;
    sampleComparison: {
      junkName: string;
      junkKcal: number;
      altName: string;
      altKcal: number;
    };
  };
  latestVerifiedLabs: {
    reportDate: string;
    parameters: { name: string; value: number; unit: string; referenceRange: string; status: 'Below' | 'Within' | 'Above' | 'No reference range' }[];
  } | null;
  recentActivity: { id: string; type: string; title: string; subtitle: string; timestamp: string }[];
  insights: { id: string; severity: 'info' | 'attention' | 'positive'; messageKey: string; params: Record<string, string | number>; fallback: string }[];
  unreadNotifications: number;
}

export interface NotificationItem {
  id: number;
  accountId: number;
  category: string;
  templateKey: string;
  params: Record<string, string | number>;
  fallbackTitle: string;
  fallbackBody: string;
  isImportant: boolean;
  isRead: boolean;
  isSaved: boolean;
  createdAt: string;
}

export interface HealthReportSummary {
  id: number;
  accountId: number;
  filename: string;
  mimeType: string;
  category: string;
  reportDate: string;
  verified: boolean;
  ocrMethod: string;
  createdAt: string;
  parameters: ExtractedLabParam[];
}

export interface ExtractedLabParam {
  id: number;
  name: string;
  value: number;
  unit: string;
  refMin: number | null;
  refMax: number | null;
  referenceRange: string;
  status: 'Below' | 'Within' | 'Above' | 'No reference range';
  verified: boolean;
}

export interface CoachChartData {
  type: 'junk_analysis';
  title: string;
  subtitle: string;
  bars: { label: string; value: number; raw: string; color: string }[];
  swapComparison?: { name: string; kcal: number; color: string }[];
}

export interface CoachMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  sources: string[];
  mode: string;
  chartData?: CoachChartData | null;
  createdAt: string;
}

export type MenuSlotKey = 'breakfast' | 'lunch' | 'hitea' | 'dinner';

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
  nutrition: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number;
    gi: number;
  };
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
  reviewReport: {
    specialEvents: { cycleDay: number; sourceDate: string; weekday: string; event: string; action: string }[];
    ambiguousDiet: { cycleDay: number; sourceDate: string; dish: string; defaultDiet: string; note: string }[];
    vegEggSlotSubstitutes: { cycleDay: number; sourceDate: string; weekday: string; dish: string }[];
  };
  needsClinicianReview: boolean;
}

export type PlannerSlotKey = 'breakfast' | 'lunch' | 'snack' | 'dinner';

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
