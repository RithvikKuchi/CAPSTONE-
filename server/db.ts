import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { FOOD_SEED } from './foodSeed';
import { JUNK_SEED } from './junkSeed';
import { calculateNutritionTargets, calculateTrimester } from '../src/utils/nutrition';
import { generateMealPlan } from './recommender';
import type { AccountSummary, AccountType, FoodItem, JunkFoodItem, UserProfile } from '../src/types';

const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'nutricare.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(path.resolve(process.cwd(), 'data', 'uploads', 'avatars'), { recursive: true });

// Strictly 4 chars from [a-zA-Z1-9] (no zero, case-sensitive)
const UNIQUE_ID_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ123456789';
export const UNIQUE_ID_REGEX = /^[a-zA-Z1-9]{4}$/;

export function generateUniqueId(): string {
  let id = '';
  for (let i = 0; i < 4; i++) {
    id += UNIQUE_ID_CHARS[crypto.randomInt(0, UNIQUE_ID_CHARS.length)];
  }
  return id;
}

export function allocateUniqueId(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = generateUniqueId();
    const exists = db.prepare('SELECT id FROM users WHERE unique_id = ?').get(candidate);
    if (!exists) return candidate;
  }
  throw new Error('Failed to allocate a unique 4-character user ID.');
}

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      active_account_id INTEGER,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_type TEXT NOT NULL CHECK(account_type IN ('GENERAL', 'PREGNANCY', 'INFANT', 'SENIOR')),
      display_name TEXT NOT NULL,
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      date_of_birth TEXT,
      sex TEXT NOT NULL DEFAULT 'male',
      mobile TEXT NOT NULL DEFAULT '',
      emergency_contact_name TEXT NOT NULL DEFAULT '',
      emergency_contact_phone TEXT NOT NULL DEFAULT '',
      preferred_language TEXT NOT NULL DEFAULT 'en',
      height_cm REAL,
      weight_kg REAL,
      target_weight_kg REAL,
      activity_level TEXT NOT NULL DEFAULT 'moderate',
      blood_pressure TEXT NOT NULL DEFAULT '',
      blood_glucose_mg_dl REAL,
      diabetes_status TEXT NOT NULL DEFAULT 'none',
      conditions_json TEXT NOT NULL DEFAULT '[]',
      allergies_json TEXT NOT NULL DEFAULT '[]',
      intolerances_json TEXT NOT NULL DEFAULT '[]',
      dietary_preference TEXT NOT NULL DEFAULT 'vegetarian',
      restrictions_json TEXT NOT NULL DEFAULT '[]',
      medications TEXT NOT NULL DEFAULT '',
      sleep_hours REAL NOT NULL DEFAULT 7.5,
      water_target_ml INTEGER NOT NULL DEFAULT 2400,
      fitness_goal TEXT NOT NULL DEFAULT 'balanced',
      food_preferences TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'light',
      language TEXT NOT NULL DEFAULT 'en',
      voice_consent INTEGER NOT NULL DEFAULT 1,
      email_opt_in INTEGER NOT NULL DEFAULT 0,
      email_frequency TEXT NOT NULL DEFAULT 'weekly',
      sms_opt_in INTEGER NOT NULL DEFAULT 0,
      sms_phone TEXT NOT NULL DEFAULT '',
      notify_hydration INTEGER NOT NULL DEFAULT 1,
      notify_meals INTEGER NOT NULL DEFAULT 1,
      notify_protein INTEGER NOT NULL DEFAULT 1,
      notify_reports INTEGER NOT NULL DEFAULT 1,
      notify_weekly INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS food_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      diet_type TEXT NOT NULL,
      serving_label TEXT NOT NULL,
      serving_grams REAL NOT NULL,
      density_g_per_ml REAL NOT NULL DEFAULT 0.85,
      calories_kcal REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      fibre_g REAL NOT NULL,
      sugar_g REAL NOT NULL,
      sodium_mg REAL NOT NULL,
      iron_mg REAL NOT NULL,
      calcium_mg REAL NOT NULL,
      vitamin_c_mg REAL NOT NULL,
      folate_mcg REAL NOT NULL,
      vitamin_d_mcg REAL NOT NULL,
      glycemic_index REAL NOT NULL,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      meal_slots_json TEXT NOT NULL DEFAULT '[]',
      suitable_for_json TEXT NOT NULL DEFAULT '["general"]',
      translations_json TEXT NOT NULL DEFAULT '{}',
      source TEXT NOT NULL DEFAULT 'DEMO_IFCT_SEED',
      needs_verification INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS junk_food_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      serving_description TEXT NOT NULL,
      serving_grams REAL NOT NULL,
      calories_kcal REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      sugar_g REAL NOT NULL,
      sodium_mg REAL NOT NULL,
      fibre_g REAL NOT NULL,
      alternatives_json TEXT NOT NULL DEFAULT '[]',
      portion_tip TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'DEMO_PREDEFINED_SEED',
      needs_verification INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS food_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      food_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
      junk_food_id INTEGER REFERENCES junk_food_items(id) ON DELETE SET NULL,
      food_name TEXT NOT NULL,
      meal_slot TEXT NOT NULL DEFAULT 'other',
      grams REAL NOT NULL,
      calories_kcal REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      fibre_g REAL NOT NULL,
      sugar_g REAL NOT NULL DEFAULT 0,
      sodium_mg REAL NOT NULL DEFAULT 0,
      iron_mg REAL NOT NULL DEFAULT 0,
      calcium_mg REAL NOT NULL DEFAULT 0,
      vitamin_c_mg REAL NOT NULL DEFAULT 0,
      folate_mcg REAL NOT NULL DEFAULT 0,
      vitamin_d_mcg REAL NOT NULL DEFAULT 0,
      tag TEXT NOT NULL DEFAULT 'meal',
      source TEXT NOT NULL DEFAULT 'DEMO_IFCT_SEED',
      is_estimate INTEGER NOT NULL DEFAULT 1,
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_food_logs_account_date ON food_logs(account_id, logged_at);

    CREATE TABLE IF NOT EXISTS hydration_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      amount_ml INTEGER NOT NULL,
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weight_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      weight_kg REAL NOT NULL,
      recorded_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      plan_date TEXT NOT NULL,
      day_of_week INTEGER NOT NULL DEFAULT 0,
      meal_slot TEXT NOT NULL,
      food_id INTEGER NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
      food_name TEXT NOT NULL,
      serving_label TEXT NOT NULL,
      grams REAL NOT NULL,
      calories_kcal REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      fibre_g REAL NOT NULL,
      glycemic_index REAL NOT NULL,
      allergen_safe INTEGER NOT NULL DEFAULT 1,
      diabetes_aware INTEGER NOT NULL DEFAULT 0,
      high_fibre INTEGER NOT NULL DEFAULT 0,
      score REAL NOT NULL,
      ranking_mode TEXT NOT NULL,
      shap_json TEXT NOT NULL DEFAULT '[]',
      eaten INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS food_scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      food_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
      food_name TEXT NOT NULL,
      confidence REAL NOT NULL,
      portion_grams REAL NOT NULL,
      calories_kcal REAL NOT NULL,
      method TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS measurement_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      length_cm REAL NOT NULL,
      width_cm REAL NOT NULL,
      height_cm REAL NOT NULL,
      estimated_grams REAL NOT NULL,
      method TEXT NOT NULL,
      accuracy_note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pregnancy_profiles (
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      pre_pregnancy_weight_kg REAL NOT NULL DEFAULT 58,
      current_weight_kg REAL NOT NULL DEFAULT 63,
      lmp_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      multiple_pregnancy INTEGER NOT NULL DEFAULT 0,
      supplements TEXT NOT NULL DEFAULT 'Folic acid, Iron + Vitamin C, Calcium',
      doctor_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS infant_profiles (
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      guardian_name TEXT NOT NULL,
      guardian_consent INTEGER NOT NULL DEFAULT 1,
      infant_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      sex TEXT NOT NULL DEFAULT 'male',
      birth_weight_kg REAL NOT NULL DEFAULT 3.2,
      birth_length_cm REAL NOT NULL DEFAULT 50.0,
      is_preterm INTEGER NOT NULL DEFAULT 0,
      feeding_type TEXT NOT NULL DEFAULT 'mixed',
      family_allergies_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS feeding_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      feed_type TEXT NOT NULL,
      volume_ml INTEGER NOT NULL DEFAULT 0,
      solid_food TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS growth_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      weight_kg REAL NOT NULL,
      length_cm REAL NOT NULL,
      age_months REAL NOT NULL,
      recorded_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS senior_care_profiles (
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      mobility TEXT NOT NULL DEFAULT 'independent',
      chewing_difficulty TEXT NOT NULL DEFAULT 'none',
      appetite TEXT NOT NULL DEFAULT 'moderate',
      caregiver_name TEXT NOT NULL DEFAULT '',
      caregiver_phone TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS health_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      storage_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      category TEXT NOT NULL,
      report_date TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      ocr_method TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS extracted_health_parameters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES health_reports(id) ON DELETE CASCADE,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      value REAL NOT NULL,
      unit TEXT NOT NULL,
      ref_min REAL,
      ref_max REAL,
      reference_range TEXT NOT NULL,
      status TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      template_key TEXT NOT NULL,
      params_json TEXT NOT NULL DEFAULT '{}',
      fallback_title TEXT NOT NULL,
      fallback_body TEXT NOT NULL,
      is_important INTEGER NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_saved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      sources_json TEXT NOT NULL DEFAULT '[]',
      mode TEXT NOT NULL DEFAULT 'grounded_fallback',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      account_id INTEGER,
      action TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS infant_vaccines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      vaccine_name TEXT NOT NULL,
      age_due_weeks INTEGER NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      completed_date TEXT,
      status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming', 'due', 'completed', 'overdue')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS infant_sleep_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      sleep_hours REAL NOT NULL,
      sleep_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Idempotent additive column migrations for existing DB files
  const convCols = db.prepare('PRAGMA table_info(ai_conversations)').all() as { name: string }[];
  if (!convCols.some((c) => c.name === 'chart_json')) {
    db.exec('ALTER TABLE ai_conversations ADD COLUMN chart_json TEXT');
  }

  const userCols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  if (!userCols.some((c) => c.name === 'unique_id')) {
    db.exec('ALTER TABLE users ADD COLUMN unique_id TEXT');
  }
  if (!userCols.some((c) => c.name === 'avatar_path')) {
    db.exec('ALTER TABLE users ADD COLUMN avatar_path TEXT');
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_unique_id ON users(unique_id) WHERE unique_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS linked_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      viewer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(viewer_user_id, owner_account_id)
    );

    CREATE TABLE IF NOT EXISTS meal_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cycle_day INTEGER NOT NULL,
      week INTEGER NOT NULL,
      weekday TEXT NOT NULL,
      weekday_index INTEGER NOT NULL,
      slot TEXT NOT NULL CHECK(slot IN ('breakfast', 'lunch', 'snack', 'dinner')),
      name TEXT NOT NULL,
      course TEXT NOT NULL,
      diet TEXT NOT NULL,
      contains_egg INTEGER NOT NULL DEFAULT 0,
      highlighted INTEGER NOT NULL DEFAULT 0,
      ambiguous_diet INTEGER NOT NULL DEFAULT 0,
      veg_substitute INTEGER NOT NULL DEFAULT 0,
      qty REAL,
      unit TEXT,
      modifier TEXT,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      kcal REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      fiber_g REAL NOT NULL,
      is_fallback INTEGER NOT NULL DEFAULT 0,
      special_label TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_meal_catalog_day_slot ON meal_catalog(cycle_day, slot);

    CREATE TABLE IF NOT EXISTS meal_plan_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      plan_date TEXT NOT NULL,
      cycle_day INTEGER NOT NULL,
      slot TEXT NOT NULL CHECK(slot IN ('breakfast', 'lunch', 'snack', 'dinner')),
      status TEXT NOT NULL CHECK(status IN ('taken', 'skipped')),
      combo_label TEXT NOT NULL,
      dishes_json TEXT NOT NULL DEFAULT '[]',
      kcal REAL NOT NULL DEFAULT 0,
      protein_g REAL NOT NULL DEFAULT 0,
      carbs_g REAL NOT NULL DEFAULT 0,
      fat_g REAL NOT NULL DEFAULT 0,
      fiber_g REAL NOT NULL DEFAULT 0,
      food_log_id INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(account_id, plan_date, slot)
    );
    CREATE INDEX IF NOT EXISTS idx_meal_plan_logs_acc_date ON meal_plan_logs(account_id, plan_date);
  `);

  // Backfill unique_id for any existing users missing one
  const missingIds = db.prepare('SELECT id FROM users WHERE unique_id IS NULL OR unique_id = \'\'').all() as { id: number }[];
  for (const row of missingIds) {
    const uid = allocateUniqueId();
    db.prepare('UPDATE users SET unique_id = ? WHERE id = ?').run(uid, row.id);
  }

  seedMealCatalogIfEmpty();
  seedFoodsIfEmpty();
  seedJunkIfEmpty();
  seedDemoUserIfEmpty();
  ensureDemoInfantExtras();
}

function seedMealCatalogIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM meal_catalog').get() as { c: number };
  if (countRow.c > 0) return;
  const catalogPath = path.resolve(process.cwd(), 'data', 'meal_catalog.json');
  if (!fs.existsSync(catalogPath)) return;
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as {
    fallbackDinner?: Array<Record<string, unknown>>;
    days: Array<{
      cycleDay: number;
      week: number;
      weekday: string;
      weekdayIndex: number;
      specialLabel: string | null;
      slots: Record<'breakfast' | 'lunch' | 'snack' | 'dinner', Array<Record<string, unknown>>>;
    }>;
  };
  const stmt = db.prepare(`
    INSERT INTO meal_catalog (
      cycle_day, week, weekday, weekday_index, slot, name, course, diet,
      contains_egg, highlighted, ambiguous_diet, veg_substitute, qty, unit, modifier,
      allergens_json, kcal, protein_g, carbs_g, fat_g, fiber_g, is_fallback, special_label
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const day of raw.days) {
    for (const slot of ['breakfast', 'lunch', 'snack', 'dinner'] as const) {
      let items = day.slots[slot] ?? [];
      let isFallback = 0;
      if (slot === 'dinner' && items.length === 0 && raw.fallbackDinner?.length) {
        items = raw.fallbackDinner;
        isFallback = 1;
      }
      for (const d of items) {
        stmt.run(
          day.cycleDay,
          day.week,
          day.weekday,
          day.weekdayIndex,
          slot,
          String(d.name || ''),
          String(d.course || 'main'),
          String(d.diet || 'veg'),
          d.containsEgg ? 1 : 0,
          d.highlighted ? 1 : 0,
          d.ambiguousDiet ? 1 : 0,
          d.vegSubstitute ? 1 : 0,
          typeof d.qty === 'number' ? d.qty : null,
          typeof d.unit === 'string' ? d.unit : null,
          typeof d.modifier === 'string' ? d.modifier : null,
          JSON.stringify(Array.isArray(d.allergens) ? d.allergens : []),
          Number(d.kcal || 0),
          Number(d.protein_g || 0),
          Number(d.carbs_g || 0),
          Number(d.fat_g || 0),
          Number(d.fiber_g || 0),
          isFallback,
          day.specialLabel
        );
      }
    }
  }
}

function seedFoodsIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM food_items').get() as { c: number };
  if (countRow.c >= FOOD_SEED.length) return;
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO food_items (
      slug, name, category, cuisine, diet_type, serving_label, serving_grams, density_g_per_ml,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg,
      iron_mg, calcium_mg, vitamin_c_mg, folate_mcg, vitamin_d_mcg, glycemic_index,
      allergens_json, meal_slots_json, suitable_for_json, translations_json, source, needs_verification
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DEMO_IFCT_SEED', 1)
  `);
  for (const f of FOOD_SEED) {
    const tr: Record<string, string> = {};
    if (f.hi) tr.hi = f.hi;
    if (f.kn) tr.kn = f.kn;
    if (f.te) tr.te = f.te;
    if (f.ta) tr.ta = f.ta;
    if (f.ur) tr.ur = f.ur;
    stmt.run(
      f.slug, f.name, f.category, f.cuisine, f.dietType, f.servingLabel, f.servingGrams, f.densityGPerMl,
      f.kcal, f.protein, f.carbs, f.fat, f.fibre, f.sugar, f.sodium,
      f.iron, f.calcium, f.vitC, f.folate, f.vitD, f.gi,
      JSON.stringify(f.allergens), JSON.stringify(f.slots), JSON.stringify(f.suitableFor), JSON.stringify(tr)
    );
  }
}

function seedJunkIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM junk_food_items').get() as { c: number };
  if (countRow.c >= JUNK_SEED.length) return;
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO junk_food_items (
      slug, name, category, serving_description, serving_grams,
      calories_kcal, protein_g, carbs_g, fat_g, sugar_g, sodium_mg, fibre_g,
      alternatives_json, portion_tip, source, needs_verification
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DEMO_PREDEFINED_SEED', 1)
  `);
  for (const j of JUNK_SEED) {
    stmt.run(
      j.slug, j.name, j.category, j.servingDescription, j.servingGrams,
      j.kcal, j.protein, j.carbs, j.fat, j.sugar, j.sodium, j.fibre,
      JSON.stringify(j.alternatives), j.portionTip
    );
  }
}

function dateOffsetIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function getAllFoods(): FoodItem[] {
  const rows = db.prepare('SELECT * FROM food_items ORDER BY name ASC').all() as Record<string, unknown>[];
  return rows.map(mapFoodRow);
}

export function mapFoodRow(r: Record<string, unknown>): FoodItem {
  return {
    id: Number(r.id),
    slug: String(r.slug),
    name: String(r.name),
    category: String(r.category),
    cuisine: String(r.cuisine),
    dietType: r.diet_type as FoodItem['dietType'],
    servingLabel: String(r.serving_label),
    servingGrams: Number(r.serving_grams),
    densityGPerMl: Number(r.density_g_per_ml),
    caloriesKcal: Number(r.calories_kcal),
    proteinG: Number(r.protein_g),
    carbsG: Number(r.carbs_g),
    fatG: Number(r.fat_g),
    fibreG: Number(r.fibre_g),
    sugarG: Number(r.sugar_g),
    sodiumMg: Number(r.sodium_mg),
    ironMg: Number(r.iron_mg),
    calciumMg: Number(r.calcium_mg),
    vitaminCMg: Number(r.vitamin_c_mg),
    folateMcg: Number(r.folate_mcg),
    vitaminDMcg: Number(r.vitamin_d_mcg),
    glycemicIndex: Number(r.glycemic_index),
    allergens: JSON.parse(String(r.allergens_json || '[]')),
    mealSlots: JSON.parse(String(r.meal_slots_json || '[]')),
    suitableFor: JSON.parse(String(r.suitable_for_json || '["general"]')),
    translations: JSON.parse(String(r.translations_json || '{}')),
    source: String(r.source),
    needsVerification: Boolean(r.needs_verification),
  };
}

export function mapJunkRow(r: Record<string, unknown>): JunkFoodItem {
  return {
    id: Number(r.id),
    slug: String(r.slug),
    name: String(r.name),
    category: String(r.category),
    servingDescription: String(r.serving_description),
    servingGrams: Number(r.serving_grams),
    caloriesKcal: Number(r.calories_kcal),
    proteinG: Number(r.protein_g),
    carbsG: Number(r.carbs_g),
    fatG: Number(r.fat_g),
    sugarG: Number(r.sugar_g),
    sodiumMg: Number(r.sodium_mg),
    fibreG: Number(r.fibre_g),
    alternativeSlugs: JSON.parse(String(r.alternatives_json || '[]')),
    portionTip: String(r.portion_tip),
    source: String(r.source),
    needsVerification: Boolean(r.needs_verification),
  };
}

export function getProfileByAccount(accountId: number): UserProfile | null {
  const r = db.prepare('SELECT * FROM user_profiles WHERE account_id = ?').get(accountId) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    accountId: Number(r.account_id),
    fullName: String(r.full_name),
    dateOfBirth: r.date_of_birth ? String(r.date_of_birth) : null,
    sex: (r.sex as UserProfile['sex']) || 'male',
    mobile: String(r.mobile || ''),
    emergencyContactName: String(r.emergency_contact_name || ''),
    emergencyContactPhone: String(r.emergency_contact_phone || ''),
    preferredLanguage: (r.preferred_language as UserProfile['preferredLanguage']) || 'en',
    heightCm: r.height_cm !== null ? Number(r.height_cm) : null,
    weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
    targetWeightKg: r.target_weight_kg !== null ? Number(r.target_weight_kg) : null,
    activityLevel: (r.activity_level as UserProfile['activityLevel']) || 'moderate',
    bloodPressure: String(r.blood_pressure || ''),
    bloodGlucoseMgDl: r.blood_glucose_mg_dl !== null ? Number(r.blood_glucose_mg_dl) : null,
    diabetesStatus: (r.diabetes_status as UserProfile['diabetesStatus']) || 'none',
    conditions: JSON.parse(String(r.conditions_json || '[]')),
    allergies: JSON.parse(String(r.allergies_json || '[]')),
    intolerances: JSON.parse(String(r.intolerances_json || '[]')),
    dietaryPreference: (r.dietary_preference as UserProfile['dietaryPreference']) || 'vegetarian',
    restrictions: JSON.parse(String(r.restrictions_json || '[]')),
    medications: String(r.medications || ''),
    sleepHours: Number(r.sleep_hours ?? 7.5),
    waterTargetMl: Number(r.water_target_ml ?? 2400),
    fitnessGoal: (r.fitness_goal as UserProfile['fitnessGoal']) || 'balanced',
    foodPreferences: String(r.food_preferences || ''),
    updatedAt: String(r.updated_at),
  };
}

export function getAccountSummary(accountId: number): AccountSummary | null {
  const r = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    id: Number(r.id),
    userId: Number(r.user_id),
    accountType: r.account_type as AccountType,
    displayName: String(r.display_name),
    onboardingCompleted: Boolean(r.onboarding_completed),
    isDemo: Boolean(r.is_demo),
    createdAt: String(r.created_at),
  };
}

export function logFoodFromSeed(accountId: number, slug: string, grams: number, slot: string, loggedAt: string, tag: string = 'meal') {
  const food = db.prepare('SELECT * FROM food_items WHERE slug = ?').get(slug) as Record<string, unknown> | undefined;
  if (!food) return;
  const f = grams / 100;
  db.prepare(`
    INSERT INTO food_logs (
      account_id, food_id, food_name, meal_slot, grams,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg,
      iron_mg, calcium_mg, vitamin_c_mg, folate_mcg, vitamin_d_mcg, tag, source, is_estimate, logged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DEMO_IFCT_SEED', 1, ?)
  `).run(
    accountId, Number(food.id), String(food.name), slot, grams,
    Math.round(Number(food.calories_kcal) * f),
    Number((Number(food.protein_g) * f).toFixed(1)),
    Number((Number(food.carbs_g) * f).toFixed(1)),
    Number((Number(food.fat_g) * f).toFixed(1)),
    Number((Number(food.fibre_g) * f).toFixed(1)),
    Number((Number(food.sugar_g) * f).toFixed(1)),
    Math.round(Number(food.sodium_mg) * f),
    Number((Number(food.iron_mg) * f).toFixed(2)),
    Math.round(Number(food.calcium_mg) * f),
    Number((Number(food.vitamin_c_mg) * f).toFixed(1)),
    Math.round(Number(food.folate_mcg) * f),
    Number((Number(food.vitamin_d_mcg) * f).toFixed(2)),
    tag, loggedAt
  );
}

export function getVerifiedLabsForAccount(accountId: number): { name: string; value: number; unit: string; status: string; referenceRange: string }[] {
  return db
    .prepare(
      'SELECT name, value, unit, status, reference_range as referenceRange FROM extracted_health_parameters WHERE account_id = ? AND verified = 1 ORDER BY id DESC LIMIT 20'
    )
    .all(accountId) as { name: string; value: number; unit: string; status: string; referenceRange: string }[];
}

export function persistGeneratedMealPlan(accountId: number, days: number = 7, seedOffset: number = 0) {
  const acc = getAccountSummary(accountId);
  const profile = getProfileByAccount(accountId);
  if (!acc || !profile) return;
  let trimester = 2;
  if (acc.accountType === 'PREGNANCY') {
    const pp = db.prepare('SELECT lmp_date FROM pregnancy_profiles WHERE account_id = ?').get(accountId) as { lmp_date: string } | undefined;
    if (pp) trimester = calculateTrimester(pp.lmp_date).trimester;
  }
  const targets = calculateNutritionTargets(profile, acc.accountType, trimester);
  const foods = getAllFoods();
  const verifiedLabs = getVerifiedLabsForAccount(accountId);
  const plan = generateMealPlan(foods, profile, targets, acc.accountType, days, seedOffset, verifiedLabs);
  const today = new Date().toISOString().slice(0, 10);

  db.prepare('DELETE FROM meal_plans WHERE account_id = ?').run(accountId);
  const ins = db.prepare(`
    INSERT INTO meal_plans (
      account_id, plan_date, day_of_week, meal_slot, food_id, food_name, serving_label, grams,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, glycemic_index,
      allergen_safe, diabetes_aware, high_fibre, score, ranking_mode, shap_json, eaten
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);
  for (const item of plan.items) {
    const d = new Date();
    d.setDate(d.getDate() + item.dayOfWeek);
    ins.run(
      accountId, d.toISOString().slice(0, 10) || today, item.dayOfWeek, item.mealSlot, item.foodId,
      item.foodName, item.servingLabel, item.grams, item.caloriesKcal, item.proteinG, item.carbsG,
      item.fatG, item.fibreG, item.glycemicIndex, item.allergenSafe ? 1 : 0, item.diabetesAware ? 1 : 0,
      item.highFibre ? 1 : 0, item.score, item.rankingMode, JSON.stringify(item.shapFactors)
    );
  }
}

function seedDemoUserIfEmpty() {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@nutricare.ai') as { id: number } | undefined;
  if (existing) return;

  const userInfo = db.prepare(`
    INSERT INTO users (email, full_name, unique_id, password_hash, email_verified, is_demo)
    VALUES ('demo@nutricare.ai', 'Aarav Sharma', ?, ?, 1, 1)
  `).run(allocateUniqueId(), hashPassword('Demo@1234'));
  const userId = Number(userInfo.lastInsertRowid);

  db.prepare('INSERT INTO user_settings (user_id, theme, language) VALUES (?, ?, ?)').run(userId, 'light', 'en');

  // 1. GENERAL Account (Aarav Sharma)
  const genId = Number(db.prepare(`
    INSERT INTO accounts (user_id, account_type, display_name, onboarding_completed, is_demo)
    VALUES (?, 'GENERAL', 'Aarav Sharma', 1, 1)
  `).run(userId).lastInsertRowid);
  db.prepare(`
    INSERT INTO user_profiles (
      account_id, full_name, date_of_birth, sex, mobile, emergency_contact_name, emergency_contact_phone,
      preferred_language, height_cm, weight_kg, target_weight_kg, activity_level, blood_pressure,
      blood_glucose_mg_dl, diabetes_status, conditions_json, allergies_json, intolerances_json,
      dietary_preference, restrictions_json, medications, sleep_hours, water_target_ml, fitness_goal, food_preferences
    ) VALUES (?, 'Aarav Sharma', '1997-08-14', 'male', '+91 98450 11223', 'Priya Sharma', '+91 98450 44556',
      'en', 174, 72.5, 69, 'moderate', '118/78', 94, 'prediabetes', '["mild_insulin_resistance"]', '["peanuts"]',
      '[]', 'vegetarian', '[]', '', 7.5, 2500, 'diabetes_aware', 'South & North Indian home-cooked meals')
  `).run(genId);

  // Seed 10 days of food + hydration + weight logs for GENERAL
  const dailyMenus: [string, number, string][][] = [
    [['idli-steamed', 110, 'breakfast'], ['sambar-veg', 180, 'breakfast'], ['guava-fresh', 110, 'mid_morning'], ['dal-palak', 200, 'lunch'], ['roti-wheat', 100, 'lunch'], ['curd-plain', 120, 'lunch'], ['makhana-roasted', 30, 'evening_snack'], ['paneer-tikka', 130, 'dinner'], ['kachumber-salad', 120, 'dinner']],
    [['pesarattu', 140, 'breakfast'], ['sambar-veg', 160, 'breakfast'], ['pomegranate', 120, 'mid_morning'], ['rajma-curry', 190, 'lunch'], ['brown-rice', 150, 'lunch'], ['roasted-chana', 35, 'evening_snack'], ['moong-chilla', 140, 'dinner']],
    [['oats-masala', 220, 'breakfast'], ['apple-fresh', 150, 'mid_morning'], ['palak-paneer', 180, 'lunch'], ['jowar-roti', 80, 'lunch'], ['buttermilk-chaas', 200, 'lunch'], ['sprouts-salad-moong', 140, 'evening_snack'], ['khichdi-moong', 240, 'dinner']],
    [['ragi-idli', 120, 'breakfast'], ['sambar-veg', 180, 'breakfast'], ['almonds-soaked', 20, 'mid_morning'], ['chana-masala', 190, 'lunch'], ['roti-wheat', 95, 'lunch'], ['curd-plain', 130, 'lunch'], ['orange-fresh', 130, 'evening_snack'], ['tofu-curry', 190, 'dinner']],
    [['moong-chilla', 140, 'breakfast'], ['banana-ripe', 118, 'mid_morning'], ['dal-tadka', 190, 'lunch'], ['brown-rice', 150, 'lunch'], ['bhindi-masala', 130, 'lunch'], ['makhana-roasted', 30, 'evening_snack'], ['paneer-bhurji', 140, 'dinner']],
    [['daliya-veg', 220, 'breakfast'], ['kiwi-fresh', 140, 'mid_morning'], ['lobia-curry', 190, 'lunch'], ['roti-wheat', 95, 'lunch'], ['raita-cucumber', 120, 'lunch'], ['kala-chana-chaat', 150, 'evening_snack'], ['soup-spinach', 220, 'dinner'], ['besan-chilla', 130, 'dinner']],
    [['idli-steamed', 110, 'breakfast'], ['sambar-veg', 180, 'breakfast'], ['guava-fresh', 110, 'mid_morning'], ['dal-palak', 210, 'lunch'], ['roti-wheat', 100, 'lunch'], ['curd-plain', 120, 'lunch'], ['sprouts-bhel', 140, 'evening_snack'], ['khichdi-foxtail', 220, 'dinner']],
    [['pesarattu', 140, 'breakfast'], ['amla-fresh', 50, 'mid_morning'], ['soya-chunk-curry', 180, 'lunch'], ['brown-rice', 150, 'lunch'], ['kachumber-salad', 120, 'lunch'], ['roasted-chana', 35, 'evening_snack'], ['dal-masoor', 180, 'dinner'], ['jowar-roti', 70, 'dinner']],
    [['oats-masala', 220, 'breakfast'], ['pomegranate', 120, 'mid_morning'], ['palak-paneer', 180, 'lunch'], ['roti-wheat', 95, 'lunch'], ['buttermilk-chaas', 200, 'mid_morning'], ['corn-salad', 140, 'evening_snack'], ['moong-soup-clear', 220, 'dinner'], ['paneer-tikka', 120, 'dinner']],
    [['idli-steamed', 110, 'breakfast'], ['sambar-veg', 160, 'breakfast'], ['guava-fresh', 110, 'mid_morning'], ['dal-palak', 190, 'lunch'], ['roti-wheat', 85, 'lunch'], ['kachumber-salad', 120, 'lunch']],
  ];

  for (let i = 0; i < 10; i++) {
    const daysAgo = 9 - i;
    const dStr = dateOffsetIso(daysAgo);
    const items = dailyMenus[i];
    for (const [slug, grams, slot] of items) {
      logFoodFromSeed(genId, slug, grams, slot, `${dStr} 12:30:00`);
    }
    const waterAmt = daysAgo === 0 ? 1650 : 1950 + (i % 4) * 200;
    db.prepare('INSERT INTO hydration_logs (account_id, amount_ml, logged_at) VALUES (?, ?, ?)').run(genId, waterAmt, `${dStr} 14:00:00`);
    db.prepare('INSERT INTO weight_history (account_id, weight_kg, recorded_date) VALUES (?, ?, ?)').run(genId, Number((73.2 - i * 0.08).toFixed(1)), dStr);
  }

  // Sample junk log in the last week
  const samosa = db.prepare('SELECT * FROM junk_food_items WHERE slug = ?').get('samosa-potato') as Record<string, unknown>;
  if (samosa) {
    db.prepare(`
      INSERT INTO food_logs (account_id, junk_food_id, food_name, meal_slot, grams, calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg, tag, source, is_estimate, logged_at)
      VALUES (?, ?, ?, 'junk', 75, 195, 3.1, 23, 10, 1.7, 1.6, 270, 'junk', 'DEMO_PREDEFINED_SEED', 1, ?)
    `).run(genId, Number(samosa.id), 'Aloo Samosa (0.5×)', `${dateOffsetIso(2)} 17:30:00`);
  }

  // Last scan demo
  const paneert = db.prepare('SELECT id, name FROM food_items WHERE slug = ?').get('paneer-tikka') as { id: number; name: string } | undefined;
  if (paneert) {
    db.prepare(`
      INSERT INTO food_scans (account_id, food_id, food_name, confidence, portion_grams, calories_kcal, method, created_at)
      VALUES (?, ?, ?, 0.91, 150, 336, 'demo_classifier_preview', ?)
    `).run(genId, paneert.id, paneert.name, `${dateOffsetIso(0)} 08:45:00`);
  }

  // Verified health report for GENERAL
  const rep1 = Number(db.prepare(`
    INSERT INTO health_reports (account_id, filename, storage_name, mime_type, category, report_date, verified, ocr_method)
    VALUES (?, 'Demo_Metabolic_Panel.pdf', 'demo-report-1.txt', 'application/pdf', 'Metabolic Panel', ?, 1, 'demo_seeded')
  `).run(genId, dateOffsetIso(14)).lastInsertRowid);
  const labRows: [string, number, string, number, number, string, string][] = [
    ['Fasting Glucose', 102, 'mg/dL', 70, 99, '70–99 mg/dL', 'Above'],
    ['HbA1c', 5.8, '%', 4.0, 5.6, '4.0–5.6 %', 'Above'],
    ['Haemoglobin', 14.2, 'g/dL', 13.5, 17.5, '13.5–17.5 g/dL', 'Within'],
    ['Vitamin D (25-OH)', 24, 'ng/mL', 30, 100, '30–100 ng/mL', 'Below'],
    ['LDL Cholesterol', 96, 'mg/dL', 0, 100, '< 100 mg/dL', 'Within'],
  ];
  for (const [n, v, u, mn, mx, rr, st] of labRows) {
    db.prepare(`
      INSERT INTO extracted_health_parameters (report_id, account_id, name, value, unit, ref_min, ref_max, reference_range, status, verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(rep1, genId, n, v, u, mn, mx, rr, st);
  }
  const rep2 = Number(db.prepare(`
    INSERT INTO health_reports (account_id, filename, storage_name, mime_type, category, report_date, verified, ocr_method)
    VALUES (?, 'Demo_Baseline_Labs.pdf', 'demo-report-2.txt', 'application/pdf', 'Metabolic Panel', ?, 1, 'demo_seeded')
  `).run(genId, dateOffsetIso(90)).lastInsertRowid);
  db.prepare(`INSERT INTO extracted_health_parameters (report_id, account_id, name, value, unit, ref_min, ref_max, reference_range, status, verified) VALUES (?, ?, 'Fasting Glucose', 108, 'mg/dL', 70, 99, '70–99 mg/dL', 'Above', 1)`).run(rep2, genId);
  db.prepare(`INSERT INTO extracted_health_parameters (report_id, account_id, name, value, unit, ref_min, ref_max, reference_range, status, verified) VALUES (?, ?, 'HbA1c', 6.0, '%', 4.0, 5.6, '4.0–5.6 %', 'Above', 1)`).run(rep2, genId);

  persistGeneratedMealPlan(genId, 7, 0);

  // Notifications & Coach greeting
  db.prepare(`
    INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
    VALUES (?, 'hydration', 'notif.water_reminder', '{"pct":66}', 'Hydration check-in', 'You are at 66% of your daily water goal. Log a glass of water to stay on track.', 0, 0)
  `).run(genId);
  db.prepare(`
    INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
    VALUES (?, 'report', 'notif.report_verified', '{"name":"Demo_Metabolic_Panel.pdf"}', 'Lab report verified', 'Your verified HbA1c and Vitamin D values now inform your low-GI meal rules.', 1, 0)
  `).run(genId);
  db.prepare(`
    INSERT INTO ai_conversations (account_id, role, content, language, sources_json, mode)
    VALUES (?, 'assistant', 'Hi Aarav! I have your active health profile, today''s food logs, and verified demo lab values loaded. Ask me about your remaining calories, allergy-safe Indian swaps, or a low-GI breakfast idea.', 'en', '["profile","food_logs","health_reports"]', 'grounded_welcome')
  `).run(genId);

  // 2. PREGNANCY Account (Meera Sharma)
  const pregId = Number(db.prepare(`
    INSERT INTO accounts (user_id, account_type, display_name, onboarding_completed, is_demo)
    VALUES (?, 'PREGNANCY', 'Meera Sharma', 1, 1)
  `).run(userId).lastInsertRowid);
  db.prepare(`
    INSERT INTO user_profiles (
      account_id, full_name, date_of_birth, sex, mobile, preferred_language,
      height_cm, weight_kg, activity_level, diabetes_status, conditions_json, allergies_json,
      dietary_preference, water_target_ml, fitness_goal
    ) VALUES (?, 'Meera Sharma', '1996-04-22', 'female', '+91 98450 22334', 'en',
      161, 63.5, 'light', 'none', '["mild_anaemia"]', '[]', 'vegetarian', 2600, 'balanced')
  `).run(pregId);
  const lmp = dateOffsetIso(145);
  const dueDateObj = new Date(new Date(lmp).getTime() + 280 * 86400000);
  db.prepare(`
    INSERT INTO pregnancy_profiles (account_id, pre_pregnancy_weight_kg, current_weight_kg, lmp_date, due_date, multiple_pregnancy, supplements, doctor_name, notes)
    VALUES (?, 58.0, 63.5, ?, ?, 0, 'Folic Acid 400 mcg, Iron + Vitamin C, Calcium 500 mg', 'Dr. Kavita Rao (demo)', 'Trimester 2 demo profile — educational only.')
  `).run(pregId, lmp, dueDateObj.toISOString().slice(0, 10));
  logFoodFromSeed(pregId, 'ragi-idli', 110, 'breakfast', `${dateOffsetIso(0)} 08:30:00`);
  logFoodFromSeed(pregId, 'dal-palak', 200, 'lunch', `${dateOffsetIso(0)} 13:00:00`);
  logFoodFromSeed(pregId, 'roti-wheat', 85, 'lunch', `${dateOffsetIso(0)} 13:00:00`);
  logFoodFromSeed(pregId, 'pomegranate', 120, 'mid_morning', `${dateOffsetIso(0)} 11:00:00`);
  logFoodFromSeed(pregId, 'curd-plain', 150, 'evening_snack', `${dateOffsetIso(0)} 16:30:00`);
  db.prepare('INSERT INTO hydration_logs (account_id, amount_ml, logged_at) VALUES (?, 1900, ?)').run(pregId, `${dateOffsetIso(0)} 15:00:00`);
  persistGeneratedMealPlan(pregId, 7, 1);

  // 3. INFANT Account (Rohan Sharma — 7 months)
  const infId = Number(db.prepare(`
    INSERT INTO accounts (user_id, account_type, display_name, onboarding_completed, is_demo)
    VALUES (?, 'INFANT', 'Rohan Sharma (Infant)', 1, 1)
  `).run(userId).lastInsertRowid);
  const infDob = dateOffsetIso(212);
  db.prepare(`
    INSERT INTO user_profiles (
      account_id, full_name, date_of_birth, sex, preferred_language, dietary_preference, fitness_goal
    ) VALUES (?, 'Rohan Sharma', ?, 'male', 'en', 'vegetarian', 'balanced')
  `).run(infId, infDob);
  db.prepare(`
    INSERT INTO infant_profiles (account_id, guardian_name, guardian_consent, infant_name, date_of_birth, sex, birth_weight_kg, birth_length_cm, is_preterm, feeding_type, family_allergies_json)
    VALUES (?, 'Aarav & Meera Sharma', 1, 'Rohan Sharma', ?, 'male', 3.2, 49.8, 0, 'mixed', '["peanuts"]')
  `).run(infId, infDob);
  for (let d = 6; d >= 0; d--) {
    const dt = dateOffsetIso(d);
    db.prepare('INSERT INTO feeding_logs (account_id, feed_type, volume_ml, solid_food, notes, logged_at) VALUES (?, ?, ?, ?, ?, ?)').run(infId, 'breast_milk', 140, '', 'Morning feed', `${dt} 07:30:00`);
    db.prepare('INSERT INTO feeding_logs (account_id, feed_type, volume_ml, solid_food, notes, logged_at) VALUES (?, ?, ?, ?, ?, ?)').run(infId, 'solid', 60, 'Smooth Ragi Porridge (no salt/sugar)', 'Mid-morning', `${dt} 10:30:00`);
    db.prepare('INSERT INTO feeding_logs (account_id, feed_type, volume_ml, solid_food, notes, logged_at) VALUES (?, ?, ?, ?, ?, ?)').run(infId, 'formula', 150, '', 'Afternoon feed', `${dt} 14:00:00`);
    db.prepare('INSERT INTO feeding_logs (account_id, feed_type, volume_ml, solid_food, notes, logged_at) VALUES (?, ?, ?, ?, ?, ?)').run(infId, 'breast_milk', 160, '', 'Evening feed', `${dt} 19:00:00`);
  }
  const growthPts: [number, number, number, string][] = [
    [0, 3.2, 49.8, dateOffsetIso(212)],
    [2, 5.5, 58.2, dateOffsetIso(152)],
    [4, 6.9, 63.6, dateOffsetIso(92)],
    [6, 7.8, 67.4, dateOffsetIso(32)],
    [7, 8.2, 69.0, dateOffsetIso(2)],
  ];
  for (const [m, w, l, dt] of growthPts) {
    db.prepare('INSERT INTO growth_records (account_id, age_months, weight_kg, length_cm, recorded_date) VALUES (?, ?, ?, ?, ?)').run(infId, m, w, l, dt);
  }

  // 4. SENIOR Account (Ramesh Sharma — 68 yrs)
  const senId = Number(db.prepare(`
    INSERT INTO accounts (user_id, account_type, display_name, onboarding_completed, is_demo)
    VALUES (?, 'SENIOR', 'Ramesh Sharma (Senior)', 1, 1)
  `).run(userId).lastInsertRowid);
  db.prepare(`
    INSERT INTO user_profiles (
      account_id, full_name, date_of_birth, sex, mobile, emergency_contact_name, emergency_contact_phone,
      preferred_language, height_cm, weight_kg, activity_level, blood_pressure,
      conditions_json, allergies_json, dietary_preference, water_target_ml, fitness_goal
    ) VALUES (?, 'Ramesh Sharma', '1958-03-10', 'male', '+91 98450 55667', 'Aarav Sharma', '+91 98450 11223',
      'en', 168, 66, 'light', '132/82', '["hypertension","low_vitamin_d"]', '[]', 'vegetarian', 2000, 'balanced')
  `).run(senId);
  db.prepare(`
    INSERT INTO senior_care_profiles (account_id, mobility, chewing_difficulty, appetite, caregiver_name, caregiver_phone, notes)
    VALUES (?, 'assisted_walk', 'mild', 'moderate', 'Aarav Sharma', '+91 98450 11223', 'Soft, warm, low-sodium easy-to-digest meals.')
  `).run(senId);
  for (let d = 6; d >= 0; d--) {
    const dt = dateOffsetIso(d);
    logFoodFromSeed(senId, 'soft-daliya-milk', 220, 'breakfast', `${dt} 08:30:00`);
    logFoodFromSeed(senId, 'veg-khichdi-senior', 230, 'lunch', `${dt} 13:00:00`);
    logFoodFromSeed(senId, 'flax-curd-bowl', 140, 'evening_snack', `${dt} 16:30:00`);
    logFoodFromSeed(senId, 'senior-protein-soup', 220, 'dinner', `${dt} 19:30:00`);
    db.prepare('INSERT INTO hydration_logs (account_id, amount_ml, logged_at) VALUES (?, ?, ?)').run(senId, 1350 + (d % 3) * 180, `${dt} 15:00:00`);
  }
  persistGeneratedMealPlan(senId, 7, 2);
}

function ensureDemoInfantExtras() {
  const demoInfant = db
    .prepare("SELECT id FROM accounts WHERE is_demo = 1 AND account_type = 'INFANT' LIMIT 1")
    .get() as { id: number } | undefined;
  if (!demoInfant) return;
  const infId = demoInfant.id;
  const infProfile = db
    .prepare('SELECT date_of_birth FROM infant_profiles WHERE account_id = ?')
    .get(infId) as { date_of_birth: string } | undefined;
  const dobMs = infProfile ? new Date(infProfile.date_of_birth).getTime() : Date.now() - 212 * 86400000;
  const addDays = (days: number) => new Date(dobMs + days * 86400000).toISOString().slice(0, 10);

  const vacCount = (db.prepare('SELECT COUNT(*) as c FROM infant_vaccines WHERE account_id = ?').get(infId) as { c: number }).c;
  if (vacCount === 0) {
    const schedule: [string, number, number, string, string | null, string][] = [
      ['BCG, OPV-0 & Hep-B (Birth)', 0, 0, 'completed', addDays(1), 'Given at birth hospital'],
      ['DTaP / Pentavalent-1, OPV-1, Rotavirus-1', 6, 42, 'completed', addDays(44), 'No fever reaction'],
      ['DTaP / Pentavalent-2, Rotavirus-2', 10, 70, 'completed', addDays(72), 'Completed on schedule'],
      ['DTaP / Pentavalent-3, IPV-2, Rotavirus-3', 14, 98, 'completed', addDays(101), 'Pediatrician checked growth'],
      ['Influenza (Flu) Dose 1', 26, 182, 'due', null, 'Schedule visit within 2 weeks'],
      ['MMR-1 / Measles-Rubella', 39, 273, 'upcoming', null, 'At 9 months checkup'],
    ];
    const insVac = db.prepare(`
      INSERT INTO infant_vaccines (account_id, vaccine_name, age_due_weeks, due_date, completed_date, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const [name, weeks, offsetDays, status, doneDate, notes] of schedule) {
      insVac.run(infId, name, weeks, addDays(offsetDays), doneDate, status, notes);
    }

    const notifExists = db
      .prepare("SELECT id FROM notifications WHERE account_id = ? AND template_key = 'notif.vaccine_due'")
      .get(infId);
    if (!notifExists) {
      db.prepare(`
        INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
        VALUES (?, 'vaccine', 'notif.vaccine_due', '{"name":"Influenza (Flu) Dose 1"}', 'Upcoming Vaccine Reminder', 'Influenza (Flu) Dose 1 is due for Rohan Sharma. Please confirm with your pediatrician.', 1, 0)
      `).run(infId);
    }
  }

  const sleepCount = (db.prepare('SELECT COUNT(*) as c FROM infant_sleep_logs WHERE account_id = ?').get(infId) as { c: number }).c;
  if (sleepCount === 0) {
    const hrs = [13.5, 14.0, 12.8, 13.2, 14.5, 13.6, 13.8];
    const insSleep = db.prepare('INSERT INTO infant_sleep_logs (account_id, sleep_hours, sleep_date, notes) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < 7; i++) {
      insSleep.run(infId, hrs[i], dateOffsetIso(6 - i), i === 6 ? 'Steady overnight sleep + 2 naps' : '2–3 daytime naps');
    }
  }
}

export function auditLog(userId: number | null, accountId: number | null, action: string) {
  db.prepare('INSERT INTO audit_logs (user_id, account_id, action) VALUES (?, ?, ?)').run(userId, accountId, action);
}
