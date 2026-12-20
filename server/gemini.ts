import { GoogleGenAI } from '@google/genai';
import type { FoodItem, NutritionTargets, UserProfile } from '../src/types';

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 8) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export async function classifyFoodImageWithGemini(
  base64Data: string,
  mimeType: string,
  catalog: FoodItem[]
): Promise<{ candidates: { slug: string; foodId: number; name: string; confidence: number; portionGrams: number }[]; method: string }> {
  const ai = getAiClient();
  const slugList = catalog.slice(0, 120).map((f) => `${f.slug}: ${f.name}`).join('\n');

  if (!ai) {
    // Graceful honest fallback: pick top visual staples as suggestions requiring confirmation
    return {
      method: 'manual_confirmation_required',
      candidates: catalog
        .filter((f) => ['paneer-tikka', 'quinoa-cooked', 'broccoli-stir-fry', 'idli-steamed', 'dal-tadka'].includes(f.slug))
        .slice(0, 4)
        .map((f, i) => ({
          slug: f.slug,
          foodId: f.id,
          name: f.name,
          confidence: Number((0.46 - i * 0.08).toFixed(2)),
          portionGrams: f.servingGrams,
        })),
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        { type: 'image', mime_type: mimeType, data: base64Data },
        {
          type: 'text',
          text:
            'Identify the visible food items in this photo and map them ONLY to the closest matching slugs from the catalog below. Return up to 4 candidates ordered by likelihood with estimated confidence (0 to 1) and rough visible portion in grams. Never invent nutrition numbers.\n\nCatalog:\n' +
            slugList,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            candidates: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  slug: { type: 'string' },
                  confidence: { type: 'number' },
                  portionGrams: { type: 'number' },
                },
                required: ['slug', 'confidence', 'portionGrams'],
              },
            },
          },
          required: ['candidates'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"candidates":[]}');
    const bySlug = new Map(catalog.map((f) => [f.slug, f]));
    const mapped = (parsed.candidates || [])
      .map((c: { slug: string; confidence: number; portionGrams: number }) => {
        const food = bySlug.get(c.slug);
        if (!food) return null;
        return {
          slug: food.slug,
          foodId: food.id,
          name: food.name,
          confidence: Math.max(0.1, Math.min(0.99, Number(c.confidence) || 0.5)),
          portionGrams: Math.max(20, Math.min(800, Math.round(Number(c.portionGrams) || food.servingGrams))),
        };
      })
      .filter(Boolean);

    if (mapped.length > 0) {
      return { method: 'gemini_vision_catalog_matched', candidates: mapped };
    }
  } catch (err) {
    console.warn('Gemini food scan fallback:', (err as Error).message);
  }

  return {
    method: 'manual_confirmation_required',
    candidates: catalog.slice(0, 4).map((f, i) => ({
      slug: f.slug,
      foodId: f.id,
      name: f.name,
      confidence: Number((0.42 - i * 0.06).toFixed(2)),
      portionGrams: f.servingGrams,
    })),
  };
}

export async function extractLabReportWithGemini(
  base64Data: string,
  mimeType: string
): Promise<{
  category: string;
  ocrMethod: string;
  parameters: { name: string; value: number; unit: string; refMin: number | null; refMax: number | null; referenceRange: string }[];
}> {
  const ai = getAiClient();
  if (!ai) {
    return {
      category: 'General Lab Panel',
      ocrMethod: 'demo_ocr_draft_review_required',
      parameters: [
        { name: 'Fasting Glucose', value: 98, unit: 'mg/dL', refMin: 70, refMax: 99, referenceRange: '70–99 mg/dL' },
        { name: 'HbA1c', value: 5.7, unit: '%', refMin: 4.0, refMax: 5.6, referenceRange: '4.0–5.6 %' },
        { name: 'Haemoglobin', value: 13.8, unit: 'g/dL', refMin: 12.0, refMax: 16.5, referenceRange: '12.0–16.5 g/dL' },
        { name: 'Vitamin D (25-OH)', value: 26, unit: 'ng/mL', refMin: 30, refMax: 100, referenceRange: '30–100 ng/mL' },
      ],
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        { type: mimeType === 'application/pdf' ? 'document' : 'image', mime_type: mimeType, data: base64Data },
        {
          type: 'text',
          text: 'Extract lab test parameters from this medical report as structured data. For each parameter include name, numeric value, unit, refMin (number or null), refMax (number or null), and referenceRange string. Do not diagnose or add commentary.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            category: { type: 'string' },
            parameters: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  value: { type: 'number' },
                  unit: { type: 'string' },
                  refMin: { type: 'number' },
                  refMax: { type: 'number' },
                  referenceRange: { type: 'string' },
                },
                required: ['name', 'value', 'unit', 'referenceRange'],
              },
            },
          },
          required: ['category', 'parameters'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"parameters":[]}');
    if (Array.isArray(parsed.parameters) && parsed.parameters.length > 0) {
      return {
        category: String(parsed.category || 'Lab Report'),
        ocrMethod: 'gemini_multimodal_ocr',
        parameters: parsed.parameters.map((p: Record<string, unknown>) => ({
          name: String(p.name),
          value: Number(p.value),
          unit: String(p.unit || ''),
          refMin: typeof p.refMin === 'number' ? p.refMin : null,
          refMax: typeof p.refMax === 'number' ? p.refMax : null,
          referenceRange: String(p.referenceRange || 'See lab sheet'),
        })),
      };
    }
  } catch (err) {
    console.warn('Gemini report OCR fallback:', (err as Error).message);
  }

  return {
    category: 'General Lab Panel',
    ocrMethod: 'demo_ocr_draft_review_required',
    parameters: [
      { name: 'Fasting Glucose', value: 96, unit: 'mg/dL', refMin: 70, refMax: 99, referenceRange: '70–99 mg/dL' },
      { name: 'Haemoglobin', value: 13.6, unit: 'g/dL', refMin: 12.0, refMax: 16.5, referenceRange: '12.0–16.5 g/dL' },
    ],
  };
}

export interface JunkAnalysisGrounding {
  name: string;
  servingDescription: string;
  grams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  fibreG: number;
  caloriePct: number;
  sugarPct: number;
  sodiumPct: number;
  unhealthySharePct: number;
  alternatives: { name: string; servingLabel: string; caloriesKcal: number; caloriesSaved: number; proteinG: number }[];
}

export interface CoachContext {
  accountName: string;
  accountType: string;
  profile: Partial<UserProfile>;
  targets: NutritionTargets;
  todayTotals: { caloriesKcal: number; proteinG: number; carbsG: number; fatG: number; fibreG: number; waterMl: number };
  verifiedLabs: { name: string; value: number; unit: string; status: string }[];
  suggestedFoods: { name: string; caloriesPerServing: number; proteinPerServing: number; gi: number; serving: string }[];
  junkAnalysis?: JunkAnalysisGrounding | null;
}

export async function generateCoachReply(
  question: string,
  language: string,
  ctx: CoachContext
): Promise<{ content: string; mode: string; sources: string[] }> {
  const sources = ['profile', 'today_food_logs', 'food_database'];
  if (ctx.verifiedLabs.length > 0) sources.push('verified_health_reports');
  if (ctx.junkAnalysis) sources.push('junk_food_database');

  const dietPref = ctx.profile.dietaryPreference || 'vegetarian';
  const contextBlock = JSON.stringify(
    {
      account: ctx.accountName,
      accountType: ctx.accountType,
      dietaryPreference: dietPref,
      activityLevel: ctx.profile.activityLevel || 'moderate',
      allergies: ctx.profile.allergies,
      conditions: ctx.profile.conditions,
      diabetesStatus: ctx.profile.diabetesStatus,
      targets: {
        caloriesKcal: ctx.targets.calorieTarget,
        proteinG: ctx.targets.proteinG,
        carbsG: ctx.targets.carbsG,
        fatG: ctx.targets.fatG,
        fibreG: ctx.targets.fibreG,
        waterMl: ctx.targets.waterMl,
        sugarLimitG: ctx.targets.sugarLimitG,
        sodiumLimitMg: ctx.targets.sodiumLimitMg,
      },
      todayConsumed: ctx.todayTotals,
      verifiedLabs: ctx.verifiedLabs,
      safeCatalogSuggestions: ctx.suggestedFoods,
      junkFoodAnalysis: ctx.junkAnalysis || undefined,
    },
    null,
    2
  );

  const ai = getAiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are NutriCare AI Coach, a warm, concise healthcare nutrition assistant.
1. Respond strictly in language code "${language}".
2. Strictly obey the user's dietaryPreference ("${dietPref}") — if vegetarian, vegan, or jain, NEVER recommend chicken, fish, meat, or eggs.
3. Ground EVERY number exclusively in the provided JSON context—never invent nutrition values, lab facts, or medical diagnoses.
4. When junkFoodAnalysis is present, explain the calories, sugar, unhealthy calorie share (sugar+fat impact), sodium, and recommend the listed healthier lower-calorie swaps concisely.
5. Remind users gently to consult a clinician when discussing lab values or conditions. Keep answers clear and under 150 words.`,
        input: `User question: ${question}\n\nGrounded database context:\n${contextBlock}`,
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (text) {
        return { content: text, mode: 'gemini_grounded', sources };
      }
    } catch (err) {
      console.warn('Gemini coach fallback:', (err as Error).message);
    }
  }

  // Deterministic DB-grounded fallback reply
  if (ctx.junkAnalysis) {
    const j = ctx.junkAnalysis;
    const swapLine =
      j.alternatives.length > 0
        ? `Healthier ${dietPref.replace('_', '-')} swaps: ${j.alternatives
            .slice(0, 2)
            .map((a) => `${a.name} (${a.caloriesKcal} kcal, saves ~${a.caloriesSaved} kcal, ${a.proteinG}g protein)`)
            .join(' or ')}.`
        : 'Try pairing a smaller half portion with a high-fibre salad or sprout bowl.';
    return {
      content: `${j.name} (${j.servingDescription}, ${j.grams}g) provides ${j.caloriesKcal} kcal (${j.caloriePct}% of your daily goal), ${j.sugarG}g sugar (${j.sugarPct}% of daily limit), ${j.fatG}g fat, ${j.sodiumMg} mg sodium (${j.sodiumPct}% of limit), and ${j.proteinG}g protein. About ${j.unhealthySharePct}% of its calories come from fat & sugar. ${swapLine} Check the breakdown chart below.`,
      mode: 'grounded_junk_analysis',
      sources,
    };
  }

  const q = question.toLowerCase();
  const remCal = Math.max(0, ctx.targets.calorieTarget - ctx.todayTotals.caloriesKcal);
  const remProt = Math.max(0, Math.round(ctx.targets.proteinG - ctx.todayTotals.proteinG));
  const waterPct = ctx.targets.waterMl > 0 ? Math.round((ctx.todayTotals.waterMl / ctx.targets.waterMl) * 100) : 0;

  if (q.includes('allerg') || q.includes('avoid')) {
    const allergies = ctx.profile.allergies ?? [];
    const text =
      allergies.length > 0
        ? `Based on your ${ctx.accountType.toLowerCase()} profile, avoid items containing: ${allergies.join(', ')}. Every meal plan filters these out strictly before ranking. Safe ${dietPref.replace('_', '-')} options include ${ctx.suggestedFoods
            .slice(0, 3)
            .map((s) => `${s.name} (${s.caloriesPerServing} kcal)`)
            .join(', ')}.`
        : `No allergens are currently saved in your profile. You can add allergies or intolerances inside your User Profile so recommendations exclude them automatically.`;
    return { content: text, mode: 'grounded_rule_fallback', sources };
  }

  if (q.includes('report') || q.includes('lab') || q.includes('blood') || q.includes('hba1c') || q.includes('vitamin') || q.includes('iron')) {
    if (ctx.verifiedLabs.length === 0) {
      return {
        content: `No verified health report values are uploaded for ${ctx.accountName} yet. Upload a lab report in Health Reports to receive parameter-based diet recommendations.`,
        mode: 'grounded_rule_fallback',
        sources,
      };
    }
    const flagged = ctx.verifiedLabs.filter((l) => l.status !== 'Within');
    const summary = (flagged.length > 0 ? flagged : ctx.verifiedLabs)
      .slice(0, 3)
      .map((l) => `${l.name}: ${l.value} ${l.unit} (${l.status})`)
      .join(', ');
    return {
      content: `Based on your verified labs (${summary}), prioritize ${ctx.suggestedFoods
        .slice(0, 2)
        .map((f) => f.name)
        .join(' and ')} matching your ${dietPref.replace('_', '-')} preference. Always confirm medical changes with your clinician.`,
      mode: 'grounded_rule_fallback',
      sources,
    };
  }

  if (q.includes('breakfast') || q.includes('low-gi') || q.includes('suggest') || q.includes('meal') || q.includes('protein') || q.includes('diet')) {
    const picks = ctx.suggestedFoods
      .slice(0, 3)
      .map((f) => `${f.name} (${f.serving}: ${f.caloriesPerServing} kcal, ${f.proteinPerServing}g protein, GI ${f.gi})`)
      .join('; ');
    return {
      content: `Here are personalized ${dietPref.replace('_', '-')} options for ${ctx.accountName} (${ctx.profile.activityLevel || 'moderate'} activity): ${picks}. Remaining today: ~${remCal} kcal and ${remProt}g protein.`,
      mode: 'grounded_rule_fallback',
      sources,
    };
  }

  if (q.includes('water') || q.includes('hydrat')) {
    return {
      content: `You have logged ${ctx.todayTotals.waterMl} ml of water today (${waterPct}% of your ${ctx.targets.waterMl} ml target). Adding one 250 ml glass brings you to ${ctx.todayTotals.waterMl + 250} ml.`,
      mode: 'grounded_rule_fallback',
      sources,
    };
  }

  if (q.includes('week') || q.includes('progress')) {
    return {
      content: `Today you are at ${ctx.todayTotals.caloriesKcal} / ${ctx.targets.calorieTarget} kcal (${remCal} kcal left), ${ctx.todayTotals.proteinG}g / ${ctx.targets.proteinG}g protein, and ${waterPct}% hydration.`,
      mode: 'grounded_rule_fallback',
      sources,
    };
  }

  return {
    content: `So far today, ${ctx.accountName} (${dietPref.replace('_', '-')}) has logged ${ctx.todayTotals.caloriesKcal} of ${ctx.targets.calorieTarget} kcal (${remCal} kcal remaining), ${ctx.todayTotals.proteinG}g of ${ctx.targets.proteinG}g protein, and ${waterPct}% water. Ask me to analyze any junk food (e.g. "Analyze samosa" or "Is pizza healthy?"), review your lab report, or suggest a ${dietPref.replace('_', '-')} meal.`,
    mode: 'grounded_rule_fallback',
    sources,
  };
}
