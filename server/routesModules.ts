import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { Router } from 'express';
import { z } from 'zod';
import { db, getAllFoods, getProfileByAccount, getVerifiedLabsForAccount, mapFoodRow, mapJunkRow, persistGeneratedMealPlan } from './db';
import { requireAuth, type AuthenticatedRequest } from './auth';
import { classifyFoodImageWithGemini, extractLabReportWithGemini, generateCoachReply, type JunkAnalysisGrounding } from './gemini';
import { calculateInfantAge, calculateNutritionTargets, calculateTrimester, estimatePortionGramsFromDimensions } from '../src/utils/nutrition';
import { filterHardRules } from './recommender';
import nutritionRef from '../data/nutrition_reference.json' with { type: 'json' };

export const modulesRouter = Router();

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function hasValidMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === 'application/pdf') return buf.subarray(0, 4).toString('ascii') === '%PDF';
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === 'image/jpeg' || mime === 'image/jpg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/webp') return buf.subarray(0, 4).toString('ascii') === 'RIFF';
  return false;
}

// --- FOOD SEARCH, SCAN & AR MEASUREMENTS ---
modulesRouter.get('/food/search', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const foods = getAllFoods();
  const filtered = q
    ? foods.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q) ||
          f.cuisine.toLowerCase().includes(q) ||
          Object.values(f.translations || {}).some((t) => t.toLowerCase().includes(q))
      )
    : foods;
  res.json({ foods: filtered.slice(0, 40), total: filtered.length });
});

modulesRouter.post('/food/scan', requireAuth, upload.single('image'), async (req: AuthenticatedRequest, res) => {
  const catalog = getAllFoods();
  let base64 = '';
  let mime = 'image/jpeg';

  if (req.file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(req.file.mimetype) || !hasValidMagicBytes(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({ error: { code: 'INVALID_IMAGE', message: 'Upload a valid JPG, PNG, or WebP food photo.' } });
    }
    base64 = req.file.buffer.toString('base64');
    mime = req.file.mimetype;
  } else if (typeof req.body?.imageBase64 === 'string' && req.body.imageBase64.length > 32) {
    const raw = req.body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
    base64 = raw;
    mime = typeof req.body.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';
  } else {
    return res.status(400).json({ error: { code: 'NO_IMAGE', message: 'Provide a food photo to scan.' } });
  }

  const scanRes = await classifyFoodImageWithGemini(base64, mime, catalog);
  const junkRows = (db.prepare('SELECT * FROM junk_food_items').all() as Record<string, unknown>[]).map(mapJunkRow);
  const findMatchingJunk = (name: string, slug: string) => {
    const lowName = name.toLowerCase();
    const lowSlug = slug.toLowerCase();
    return junkRows.find((j) => {
      const jName = j.name.toLowerCase();
      const jSlug = j.slug.toLowerCase();
      return (
        jSlug === lowSlug ||
        jName === lowName ||
        (jName.length >= 4 && (lowName.includes(jName) || jName.includes(lowName))) ||
        jSlug.split('-').filter((w) => w.length >= 4).some((w) => lowName.includes(w))
      );
    });
  };
  const enriched = scanRes.candidates
    .map((c) => {
      const food = catalog.find((f) => f.id === c.foodId);
      if (!food) return null;
      const f = c.portionGrams / 100;
      const junkMatch = findMatchingJunk(c.name, c.slug);
      const isJunk = Boolean(
        junkMatch ||
        /junk|snack|fried|sweet|fast.?food|beverage|dessert/i.test(food.category) ||
        food.sugarG * f >= 15 ||
        food.caloriesKcal * f >= 320 && food.fatG * f >= 14
      );
      const sugarG = Number((food.sugarG * f).toFixed(1));
      const fatG = Number((food.fatG * f).toFixed(1));
      const badKcal = Math.round(sugarG * 4 + fatG * 9);
      return {
        ...c,
        caloriesKcal: Math.round(food.caloriesKcal * f),
        proteinG: Number((food.proteinG * f).toFixed(1)),
        carbsG: Number((food.carbsG * f).toFixed(1)),
        fatG,
        fibreG: Number((food.fibreG * f).toFixed(1)),
        sugarG,
        sodiumMg: Math.round(food.sodiumMg * f),
        densityGPerMl: food.densityGPerMl,
        source: food.source,
        isJunk,
        junkInfo: isJunk
          ? {
              junkId: junkMatch ? junkMatch.id : null,
              name: junkMatch ? junkMatch.name : c.name,
              sugarG: junkMatch ? junkMatch.sugarG : sugarG,
              badKcal: junkMatch ? Math.round(junkMatch.sugarG * 4 + junkMatch.fatG * 9) : badKcal,
              caloriesKcal: junkMatch ? Math.round(junkMatch.caloriesKcal) : Math.round(food.caloriesKcal * f),
              sodiumMg: junkMatch ? Math.round(junkMatch.sodiumMg) : Math.round(food.sodiumMg * f),
              portionTip: junkMatch?.portionTip || 'Consider balancing this with fibre-rich vegetables or a lighter portion.',
            }
          : null,
      };
    })
    .filter(Boolean);

  if (enriched[0]) {
    db.prepare('INSERT INTO food_scans (account_id, food_id, food_name, confidence, portion_grams, calories_kcal, method) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      req.activeAccount!.id,
      enriched[0].foodId,
      enriched[0].name,
      enriched[0].confidence,
      enriched[0].portionGrams,
      enriched[0].caloriesKcal,
      scanRes.method
    );
  }
  res.json({ method: scanRes.method, candidates: enriched, isEstimate: true });
});

modulesRouter.get('/food/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const scans = db
    .prepare('SELECT id, food_id as foodId, food_name as foodName, confidence, portion_grams as portionGrams, calories_kcal as caloriesKcal, method, created_at as createdAt FROM food_scans WHERE account_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.activeAccount!.id);
  res.json({ scans });
});

modulesRouter.get('/measurements', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT id, label, length_cm as lengthCm, width_cm as widthCm, height_cm as heightCm, estimated_grams as estimatedGrams, method, accuracy_note as accuracyNote, created_at as createdAt FROM measurement_records WHERE account_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.activeAccount!.id);
  res.json({ records: rows });
});

modulesRouter.post('/measurements', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    label: z.string().min(1).max(120),
    lengthCm: z.number().min(0.5).max(100),
    widthCm: z.number().min(0.5).max(100),
    heightCm: z.number().min(0.5).max(40).default(4),
    densityGPerMl: z.number().min(0.1).max(2.0).default(0.85),
    method: z.string().max(80).default('camera_reference_card'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid dimension values.' } });
  const estGrams = estimatePortionGramsFromDimensions(parsed.data.lengthCm, parsed.data.widthCm, parsed.data.heightCm, parsed.data.densityGPerMl);
  const accuracyNote = 'Portion estimate (±20–30%). Confirm grams before logging.';
  const info = db
    .prepare('INSERT INTO measurement_records (account_id, label, length_cm, width_cm, height_cm, estimated_grams, method, accuracy_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(req.activeAccount!.id, parsed.data.label, parsed.data.lengthCm, parsed.data.widthCm, parsed.data.heightCm, estGrams, parsed.data.method, accuracyNote);
  res.status(201).json({ id: Number(info.lastInsertRowid), estimatedGrams: estGrams, accuracyNote });
});

// --- JUNK FOOD ANALYZER (PREDEFINED DATA) ---
modulesRouter.get('/junk-food/search', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const allRows = (db.prepare('SELECT * FROM junk_food_items ORDER BY category, name').all() as Record<string, unknown>[]).map(mapJunkRow);
  const categories = [...new Set(allRows.map((r) => r.category))];
  const items = allRows.filter((item) => {
    const matchCat = !category || category === 'All' || item.category === category;
    const matchQ = !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  res.json({ items, categories });
});

modulesRouter.post('/junk-food/analyze', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    junkId: z.number().int().positive(),
    multiplier: z.number().min(0.25).max(5).optional(),
    grams: z.number().min(10).max(1500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Choose a valid item and quantity.' } });
  const row = db.prepare('SELECT * FROM junk_food_items WHERE id = ?').get(parsed.data.junkId) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Item not found.' } });

  const junk = mapJunkRow(row);
  const scale = parsed.data.grams ? parsed.data.grams / junk.servingGrams : parsed.data.multiplier ?? 1;
  const profile = getProfileByAccount(req.activeAccount!.id) || {};
  const targets = calculateNutritionTargets(profile, req.activeAccount!.accountType);

  const scaled = {
    grams: Math.round(junk.servingGrams * scale),
    caloriesKcal: Math.round(junk.caloriesKcal * scale),
    proteinG: Number((junk.proteinG * scale).toFixed(1)),
    carbsG: Number((junk.carbsG * scale).toFixed(1)),
    fatG: Number((junk.fatG * scale).toFixed(1)),
    sugarG: Number((junk.sugarG * scale).toFixed(1)),
    sodiumMg: Math.round(junk.sodiumMg * scale),
    fibreG: Number((junk.fibreG * scale).toFixed(1)),
  };

  const mappedAlts = junk.alternativeSlugs
    .map((slug) => {
      const fRow = db.prepare('SELECT * FROM food_items WHERE slug = ?').get(slug) as Record<string, unknown> | undefined;
      if (!fRow) return null;
      const food = mapFoodRow(fRow);
      const ff = food.servingGrams / 100;
      const altCalories = Math.round(food.caloriesKcal * ff);
      if (altCalories >= scaled.caloriesKcal) return null;
      return {
        id: food.id,
        name: food.name,
        servingLabel: food.servingLabel,
        caloriesKcal: altCalories,
        proteinG: Number((food.proteinG * ff).toFixed(1)),
        fibreG: Number((food.fibreG * ff).toFixed(1)),
        caloriesSaved: scaled.caloriesKcal - altCalories,
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .sort((a, b) => b.caloriesSaved - a.caloriesSaved);

  const alternatives = mappedAlts.length >= 2
    ? mappedAlts.slice(0, 3)
    : (() => {
        const seen = new Set(mappedAlts.map((a) => a.id));
        const extraRows = db
          .prepare('SELECT * FROM food_items WHERE calories_kcal > 0 ORDER BY fibre_g DESC, protein_g DESC LIMIT 40')
          .all() as Record<string, unknown>[];
        for (const fRow of extraRows) {
          if (mappedAlts.length >= 3) break;
          const food = mapFoodRow(fRow);
          if (seen.has(food.id)) continue;
          const ff = food.servingGrams / 100;
          const altCalories = Math.round(food.caloriesKcal * ff);
          if (altCalories >= scaled.caloriesKcal - 20) continue;
          seen.add(food.id);
          mappedAlts.push({
            id: food.id,
            name: food.name,
            servingLabel: food.servingLabel,
            caloriesKcal: altCalories,
            proteinG: Number((food.proteinG * ff).toFixed(1)),
            fibreG: Number((food.fibreG * ff).toFixed(1)),
            caloriesSaved: scaled.caloriesKcal - altCalories,
          });
        }
        return mappedAlts.sort((a, b) => b.caloriesSaved - a.caloriesSaved).slice(0, 3);
      })();

  res.json({
    item: junk,
    scaled,
    dailyImpact: {
      caloriePct: Math.round((scaled.caloriesKcal / Math.max(1, targets.calorieTarget)) * 100),
      sugarPct: Math.round((scaled.sugarG / Math.max(1, targets.sugarLimitG)) * 100),
      sodiumPct: Math.round((scaled.sodiumMg / Math.max(1, targets.sodiumLimitMg)) * 100),
      targetCalories: targets.calorieTarget,
    },
    alternatives,
  });
});

modulesRouter.post('/junk-food/log', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    junkId: z.number().int().positive(),
    multiplier: z.number().min(0.25).max(5).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid junk food log.' } });
  const row = db.prepare('SELECT * FROM junk_food_items WHERE id = ?').get(parsed.data.junkId) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Item not found.' } });
  const junk = mapJunkRow(row);
  const s = parsed.data.multiplier;
  db.prepare(`
    INSERT INTO food_logs (
      account_id, junk_food_id, food_name, meal_slot, grams,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg, tag, source, is_estimate
    ) VALUES (?, ?, ?, 'junk', ?, ?, ?, ?, ?, ?, ?, ?, 'junk', 'DEMO_PREDEFINED_SEED', 1)
  `).run(
    req.activeAccount!.id, junk.id, `${junk.name} (${s}×)`, Math.round(junk.servingGrams * s),
    Math.round(junk.caloriesKcal * s), Number((junk.proteinG * s).toFixed(1)),
    Number((junk.carbsG * s).toFixed(1)), Number((junk.fatG * s).toFixed(1)),
    Number((junk.fibreG * s).toFixed(1)), Number((junk.sugarG * s).toFixed(1)),
    Math.round(junk.sodiumMg * s)
  );
  res.status(201).json({ ok: true });
});

modulesRouter.get('/junk-food/weekly', requireAuth, (req: AuthenticatedRequest, res) => {
  const start = new Date();
  start.setDate(start.getDate() - 6);
  const logs = db
    .prepare("SELECT substr(logged_at, 1, 10) as dt, SUM(calories_kcal) as kcal, SUM(sugar_g) as sugar, COUNT(*) as items FROM food_logs WHERE account_id = ? AND tag = 'junk' AND substr(logged_at, 1, 10) >= ? GROUP BY dt")
    .all(req.activeAccount!.id, start.toISOString().slice(0, 10)) as { dt: string; kcal: number; sugar: number; items: number }[];
  const byDay = new Map(logs.map((l) => [l.dt, l]));
  const series = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dt = d.toISOString().slice(0, 10);
    const hit = byDay.get(dt);
    series.push({
      date: dt,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      caloriesKcal: Math.round(hit?.kcal || 0),
      sugarG: Number((hit?.sugar || 0).toFixed(1)),
      count: Number(hit?.items || 0),
    });
  }
  res.json({ series });
});

// --- CARE MODULES (PREGNANCY, INFANT, SENIOR) ---
modulesRouter.get('/care/pregnancy', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  let preg = db.prepare('SELECT * FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as Record<string, unknown> | undefined;
  if (!preg) {
    const lmp = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
    const due = new Date(Date.now() + 160 * 86400000).toISOString().slice(0, 10);
    db.prepare('INSERT INTO pregnancy_profiles (account_id, lmp_date, due_date) VALUES (?, ?, ?)').run(acc.id, lmp, due);
    preg = db.prepare('SELECT * FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as Record<string, unknown>;
  }
  const tri = calculateTrimester(String(preg.lmp_date));
  const profile = getProfileByAccount(acc.id) || {};
  const targets = calculateNutritionTargets({ ...profile, sex: 'female' }, 'PREGNANCY', tri.trimester);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayLogs = db.prepare('SELECT * FROM food_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ?').all(acc.id, todayStr) as Record<string, unknown>[];
  const waterRow = db.prepare('SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ?').get(acc.id, todayStr) as { total: number };
  const sum = (c: string) => Number(todayLogs.reduce((s, r) => s + Number(r[c] || 0), 0).toFixed(1));

  res.json({
    profile: {
      prePregnancyWeightKg: Number(preg.pre_pregnancy_weight_kg),
      currentWeightKg: Number(preg.current_weight_kg),
      lmpDate: String(preg.lmp_date),
      dueDate: tri.dueDate || String(preg.due_date),
      multiplePregnancy: Boolean(preg.multiple_pregnancy),
      supplements: String(preg.supplements),
      doctorName: String(preg.doctor_name),
      week: tri.week,
      trimester: tri.trimester,
    },
    targets,
    barGraph: [
      { metric: 'Calories', consumed: Math.round(sum('calories_kcal')), target: targets.calorieTarget, unit: 'kcal' },
      { metric: 'Protein', consumed: sum('protein_g'), target: targets.proteinG, unit: 'g' },
      { metric: 'Iron', consumed: sum('iron_mg'), target: targets.ironMg, unit: 'mg' },
      { metric: 'Folate', consumed: Math.round(sum('folate_mcg')), target: targets.folateMcg, unit: 'mcg' },
      { metric: 'Calcium', consumed: Math.round(sum('calcium_mg')), target: targets.calciumMg, unit: 'mg' },
      { metric: 'Water', consumed: Number(waterRow.total || 0), target: targets.waterMl, unit: 'ml' },
    ],
    recommendations: {
      prefer: [
        { food: 'Dal Palak & Moong Dal', reason: 'Rich in bioavailable folate and plant iron; pair with lemon/amla for Vitamin C.' },
        { food: 'Ragi Idli & Homemade Curd', reason: 'Strong calcium and gentle digestibility for fetal bone development.' },
        { food: 'Pomegranate & Roasted Chana', reason: 'Steady energy with iron and fibre without refined sugar spikes.' },
      ],
      limit: [
        { food: 'Caffeinated tea/coffee', reason: 'Keep caffeine modest (ask your obstetrician for a personal limit).' },
        { food: 'High-sodium packaged snacks', reason: 'May contribute to fluid retention and elevated blood pressure.' },
      ],
      avoid: [
        { food: 'Unpasteurized milk/soft cheeses & raw eggs', reason: 'Higher foodborne infection risk during pregnancy.' },
        { food: 'Unripe papaya & raw sprouts', reason: 'Traditional & food-safety precautions; cook sprouts thoroughly.' },
      ],
    },
    disclaimer: 'Educational guidance only. No weight-loss plans are offered during pregnancy. Confirm supplements with your obstetrician.',
  });
});

modulesRouter.get('/care/infant', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  let inf = db.prepare('SELECT * FROM infant_profiles WHERE account_id = ?').get(acc.id) as Record<string, unknown> | undefined;
  if (!inf) {
    const dob = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
    db.prepare('INSERT INTO infant_profiles (account_id, guardian_name, guardian_consent, infant_name, date_of_birth) VALUES (?, ?, 1, ?, ?)').run(acc.id, req.user!.fullName, acc.displayName, dob);
    inf = db.prepare('SELECT * FROM infant_profiles WHERE account_id = ?').get(acc.id) as Record<string, unknown>;
  }
  const age = calculateInfantAge(String(inf.date_of_birth));
  const sexKey = String(inf.sex) === 'female' ? 'female' : 'male';
  const whoWeights = nutritionRef.whoGrowthMedianWeightKg[sexKey];
  const whoLengths = nutritionRef.whoGrowthMedianLengthCm[sexKey];

  const feedLogs = db.prepare('SELECT id, feed_type as feedType, volume_ml as volumeMl, solid_food as solidFood, notes, logged_at as loggedAt FROM feeding_logs WHERE account_id = ? ORDER BY logged_at DESC LIMIT 40').all(acc.id) as { id: number; feedType: string; volumeMl: number; solidFood: string; notes: string; loggedAt: string }[];
  const growth = db.prepare('SELECT id, age_months as ageMonths, weight_kg as weightKg, length_cm as lengthCm, recorded_date as recordedDate FROM growth_records WHERE account_id = ? ORDER BY age_months ASC, recorded_date ASC').all(acc.id) as { id: number; ageMonths: number; weightKg: number; lengthCm: number; recordedDate: string }[];
  const vaccines = db.prepare('SELECT id, vaccine_name as vaccineName, age_due_weeks as ageDueWeeks, due_date as dueDate, completed_date as completedDate, status, notes FROM infant_vaccines WHERE account_id = ? ORDER BY age_due_weeks ASC, due_date ASC').all(acc.id) as { id: number; vaccineName: string; ageDueWeeks: number; dueDate: string; completedDate: string | null; status: string; notes: string }[];
  const sleepLogs = db.prepare('SELECT id, sleep_hours as sleepHours, sleep_date as sleepDate, notes FROM infant_sleep_logs WHERE account_id = ? ORDER BY sleep_date DESC LIMIT 30').all(acc.id) as { id: number; sleepHours: number; sleepDate: string; notes: string }[];

  // 7-day feeds & milk volume bar graph
  const barSeries = [];
  const sleepSeries = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dt = d.toISOString().slice(0, 10);
    const dayFeeds = feedLogs.filter((f) => f.loggedAt.slice(0, 10) === dt);
    const daySleep = sleepLogs.filter((s) => s.sleepDate === dt).reduce((sum, s) => sum + Number(s.sleepHours), 0);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    barSeries.push({
      label,
      feedsCount: dayFeeds.length,
      milkVolumeMl: dayFeeds.filter((f) => f.feedType !== 'solid').reduce((s, f) => s + f.volumeMl, 0),
    });
    sleepSeries.push({
      date: dt,
      label,
      sleepHours: Number(daySleep.toFixed(1)),
    });
  }

  const whoChart = whoWeights.map((w, month) => {
    const match = growth.find((g) => Math.round(g.ageMonths) === month);
    return {
      month,
      whoMedianKg: w,
      whoMedianCm: whoLengths[month],
      childWeightKg: match?.weightKg ?? null,
      childLengthCm: match?.lengthCm ?? null,
    };
  });

  const dueVaccinesCount = vaccines.filter((v) => v.status === 'due' || v.status === 'overdue').length;

  res.json({
    profile: {
      guardianName: String(inf.guardian_name),
      infantName: String(inf.infant_name),
      dateOfBirth: String(inf.date_of_birth),
      sex: String(inf.sex),
      birthWeightKg: Number(inf.birth_weight_kg),
      birthLengthCm: Number(inf.birth_length_cm),
      isPreterm: Boolean(inf.is_preterm),
      feedingType: String(inf.feeding_type),
      familyAllergies: JSON.parse(String(inf.family_allergies_json || '[]')),
      age,
    },
    feedingGuide:
      age.months < 6
        ? 'Exclusive breastmilk or paediatrician-recommended infant formula (no solids, water, honey, or salt before 6 months).'
        : age.months < 9
        ? 'Continue breastmilk/formula on demand plus 2–3 small meals of smooth, iron-rich purees (mashed dal water, smooth ragi porridge, steamed apple/carrot).'
        : 'Continue breastmilk/formula plus soft mashed family foods 3 times daily with small soft finger foods. Zero added salt or sugar under 1 year.',
    introduce: ['Smooth ragi porridge (no salt/sugar)', 'Soft mashed moong dal & rice', 'Steamed apple or carrot puree', 'Mashed ripe banana'],
    avoid: ['Honey (under 12 months — botulism risk)', 'Added salt or refined sugar', 'Whole nuts, grapes, hard raw chunks (choking risk)', 'Unboiled cow milk as main drink under 12 months'],
    barSeries,
    sleepSeries,
    whoChart,
    feedLogs,
    growthRecords: growth,
    vaccines,
    dueVaccinesCount,
    sleepLogs,
    disclaimer: 'Rule-based paediatric guide only (no ML ranking, no adult BMI/calorie formulas). Always consult your paediatrician.',
  });
});

modulesRouter.put('/care/infant/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    infantName: z.string().min(1).max(100).optional(),
    guardianName: z.string().min(1).max(120).optional(),
    feedingType: z.enum(['breast_milk', 'formula', 'mixed', 'solid']).optional(),
    birthWeightKg: z.number().min(0.5).max(8).optional(),
    birthLengthCm: z.number().min(25).max(70).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid infant details.' } });
  const cur = db.prepare('SELECT * FROM infant_profiles WHERE account_id = ?').get(req.activeAccount!.id) as Record<string, unknown> | undefined;
  if (!cur) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Infant profile not found.' } });
  db.prepare(`
    UPDATE infant_profiles SET infant_name=?, guardian_name=?, feeding_type=?, birth_weight_kg=?, birth_length_cm=?
    WHERE account_id=?
  `).run(
    parsed.data.infantName ?? String(cur.infant_name),
    parsed.data.guardianName ?? String(cur.guardian_name),
    parsed.data.feedingType ?? String(cur.feeding_type),
    parsed.data.birthWeightKg ?? Number(cur.birth_weight_kg),
    parsed.data.birthLengthCm ?? Number(cur.birth_length_cm),
    req.activeAccount!.id
  );
  res.json({ ok: true });
});

modulesRouter.post('/care/infant/feed', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    feedType: z.enum(['breast_milk', 'formula', 'solid']),
    volumeMl: z.number().min(0).max(500).default(0),
    solidFood: z.string().max(150).default(''),
    notes: z.string().max(200).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid feed log.' } });
  db.prepare('INSERT INTO feeding_logs (account_id, feed_type, volume_ml, solid_food, notes) VALUES (?, ?, ?, ?, ?)').run(
    req.activeAccount!.id, parsed.data.feedType, parsed.data.volumeMl, parsed.data.solidFood, parsed.data.notes
  );
  res.status(201).json({ ok: true });
});

modulesRouter.delete('/care/infant/feed/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM feeding_logs WHERE id = ? AND account_id = ?').run(Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

modulesRouter.post('/care/infant/growth', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    weightKg: z.number().min(1).max(30),
    lengthCm: z.number().min(30).max(120),
    recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter valid weight and length.' } });
  const inf = db.prepare('SELECT date_of_birth FROM infant_profiles WHERE account_id = ?').get(req.activeAccount!.id) as { date_of_birth: string } | undefined;
  const ageMonths = inf ? calculateInfantAge(inf.date_of_birth).months : 6;
  db.prepare('INSERT INTO growth_records (account_id, weight_kg, length_cm, age_months, recorded_date) VALUES (?, ?, ?, ?, ?)').run(
    req.activeAccount!.id,
    parsed.data.weightKg,
    parsed.data.lengthCm,
    ageMonths,
    parsed.data.recordedDate ?? new Date().toISOString().slice(0, 10)
  );
  res.status(201).json({ ok: true });
});

modulesRouter.post('/care/infant/vaccines', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    vaccineName: z.string().min(2).max(120),
    ageDueWeeks: z.number().int().min(0).max(520).default(0),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(['upcoming', 'due', 'completed', 'overdue']).default('upcoming'),
    notes: z.string().max(240).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide vaccine name and valid due date.' } });
  const completedDate = parsed.data.status === 'completed' ? new Date().toISOString().slice(0, 10) : null;
  const info = db.prepare(
    'INSERT INTO infant_vaccines (account_id, vaccine_name, age_due_weeks, due_date, completed_date, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    req.activeAccount!.id,
    parsed.data.vaccineName.trim(),
    parsed.data.ageDueWeeks,
    parsed.data.dueDate,
    completedDate,
    parsed.data.status,
    parsed.data.notes
  );
  if (parsed.data.status === 'due' || parsed.data.status === 'upcoming' || parsed.data.status === 'overdue') {
    db.prepare(`
      INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
      VALUES (?, 'vaccine', 'notif.vaccine_due', ?, ?, ?, 1, 0)
    `).run(
      req.activeAccount!.id,
      JSON.stringify({ name: parsed.data.vaccineName.trim() }),
      'Vaccine Schedule Reminder',
      `${parsed.data.vaccineName.trim()} is scheduled for ${parsed.data.dueDate}.`
    );
  }
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

modulesRouter.put('/care/infant/vaccines/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['upcoming', 'due', 'completed', 'overdue']),
    completedDate: z.string().nullable().optional(),
    notes: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid vaccine status.' } });
  const completedDate = parsed.data.status === 'completed'
    ? (parsed.data.completedDate ?? new Date().toISOString().slice(0, 10))
    : null;
  db.prepare(`
    UPDATE infant_vaccines SET status = ?, completed_date = ?, notes = COALESCE(?, notes)
    WHERE id = ? AND account_id = ?
  `).run(parsed.data.status, completedDate, parsed.data.notes ?? null, Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

modulesRouter.delete('/care/infant/vaccines/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM infant_vaccines WHERE id = ? AND account_id = ?').run(Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

modulesRouter.post('/care/infant/sleep', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    sleepHours: z.number().min(0.5).max(24),
    sleepDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    notes: z.string().max(200).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter valid sleep hours (0.5–24).' } });
  const sleepDate = parsed.data.sleepDate ?? new Date().toISOString().slice(0, 10);
  const info = db.prepare('INSERT INTO infant_sleep_logs (account_id, sleep_hours, sleep_date, notes) VALUES (?, ?, ?, ?)').run(
    req.activeAccount!.id, parsed.data.sleepHours, sleepDate, parsed.data.notes
  );
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

modulesRouter.delete('/care/infant/sleep/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM infant_sleep_logs WHERE id = ? AND account_id = ?').run(Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

modulesRouter.get('/care/senior', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  let sen = db.prepare('SELECT * FROM senior_care_profiles WHERE account_id = ?').get(acc.id) as Record<string, unknown> | undefined;
  if (!sen) {
    db.prepare('INSERT INTO senior_care_profiles (account_id) VALUES (?)').run(acc.id);
    sen = db.prepare('SELECT * FROM senior_care_profiles WHERE account_id = ?').get(acc.id) as Record<string, unknown>;
  }
  const profile = getProfileByAccount(acc.id);
  const targets = calculateNutritionTargets(profile || {}, 'SENIOR');
  const start = new Date();
  start.setDate(start.getDate() - 6);
  const weekLogs = db.prepare('SELECT * FROM food_logs WHERE account_id = ? AND substr(logged_at, 1, 10) >= ?').all(acc.id, start.toISOString().slice(0, 10)) as Record<string, unknown>[];
  const waterRow = db.prepare('SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE account_id = ? AND substr(logged_at, 1, 10) >= ?').get(acc.id, start.toISOString().slice(0, 10)) as { total: number };
  const days = Math.max(1, new Set(weekLogs.map((l) => String(l.logged_at).slice(0, 10))).size);
  const avg = (col: string) => Number((weekLogs.reduce((s, r) => s + Number(r[col] || 0), 0) / days).toFixed(1));
  const weightKg = profile?.weightKg && profile.weightKg > 0 ? profile.weightKg : 65;

  res.json({
    profile: {
      mobility: String(sen.mobility),
      chewingDifficulty: String(sen.chewing_difficulty),
      appetite: String(sen.appetite),
      caregiverName: String(sen.caregiver_name),
      caregiverPhone: String(sen.caregiver_phone),
      notes: String(sen.notes),
    },
    targets,
    barGraph: [
      { metric: 'Protein (g/kg)', consumed: Number((avg('protein_g') / weightKg).toFixed(2)), target: 1.2, unit: 'g/kg' },
      { metric: 'Hydration', consumed: Math.round(Number(waterRow.total) / days), target: targets.waterMl, unit: 'ml' },
      { metric: 'Calcium', consumed: Math.round(avg('calcium_mg')), target: targets.calciumMg, unit: 'mg' },
      { metric: 'Vitamin D', consumed: avg('vitamin_d_mcg'), target: targets.vitaminDMcg, unit: 'mcg' },
      { metric: 'Fibre', consumed: avg('fibre_g'), target: targets.fibreG, unit: 'g' },
    ],
    recommendations: {
      prefer: [
        { food: 'Soft Vegetable Moong Khichdi', reason: 'Easy to chew, gentle on digestion, balanced carbs and protein.' },
        { food: 'Warm Broken Wheat Milk Daliya', reason: 'Supports calcium intake and provides slow-release morning energy.' },
        { food: 'Curd with Ground Flax & Chia', reason: 'High calcium, gut-friendly probiotics, and soluble fibre.' },
      ],
      limit: [
        { food: 'Salty pickles & papads', reason: 'Excess sodium can aggravate blood pressure and ankle swelling.' },
        { food: 'Late-night heavy fried meals', reason: 'Slower gastric emptying may cause reflux or poor sleep.' },
      ],
      avoid: [
        { food: 'Hard/dry crunchy foods if chewing difficulty is present', reason: 'Prefer soft, moist, easy-to-swallow textures.' },
      ],
    },
    disclaimer: 'Educational guidance for adults 60+. Discuss medications, kidney function, and supplements with a clinician.',
  });
});

// --- HEALTH REPORTS (UPLOAD, OCR, VERIFY, TRENDS) ---
modulesRouter.get('/reports', requireAuth, (req: AuthenticatedRequest, res) => {
  const accId = req.activeAccount!.id;
  const reps = db.prepare('SELECT id, account_id as accountId, filename, mime_type as mimeType, category, report_date as reportDate, verified, ocr_method as ocrMethod, created_at as createdAt FROM health_reports WHERE account_id = ? ORDER BY report_date DESC').all(accId) as Record<string, unknown>[];
  const reports = reps.map((r) => ({
    ...r,
    reportDate: String(r.reportDate || ''),
    verified: Boolean(r.verified),
    parameters: (db.prepare('SELECT id, name, value, unit, ref_min as refMin, ref_max as refMax, reference_range as referenceRange, status, verified FROM extracted_health_parameters WHERE report_id = ?').all(Number(r.id)) as Record<string, unknown>[]).map((p) => ({
      id: Number(p.id),
      name: String(p.name),
      value: Number(p.value),
      unit: String(p.unit || ''),
      refMin: p.refMin === null || p.refMin === undefined ? null : Number(p.refMin),
      refMax: p.refMax === null || p.refMax === undefined ? null : Number(p.refMax),
      referenceRange: String(p.referenceRange || ''),
      status: String(p.status || 'Within'),
      verified: Boolean(p.verified),
    })),
  }));

  const trendParams = db.prepare(`
    SELECT p.name, p.value, p.unit, r.report_date as date
    FROM extracted_health_parameters p
    JOIN health_reports r ON r.id = p.report_id
    WHERE p.account_id = ? AND p.verified = 1
    ORDER BY r.report_date ASC
  `).all(accId) as { name: string; value: number; unit: string; date: string }[];
  const trends: Record<string, { date: string; value: number; unit: string }[]> = {};
  for (const tp of trendParams) {
    if (!trends[tp.name]) trends[tp.name] = [];
    trends[tp.name].push({ date: tp.date, value: Number(tp.value), unit: tp.unit });
  }

  // Build transparent analysis exclusively from actual stored verified parameters
  const latestVerifiedReport = reports.find((r) => r.verified);
  const latestParams = latestVerifiedReport ? latestVerifiedReport.parameters : [];
  const profile = getProfileByAccount(accId);
  const dietPref = String(profile?.dietaryPreference || 'vegetarian');
  const observations: string[] = [];
  const missingDataNotes: string[] = [];
  const dietRecommendations: { title: string; foods: string[]; reason: string }[] = [];

  if (!latestVerifiedReport) {
    missingDataNotes.push('No verified lab report is available yet. Upload and verify a report to see personalized lab analysis and food recommendations.');
  }

  const barGraph = latestParams.map((p) => {
    const hasRange = p.refMin !== null || p.refMax !== null;
    const baseline = p.refMax && p.refMax > 0 ? p.refMax : p.refMin && p.refMin > 0 ? p.refMin * 1.5 : Math.max(1, p.value);
    const pctOfRefMax = hasRange ? Math.round((Number(p.value) / baseline) * 100) : 0;
    let status: 'Below' | 'Within' | 'Above' | 'No reference range' = hasRange ? (p.status as 'Below' | 'Within' | 'Above') : 'No reference range';
    if (!hasRange) {
      missingDataNotes.push(`Reference range unavailable for ${p.name}; consult your lab sheet.`);
      observations.push(`${p.name}: ${p.value} ${p.unit} (no reference range provided).`);
    } else if (status === 'Above') {
      observations.push(`${p.name} is above the typical range (${p.value} ${p.unit} vs ${p.referenceRange}).`);
    } else if (status === 'Below') {
      observations.push(`${p.name} is below the typical range (${p.value} ${p.unit} vs ${p.referenceRange}).`);
    } else {
      observations.push(`${p.name} is within range (${p.value} ${p.unit}).`);
    }
    return {
      name: p.name,
      value: Number(p.value),
      unit: p.unit,
      refMax: p.refMax,
      refMin: p.refMin,
      referenceRange: hasRange ? p.referenceRange : 'No reference range',
      status,
      pctOfRefMax: hasRange ? Math.min(180, pctOfRefMax) : 0,
      color:
        status === 'Above'
          ? '#E26A4B'
          : status === 'Below'
            ? '#F09A1A'
            : status === 'No reference range'
              ? '#94A3B8'
              : '#2C8E59',
    };
  });

  const safeFoods = filterHardRules(getAllFoods(), profile || {}, req.activeAccount!.accountType, getVerifiedLabsForAccount(accId)).passed;
  const pickFoodNames = (pred: (f: ReturnType<typeof getAllFoods>[number]) => boolean, fallbackLimit = 3) =>
    safeFoods.filter(pred).slice(0, fallbackLimit).map((f) => f.name);

  if (latestParams.some((p) => /glucose|hba1c|sugar/i.test(p.name) && p.status === 'Above')) {
    dietRecommendations.push({
      title: 'Steady Blood Sugar Support',
      foods: pickFoodNames((f) => f.glycemicIndex <= 45 && f.fibreG >= 2, 4),
      reason: `Chosen to match your ${dietPref.replace('_', '-')} diet with lower glycemic impact and higher fibre.`,
    });
  }
  if (latestParams.some((p) => /vitamin d|25-oh/i.test(p.name) && p.status === 'Below')) {
    dietRecommendations.push({
      title: 'Vitamin D & Bone Support',
      foods: pickFoodNames((f) => f.vitaminDMcg >= 0.5 || f.calciumMg >= 120, 4),
      reason: `Matches your ${dietPref.replace('_', '-')} preference to help rebuild Vitamin D and calcium intake.`,
    });
  }
  if (latestParams.some((p) => /haemoglobin|hemoglobin|iron|ferritin/i.test(p.name) && p.status === 'Below')) {
    dietRecommendations.push({
      title: 'Iron & Haemoglobin Support',
      foods: pickFoodNames((f) => f.ironMg >= 1.5, 4),
      reason: `Iron-rich ${dietPref.replace('_', '-')} options; pair with lemon or citrus for better absorption.`,
    });
  }
  if (latestParams.some((p) => /ldl|cholesterol|triglyceride/i.test(p.name) && p.status === 'Above')) {
    dietRecommendations.push({
      title: 'Heart-Friendly Lipid Support',
      foods: pickFoodNames((f) => f.fibreG >= 3 && f.fatG <= 7, 4),
      reason: `Higher-fibre, lower-fat ${dietPref.replace('_', '-')} choices aligned with your lab values.`,
    });
  }
  if (latestVerifiedReport && dietRecommendations.length === 0) {
    dietRecommendations.push({
      title: 'Balanced Maintenance Plan',
      foods: pickFoodNames((f) => f.proteinG >= 6 && f.fibreG >= 2, 4),
      reason: `Your verified parameters are within range. Continue enjoying these ${dietPref.replace('_', '-')} staples.`,
    });
  }

  res.json({
    reports,
    trends,
    analysis: {
      hasVerifiedReport: Boolean(latestVerifiedReport),
      reportDate: latestVerifiedReport ? String(latestVerifiedReport.reportDate) : null,
      dietaryPreference: dietPref,
      barGraph,
      observations,
      dietRecommendations,
      missingDataNotes,
    },
  });
});

modulesRouter.post('/reports/upload', requireAuth, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    return res.status(400).json({ error: { code: 'NO_FILE', message: 'Attach a PDF, JPG, or PNG lab report (max 5MB).' } });
  }
  const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(req.file.mimetype) || !hasValidMagicBytes(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ error: { code: 'INVALID_FILE', message: 'File content must be a valid PDF, JPG, PNG, or WebP.' } });
  }
  const ext = req.file.mimetype === 'application/pdf' ? '.pdf' : req.file.mimetype === 'image/png' ? '.png' : '.jpg';
  const safeName = `${crypto.randomUUID()}${ext}`;
  const destPath = path.resolve(UPLOADS_DIR, safeName);
  if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
    return res.status(400).json({ error: { code: 'INVALID_PATH', message: 'Invalid storage path.' } });
  }
  fs.writeFileSync(destPath, req.file.buffer);

  const ocr = await extractLabReportWithGemini(req.file.buffer.toString('base64'), req.file.mimetype);
  const reportDate = typeof req.body?.reportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.reportDate)
    ? req.body.reportDate
    : new Date().toISOString().slice(0, 10);

  const reportId = Number(
    db.prepare('INSERT INTO health_reports (account_id, filename, storage_name, mime_type, category, report_date, verified, ocr_method) VALUES (?, ?, ?, ?, ?, ?, 0, ?)').run(
      req.activeAccount!.id,
      path.basename(req.file.originalname).slice(0, 120),
      safeName,
      req.file.mimetype,
      ocr.category,
      reportDate,
      ocr.ocrMethod
    ).lastInsertRowid
  );

  for (const p of ocr.parameters) {
    let status: 'Below' | 'Within' | 'Above' = 'Within';
    if (p.refMin !== null && p.value < p.refMin) status = 'Below';
    else if (p.refMax !== null && p.value > p.refMax) status = 'Above';
    db.prepare('INSERT INTO extracted_health_parameters (report_id, account_id, name, value, unit, ref_min, ref_max, reference_range, status, verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)').run(
      reportId, req.activeAccount!.id, p.name, p.value, p.unit, p.refMin, p.refMax, p.referenceRange, status
    );
  }
  res.status(201).json({ reportId, ocrMethod: ocr.ocrMethod, requiresVerification: true });
});

modulesRouter.post('/reports/:id/verify', requireAuth, (req: AuthenticatedRequest, res) => {
  const reportId = Number(req.params.id);
  const accId = req.activeAccount!.id;
  const rep = db.prepare('SELECT id, filename FROM health_reports WHERE id = ? AND account_id = ?').get(reportId, accId) as { id: number; filename: string } | undefined;
  if (!rep) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Report not found.' } });

  const params = Array.isArray(req.body?.parameters) ? req.body.parameters : null;
  if (params) {
    for (const p of params) {
      if (typeof p.id !== 'number' || typeof p.value !== 'number') continue;
      const cur = db.prepare('SELECT ref_min, ref_max FROM extracted_health_parameters WHERE id = ? AND report_id = ? AND account_id = ?').get(p.id, reportId, accId) as { ref_min: number | null; ref_max: number | null } | undefined;
      if (!cur) continue;
      let status = 'Within';
      if (cur.ref_min !== null && p.value < cur.ref_min) status = 'Below';
      else if (cur.ref_max !== null && p.value > cur.ref_max) status = 'Above';
      db.prepare('UPDATE extracted_health_parameters SET value = ?, status = ?, verified = 1 WHERE id = ? AND report_id = ? AND account_id = ?').run(p.value, status, p.id, reportId, accId);
    }
  } else {
    db.prepare('UPDATE extracted_health_parameters SET verified = 1 WHERE report_id = ? AND account_id = ?').run(reportId, accId);
  }
  db.prepare('UPDATE health_reports SET verified = 1 WHERE id = ? AND account_id = ?').run(reportId, accId);
  persistGeneratedMealPlan(accId, 7, 0);
  db.prepare("INSERT INTO notifications (account_id, category, template_key, fallback_title, fallback_body, is_important) VALUES (?, 'report', 'notif.report_verified', ?, ?, 1)").run(
    accId,
    'Report verified',
    `${rep.filename} has been reviewed and verified. Your meal plan and diet recommendations are now updated.`
  );
  res.json({ ok: true });
});

modulesRouter.delete('/reports/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const reportId = Number(req.params.id);
  const rep = db.prepare('SELECT storage_name FROM health_reports WHERE id = ? AND account_id = ?').get(reportId, req.activeAccount!.id) as { storage_name: string } | undefined;
  if (rep) {
    const filePath = path.resolve(UPLOADS_DIR, path.basename(rep.storage_name));
    if (filePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    db.prepare('DELETE FROM health_reports WHERE id = ? AND account_id = ?').run(reportId, req.activeAccount!.id);
  }
  res.json({ ok: true });
});

// --- AI NUTRITION COACH (WITH INTEGRATED JUNK FOOD ANALYZER & CHARTS) ---
function findJunkFoodFromQuery(query: string) {
  const q = query.toLowerCase();
  const allJunk = (db.prepare('SELECT * FROM junk_food_items').all() as Record<string, unknown>[]).map(mapJunkRow);
  // Check specific item name or distinctive token matches
  const aliases: Record<string, string[]> = {
    'samosa-potato': ['samosa'],
    'burger-veg': ['burger', 'cheeseburger'],
    'pizza-cheese': ['pizza'],
    'french-fries': ['fries', 'french fry', 'french fries'],
    'cola-regular': ['cola', 'coke', 'pepsi', 'soda', 'soft drink', 'cold drink'],
    'momos-fried': ['momos', 'momo'],
    'vada-pav': ['vada pav', 'wada pav'],
    'instant-noodles': ['noodles', 'maggi', 'ramen'],
    'gulab-jamun': ['gulab jamun'],
    'jalebi': ['jalebi'],
    'chocolate-cake': ['cake', 'pastry'],
    'potato-chips': ['chips', 'crisps', 'lays'],
    'ice-cream-vanilla': ['ice cream', 'icecream'],
    'pav-bhaji-butter': ['pav bhaji'],
    'chole-bhature': ['chole bhature', 'bhature'],
    'pani-puri': ['pani puri', 'golgappa'],
    'kachori': ['kachori'],
    'donut-glazed': ['donut', 'doughnut'],
    'biryani-fast-food': ['biryani'],
    'milkshake-chocolate': ['milkshake', 'shake'],
  };

  for (const item of allJunk) {
    const cleanName = item.name.toLowerCase().replace(/\(.*?\)/g, '').trim();
    if (cleanName.length >= 4 && q.includes(cleanName)) return item;
    const altKeys = aliases[item.slug];
    if (altKeys?.some((k) => q.includes(k))) return item;
  }

  // Partial word overlap (e.g., "chocolate bar", "fried rice", "cheese puff")
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 4 && !['junk', 'food', 'analyze', 'analyse', 'healthy', 'calories', 'sugar', 'what', 'about', 'with', 'have', 'eating', 'many', 'much'].includes(t));
  for (const item of allJunk) {
    const itemName = item.name.toLowerCase();
    if (tokens.some((tok) => itemName.includes(tok))) return item;
  }

  if (/\b(junk food|junk|fast food|unhealthy snack|fried snack)\b/.test(q)) {
    return allJunk.find((j) => j.slug === 'samosa-potato') ?? allJunk[0] ?? null;
  }
  return null;
}

modulesRouter.get('/coach/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT id, role, content, language, sources_json as sourcesJson, mode, chart_json as chartJson, created_at as createdAt FROM ai_conversations WHERE account_id = ? ORDER BY id ASC LIMIT 60')
    .all(req.activeAccount!.id) as Record<string, unknown>[];
  res.json({
    messages: rows.map((r) => ({
      id: Number(r.id),
      role: r.role,
      content: String(r.content),
      language: String(r.language),
      sources: JSON.parse(String(r.sourcesJson || '[]')),
      mode: String(r.mode),
      chartData: r.chartJson ? JSON.parse(String(r.chartJson)) : null,
      createdAt: String(r.createdAt),
    })),
  });
});

modulesRouter.post('/coach/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ message: z.string().min(1).max(1000), language: z.string().max(10).default('en') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Type a question for the coach.' } });

  const acc = req.activeAccount!;
  const profile = getProfileByAccount(acc.id);
  const targets = calculateNutritionTargets(profile || {}, acc.accountType);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayLogs = db.prepare('SELECT * FROM food_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ?').all(acc.id, todayStr) as Record<string, unknown>[];
  const waterRow = db.prepare('SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ?').get(acc.id, todayStr) as { total: number };
  const sum = (col: string) => Number(todayLogs.reduce((s, r) => s + Number(r[col] || 0), 0).toFixed(1));

  const verifiedLabs = getVerifiedLabsForAccount(acc.id);
  const safeCatalog = filterHardRules(getAllFoods(), profile || {}, acc.accountType, verifiedLabs).passed;

  const dietPref = String(profile?.dietaryPreference || 'vegetarian');
  const safeFoods = safeCatalog
    .slice()
    .sort((a, b) => {
      const aBoost = dietPref === 'non_vegetarian' && a.dietType === 'non_vegetarian' ? 0.08 : 0;
      const bBoost = dietPref === 'non_vegetarian' && b.dietType === 'non_vegetarian' ? 0.08 : 0;
      return b.proteinG / Math.max(1, b.caloriesKcal) + bBoost - (a.proteinG / Math.max(1, a.caloriesKcal) + aBoost);
    })
    .slice(0, 6)
    .map((f) => ({
      name: f.name,
      serving: f.servingLabel,
      caloriesPerServing: Math.round((f.caloriesKcal * f.servingGrams) / 100),
      proteinPerServing: Number(((f.proteinG * f.servingGrams) / 100).toFixed(1)),
      gi: f.glycemicIndex,
    }));

  // Integrated Junk Food Analyzer inside AI Chatbot
  const matchedJunk = findJunkFoodFromQuery(parsed.data.message);
  let junkAnalysis: JunkAnalysisGrounding | null = null;
  let chartData: Record<string, unknown> | null = null;

  if (matchedJunk) {
    const caloriePct = Math.round((matchedJunk.caloriesKcal / Math.max(1, targets.calorieTarget)) * 100);
    const sugarPct = Math.round((matchedJunk.sugarG / Math.max(1, targets.sugarLimitG)) * 100);
    const sodiumPct = Math.round((matchedJunk.sodiumMg / Math.max(1, targets.sodiumLimitMg)) * 100);
    const totalMacroKcal = Math.max(1, matchedJunk.caloriesKcal);
    const unhealthySharePct = Math.min(
      100,
      Math.round(((matchedJunk.fatG * 9 + matchedJunk.sugarG * 4) / totalMacroKcal) * 100)
    );

    const safeBySlug = new Map(safeCatalog.map((f) => [f.slug, f]));
    const alts: JunkAnalysisGrounding['alternatives'] = [];
    for (const slug of matchedJunk.alternativeSlugs) {
      const food = safeBySlug.get(slug);
      if (!food) continue;
      const ff = food.servingGrams / 100;
      const kcal = Math.round(food.caloriesKcal * ff);
      if (kcal >= matchedJunk.caloriesKcal) continue;
      alts.push({
        name: food.name,
        servingLabel: food.servingLabel,
        caloriesKcal: kcal,
        caloriesSaved: matchedJunk.caloriesKcal - kcal,
        proteinG: Number((food.proteinG * ff).toFixed(1)),
      });
    }
    if (alts.length < 2) {
      const seen = new Set(alts.map((a) => a.name));
      for (const food of safeCatalog) {
        if (alts.length >= 2) break;
        if (seen.has(food.name)) continue;
        const ff = food.servingGrams / 100;
        const kcal = Math.round(food.caloriesKcal * ff);
        if (kcal >= matchedJunk.caloriesKcal - 25 || kcal < 40) continue;
        seen.add(food.name);
        alts.push({
          name: food.name,
          servingLabel: food.servingLabel,
          caloriesKcal: kcal,
          caloriesSaved: matchedJunk.caloriesKcal - kcal,
          proteinG: Number((food.proteinG * ff).toFixed(1)),
        });
      }
    }

    junkAnalysis = {
      name: matchedJunk.name,
      servingDescription: matchedJunk.servingDescription,
      grams: matchedJunk.servingGrams,
      caloriesKcal: Math.round(matchedJunk.caloriesKcal),
      proteinG: Number(matchedJunk.proteinG.toFixed(1)),
      carbsG: Number(matchedJunk.carbsG.toFixed(1)),
      fatG: Number(matchedJunk.fatG.toFixed(1)),
      sugarG: Number(matchedJunk.sugarG.toFixed(1)),
      sodiumMg: Math.round(matchedJunk.sodiumMg),
      fibreG: Number(matchedJunk.fibreG.toFixed(1)),
      caloriePct,
      sugarPct,
      sodiumPct,
      unhealthySharePct,
      alternatives: alts.slice(0, 2),
    };

    const badKcal = Math.round(matchedJunk.sugarG * 4 + matchedJunk.fatG * 9);
    const badKcalPct = Math.min(180, Math.round((badKcal / Math.max(1, targets.calorieTarget)) * 100));
    chartData = {
      type: 'junk_analysis',
      title: `${matchedJunk.name} — Sugar & Bad Calories Breakdown`,
      subtitle: `${matchedJunk.servingDescription} (${matchedJunk.servingGrams}g) · ${matchedJunk.sugarG}g sugar · ${badKcal} bad kcal (from sugar & fat)`,
      bars: [
        { label: 'Sugar (g)', value: Math.min(180, sugarPct), raw: `${matchedJunk.sugarG} g`, color: sugarPct > 35 ? '#E26A4B' : '#F09A1A' },
        { label: 'Bad kcal', value: badKcalPct, raw: `${badKcal} kcal`, color: unhealthySharePct > 50 ? '#D4482D' : '#F09A1A' },
        { label: 'Total kcal', value: caloriePct, raw: `${matchedJunk.caloriesKcal} kcal`, color: caloriePct > 25 ? '#E26A4B' : '#F09A1A' },
        { label: 'Sodium', value: Math.min(180, sodiumPct), raw: `${matchedJunk.sodiumMg} mg`, color: sodiumPct > 30 ? '#E26A4B' : '#2C8E59' },
        { label: 'Protein', value: Math.min(100, Math.round((matchedJunk.proteinG / Math.max(1, targets.proteinG)) * 100)), raw: `${matchedJunk.proteinG} g`, color: '#2C8E59' },
      ],
      swapComparison: alts[0]
        ? [
            { name: matchedJunk.name, kcal: matchedJunk.caloriesKcal, color: '#E26A4B' },
            { name: alts[0].name, kcal: alts[0].caloriesKcal, color: '#2C8E59' },
          ]
        : [],
    };
  }

  db.prepare("INSERT INTO ai_conversations (account_id, role, content, language, sources_json, mode) VALUES (?, 'user', ?, ?, '[]', 'user')").run(acc.id, parsed.data.message.trim(), parsed.data.language);

  const reply = await generateCoachReply(parsed.data.message.trim(), parsed.data.language, {
    accountName: acc.displayName,
    accountType: acc.accountType,
    profile: profile || {},
    targets,
    todayTotals: {
      caloriesKcal: Math.round(sum('calories_kcal')),
      proteinG: sum('protein_g'),
      carbsG: sum('carbs_g'),
      fatG: sum('fat_g'),
      fibreG: sum('fibre_g'),
      waterMl: Number(waterRow.total || 0),
    },
    verifiedLabs,
    suggestedFoods: safeFoods,
    junkAnalysis,
  });

  const info = db
    .prepare("INSERT INTO ai_conversations (account_id, role, content, language, sources_json, mode, chart_json) VALUES (?, 'assistant', ?, ?, ?, ?, ?)")
    .run(
      acc.id,
      reply.content,
      parsed.data.language,
      JSON.stringify(reply.sources),
      reply.mode,
      chartData ? JSON.stringify(chartData) : null
    );

  res.json({
    message: {
      id: Number(info.lastInsertRowid),
      role: 'assistant',
      content: reply.content,
      language: parsed.data.language,
      sources: reply.sources,
      mode: reply.mode,
      chartData,
      createdAt: new Date().toISOString(),
    },
  });
});
