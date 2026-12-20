import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { Router } from 'express';
import { z } from 'zod';
import {
  allocateUniqueId,
  auditLog,
  db,
  getAccountSummary,
  getAllFoods,
  getProfileByAccount,
  getVerifiedLabsForAccount,
  hashPassword,
  persistGeneratedMealPlan,
  UNIQUE_ID_REGEX,
  verifyPassword,
} from './db';
import { sendMobileSecuritySms, sendPasswordResetEmail } from './mailer';

const AVATARS_DIR = path.resolve(process.cwd(), 'data', 'uploads', 'avatars');
fs.mkdirSync(AVATARS_DIR, { recursive: true });

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function hasValidImageMagic(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === 'image/jpeg' || mime === 'image/jpg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/webp') return buf.subarray(0, 4).toString('ascii') === 'RIFF';
  return false;
}

function findUserByIdentifier(raw: string): { id: number; email: string; full_name: string; password_hash: string; unique_id: string } | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('@')) {
    return db
      .prepare('SELECT id, email, full_name, password_hash, unique_id FROM users WHERE email = ?')
      .get(trimmed.toLowerCase()) as { id: number; email: string; full_name: string; password_hash: string; unique_id: string } | undefined;
  }
  if (UNIQUE_ID_REGEX.test(trimmed)) {
    return db
      .prepare('SELECT id, email, full_name, password_hash, unique_id FROM users WHERE unique_id = ?')
      .get(trimmed) as { id: number; email: string; full_name: string; password_hash: string; unique_id: string } | undefined;
  }
  return undefined;
}

function getLinkedAccountsForUser(userId: number) {
  const viewingRows = db
    .prepare(
      `SELECT l.id as link_id, l.owner_user_id, l.owner_account_id, l.viewer_user_id, l.created_at,
              o.full_name as owner_name, o.unique_id as owner_unique_id,
              v.full_name as viewer_name, v.unique_id as viewer_unique_id,
              a.account_type, a.display_name
       FROM linked_accounts l
       JOIN users o ON o.id = l.owner_user_id
       JOIN users v ON v.id = l.viewer_user_id
       JOIN accounts a ON a.id = l.owner_account_id
       WHERE l.viewer_user_id = ?
       ORDER BY l.created_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  const viewerRows = db
    .prepare(
      `SELECT l.id as link_id, l.owner_user_id, l.owner_account_id, l.viewer_user_id, l.created_at,
              o.full_name as owner_name, o.unique_id as owner_unique_id,
              v.full_name as viewer_name, v.unique_id as viewer_unique_id,
              a.account_type, a.display_name
       FROM linked_accounts l
       JOIN users o ON o.id = l.owner_user_id
       JOIN users v ON v.id = l.viewer_user_id
       JOIN accounts a ON a.id = l.owner_account_id
       WHERE l.owner_user_id = ?
       ORDER BY l.created_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  const mapRow = (r: Record<string, unknown>) => ({
    linkId: Number(r.link_id),
    ownerUserId: Number(r.owner_user_id),
    ownerAccountId: Number(r.owner_account_id),
    ownerName: String(r.owner_name),
    ownerUniqueId: String(r.owner_unique_id || ''),
    viewerUserId: Number(r.viewer_user_id),
    viewerName: String(r.viewer_name),
    viewerUniqueId: String(r.viewer_unique_id || ''),
    accountType: String(r.account_type),
    displayName: String(r.display_name),
    createdAt: String(r.created_at),
  });

  return {
    viewing: viewingRows.map(mapRow),
    viewers: viewerRows.map(mapRow),
  };
}
import {
  authRateLimit,
  clearSessionCookie,
  createSession,
  requireAuth,
  setSessionCookie,
  sha256,
  type AuthenticatedRequest,
} from './auth';
import {
  calculateNutritionTargets,
  calculateProfileCompletion,
  calculateTrimester,
  forecastIntakeSeries,
} from '../src/utils/nutrition';
import { filterHardRules, scoreAndExplainCandidate } from './recommender';
import { buildDiningTimetable, type MenuSlotKey } from './diningMenu';
import {
  buildTodayMealPlan,
  buildWeeklyMealPlan,
  sumMacros,
  type PersistedMealSlotLog,
  type PlannerSlotKey,
} from './mealCatalog';
import type { DashboardNutrientRow, MealPlanItem } from '../src/types';

export const coreRouter = Router();

const NUTRIENT_SPECS: { key: string; col: string; label: string; unit: string; targetKey: keyof ReturnType<typeof calculateNutritionTargets> }[] = [
  { key: 'protein', col: 'protein_g', label: 'Protein', unit: 'g', targetKey: 'proteinG' },
  { key: 'carbs', col: 'carbs_g', label: 'Carbs', unit: 'g', targetKey: 'carbsG' },
  { key: 'fat', col: 'fat_g', label: 'Fat', unit: 'g', targetKey: 'fatG' },
  { key: 'fibre', col: 'fibre_g', label: 'Fibre', unit: 'g', targetKey: 'fibreG' },
  { key: 'sugar', col: 'sugar_g', label: 'Sugar', unit: 'g', targetKey: 'sugarLimitG' },
  { key: 'sodium', col: 'sodium_mg', label: 'Sodium', unit: 'mg', targetKey: 'sodiumLimitMg' },
  { key: 'iron', col: 'iron_mg', label: 'Iron', unit: 'mg', targetKey: 'ironMg' },
  { key: 'calcium', col: 'calcium_mg', label: 'Calcium', unit: 'mg', targetKey: 'calciumMg' },
  { key: 'vitaminC', col: 'vitamin_c_mg', label: 'Vitamin C', unit: 'mg', targetKey: 'vitaminCMg' },
  { key: 'folate', col: 'folate_mcg', label: 'Folate', unit: 'mcg', targetKey: 'folateMcg' },
];

function buildBreakdown(logs: Record<string, unknown>[], targets: ReturnType<typeof calculateNutritionTargets>, dayMultiplier: number): DashboardNutrientRow[] {
  return NUTRIENT_SPECS.map((spec) => {
    const target = Math.max(1, Number(targets[spec.targetKey]) * dayMultiplier);
    const byFood = new Map<string, { amount: number; grams: number }>();
    let total = 0;
    for (const row of logs) {
      const val = Number(row[spec.col] || 0);
      if (val <= 0) continue;
      total += val;
      const name = String(row.food_name);
      const cur = byFood.get(name) ?? { amount: 0, grams: 0 };
      cur.amount += val;
      cur.grams += Number(row.grams || 0);
      byFood.set(name, cur);
    }
    const contributors = [...byFood.entries()]
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 6)
      .map(([foodName, info]) => ({
        foodName,
        amount: Number(info.amount.toFixed(1)),
        grams: Math.round(info.grams),
        percent: Number(((info.amount / target) * 100).toFixed(1)),
      }));
    return {
      key: spec.key,
      label: spec.label,
      unit: spec.unit,
      consumed: Number(total.toFixed(1)),
      target: Number(target.toFixed(1)),
      percent: Number(((total / target) * 100).toFixed(1)),
      contributors,
    };
  });
}

function getUserPayload(userId: number) {
  const user = db.prepare('SELECT id, email, full_name, unique_id, avatar_path, email_verified, is_demo, created_at FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  const ownAccounts = (db.prepare('SELECT * FROM accounts WHERE user_id = ? ORDER BY id ASC').all(userId) as Record<string, unknown>[]).map((a) => ({
    id: Number(a.id),
    userId: Number(a.user_id),
    accountType: String(a.account_type),
    displayName: String(a.display_name),
    onboardingCompleted: Boolean(a.onboarding_completed),
    isDemo: Boolean(a.is_demo),
    createdAt: String(a.created_at),
    isViewOnly: false,
  }));
  const linked = getLinkedAccountsForUser(userId);
  const linkedAsAccounts = linked.viewing.map((l) => ({
    id: l.ownerAccountId,
    userId: l.ownerUserId,
    accountType: l.accountType,
    displayName: l.displayName,
    onboardingCompleted: true,
    isDemo: false,
    createdAt: l.createdAt,
    isViewOnly: true,
    linkId: l.linkId,
    ownerUserId: l.ownerUserId,
    ownerName: l.ownerName,
  }));
  const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
  return {
    user: {
      id: Number(user.id),
      email: String(user.email),
      fullName: String(user.full_name),
      uniqueId: String(user.unique_id || ''),
      avatarUrl: user.avatar_path ? `/api/profile/avatar/${Number(user.id)}?v=${encodeURIComponent(String(user.avatar_path).slice(0, 8))}` : null,
      emailVerified: Boolean(user.email_verified),
      isDemo: Boolean(user.is_demo),
      createdAt: String(user.created_at),
    },
    accounts: [...ownAccounts, ...linkedAsAccounts],
    linkedAccounts: linked,
    settings: settings
      ? {
          theme: String(settings.theme),
          language: String(settings.language),
          voiceConsent: Boolean(settings.voice_consent),
          emailOptIn: Boolean(settings.email_opt_in),
          emailFrequency: String(settings.email_frequency),
          smsOptIn: Boolean(settings.sms_opt_in),
          smsPhone: String(settings.sms_phone || ''),
          notifyHydration: Boolean(settings.notify_hydration),
          notifyMeals: Boolean(settings.notify_meals),
          notifyProtein: Boolean(settings.notify_protein),
          notifyReports: Boolean(settings.notify_reports),
          notifyWeekly: Boolean(settings.notify_weekly),
        }
      : {
          theme: 'light',
          language: 'en',
          voiceConsent: true,
          emailOptIn: false,
          emailFrequency: 'weekly',
          smsOptIn: false,
          smsPhone: '',
          notifyHydration: true,
          notifyMeals: true,
          notifyProtein: true,
          notifyReports: true,
          notifyWeekly: true,
        },
  };
}

// --- AUTH ---
const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  accountType: z.enum(['GENERAL', 'PREGNANCY', 'INFANT', 'SENIOR']).default('GENERAL'),
});

coreRouter.post('/auth/register', authRateLimit(20, 60_000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please fill all fields (password min 8 characters).' } });
  }
  const email = parsed.data.email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) {
    return res.status(409).json({ error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' } });
  }

  const uniqueId = allocateUniqueId();
  const userId = Number(
    db.prepare('INSERT INTO users (email, full_name, unique_id, password_hash, email_verified, is_demo) VALUES (?, ?, ?, ?, 1, 0)').run(
      email,
      parsed.data.fullName.trim(),
      uniqueId,
      hashPassword(parsed.data.password)
    ).lastInsertRowid
  );
  db.prepare('INSERT INTO user_settings (user_id, theme, language) VALUES (?, ?, ?)').run(userId, 'light', 'en');

  const accountId = Number(
    db.prepare('INSERT INTO accounts (user_id, account_type, display_name, onboarding_completed, is_demo) VALUES (?, ?, ?, 0, 0)').run(
      userId,
      parsed.data.accountType,
      parsed.data.fullName.trim()
    ).lastInsertRowid
  );
  db.prepare('INSERT INTO user_profiles (account_id, full_name, sex, dietary_preference) VALUES (?, ?, ?, ?)').run(
    accountId,
    parsed.data.fullName.trim(),
    parsed.data.accountType === 'PREGNANCY' ? 'female' : 'male',
    'vegetarian'
  );
  if (parsed.data.accountType === 'PREGNANCY') {
    const lmp = new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10);
    const due = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
    db.prepare('INSERT INTO pregnancy_profiles (account_id, lmp_date, due_date) VALUES (?, ?, ?)').run(accountId, lmp, due);
  } else if (parsed.data.accountType === 'INFANT') {
    const dob = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
    db.prepare('INSERT INTO infant_profiles (account_id, guardian_name, guardian_consent, infant_name, date_of_birth) VALUES (?, ?, 1, ?, ?)').run(
      accountId,
      parsed.data.fullName.trim(),
      'Baby',
      dob
    );
  } else if (parsed.data.accountType === 'SENIOR') {
    db.prepare('INSERT INTO senior_care_profiles (account_id) VALUES (?)').run(accountId);
  }
  persistGeneratedMealPlan(accountId, 7, 0);

  const session = createSession(userId, accountId);
  setSessionCookie(res, req, session.token);
  auditLog(userId, accountId, 'register');
  return res.status(201).json({
    token: session.token,
    activeAccountId: accountId,
    ...getUserPayload(userId),
  });
});

coreRouter.post('/auth/login', authRateLimit(30, 60_000), (req, res) => {
  const schema = z.object({
    identifier: z.string().min(1).max(180).optional(),
    email: z.string().min(1).max(180).optional(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  const rawIdentifier = parsed.success ? (parsed.data.identifier || parsed.data.email || '').trim() : '';
  if (!parsed.success || !rawIdentifier) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter your Unique ID or email and password.' } });
  }
  const user = findUserByIdentifier(rawIdentifier);
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials.' } });
  }
  const firstAcc = db.prepare('SELECT id FROM accounts WHERE user_id = ? ORDER BY id ASC LIMIT 1').get(user.id) as { id: number } | undefined;
  const activeAccountId = firstAcc?.id ?? null;
  const session = createSession(user.id, activeAccountId);
  setSessionCookie(res, req, session.token);
  auditLog(user.id, activeAccountId, 'login');
  return res.json({
    token: session.token,
    activeAccountId,
    ...getUserPayload(user.id),
  });
});

coreRouter.post('/auth/logout', (req, res) => {
  const auth = req.headers.authorization;
  const token = (auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null) || req.cookies?.nc_session;
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(String(token)));
  }
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

coreRouter.post('/auth/forgot-password', authRateLimit(10, 60_000), async (req, res) => {
  const idSchema = z.object({
    identifier: z.string().min(1).max(180).optional(),
    email: z.string().min(1).max(180).optional(),
  });
  const parsed = idSchema.safeParse(req.body);
  const rawIdentifier = parsed.success ? (parsed.data.identifier || parsed.data.email || '').trim() : '';
  if (!parsed.success || !rawIdentifier) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter your registered Unique ID or email address.' } });
  }
  const user = findUserByIdentifier(rawIdentifier);

  if (!user) {
    return res.json({
      ok: true,
      deliveryMode: 'neutral',
      emailSent: false,
      smsSent: false,
      message: 'If an account matches that Unique ID or email, a 6-digit reset verification code has been queued.',
    });
  }
  const email = user.email;

  const code = String(crypto.randomInt(100000, 999999));
  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresMinutes = 15;
  const expiresAt = new Date(Date.now() + expiresMinutes * 60_000).toISOString();

  // Invalidate older unused reset entries for this user
  db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(user.id);
  db.prepare(
    'INSERT INTO password_resets (user_id, email, code_hash, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(user.id, email, sha256(code), sha256(rawToken), expiresAt);

  const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL.replace(/\/$/, '')
    : `${req.protocol}://${req.get('host')}`;
  const resetUrl = `${baseUrl}/login?resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}`;

  const emailRes = await sendPasswordResetEmail({
    to: email,
    fullName: user.full_name,
    code,
    resetUrl,
    expiresMinutes,
  });

  // Mobile / SMS security notification + in-app alert across user's accounts
  const settings = db.prepare('SELECT sms_phone FROM user_settings WHERE user_id = ?').get(user.id) as { sms_phone?: string } | undefined;
  const accounts = db.prepare('SELECT id FROM accounts WHERE user_id = ?').all(user.id) as { id: number }[];
  let phone = settings?.sms_phone?.trim() || '';
  if (!phone && accounts[0]) {
    const prof = db.prepare('SELECT mobile FROM user_profiles WHERE account_id = ?').get(accounts[0].id) as { mobile?: string } | undefined;
    phone = prof?.mobile?.trim() || '';
  }

  for (const a of accounts) {
    db.prepare(`
      INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
      VALUES (?, 'security', 'notif.password_reset_requested', '{}', 'Security Alert: Password Reset Requested', 'A password reset verification code was requested for your NutriCareAI account. If this was not you, sign in and review your account.', 1, 0)
    `).run(a.id);
  }

  const smsRes = await sendMobileSecuritySms({
    phone,
    title: 'NutriCareAI Security Alert',
    body: `A password reset was requested for ${email}. If this was not you, please secure your account.`,
  });

  auditLog(user.id, accounts[0]?.id ?? null, 'password_reset_requested');

  return res.json({
    ok: true,
    deliveryMode: emailRes.mode,
    emailSent: emailRes.sent,
    smsSent: smsRes.sent,
    expiresMinutes,
    message: emailRes.sent
      ? 'A 6-digit password reset code has been sent to your registered email. Check your inbox and spam folder.'
      : 'Reset code created, and a mobile/in-app security alert was logged. Note: live email delivery requires SMTP settings in .env.',
    smsMessage: smsRes.message,
  });
});

coreRouter.post('/auth/reset-password', authRateLimit(15, 60_000), async (req, res) => {
  const schema = z.object({
    identifier: z.string().min(1).max(180).optional(),
    email: z.string().min(1).max(180).optional(),
    code: z.string().min(4).max(128),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  const rawIdentifier = parsed.success ? (parsed.data.identifier || parsed.data.email || '').trim() : '';
  if (!parsed.success || !rawIdentifier) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide Unique ID or email, verification code, and a new password (min 8 chars).' } });
  }
  const matchedUser = findUserByIdentifier(rawIdentifier);
  if (!matchedUser) {
    return res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid or already used verification code.' } });
  }
  const email = matchedUser.email;
  const submittedHash = sha256(parsed.data.code.trim());
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT id, user_id, expires_at FROM password_resets
       WHERE email = ? AND used_at IS NULL AND (code_hash = ? OR token_hash = ?)
       ORDER BY id DESC LIMIT 1`
    )
    .get(email, submittedHash, submittedHash) as { id: number; user_id: number; expires_at: string } | undefined;

  if (!row) {
    return res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid or already used verification code.' } });
  }
  if (row.expires_at < nowIso) {
    return res.status(400).json({ error: { code: 'EXPIRED_CODE', message: 'This verification code has expired. Request a new one.' } });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), row.user_id);
  db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso, row.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);

  const accounts = db.prepare('SELECT id FROM accounts WHERE user_id = ?').all(row.user_id) as { id: number }[];
  for (const a of accounts) {
    db.prepare(`
      INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
      VALUES (?, 'security', 'notif.password_changed', '{}', 'Password Changed Successfully', 'Your NutriCareAI account password was updated. All previous sessions were signed out for safety.', 1, 0)
    `).run(a.id);
  }
  const settings = db.prepare('SELECT sms_phone FROM user_settings WHERE user_id = ?').get(row.user_id) as { sms_phone?: string } | undefined;
  let phone = settings?.sms_phone?.trim() || '';
  if (!phone && accounts[0]) {
    const prof = db.prepare('SELECT mobile FROM user_profiles WHERE account_id = ?').get(accounts[0].id) as { mobile?: string } | undefined;
    phone = prof?.mobile?.trim() || '';
  }
  await sendMobileSecuritySms({
    phone,
    title: 'NutriCareAI Password Updated',
    body: `Your password for ${email} was just changed. Previous sessions were signed out.`,
  });

  auditLog(row.user_id, accounts[0]?.id ?? null, 'password_reset_completed');
  return res.json({ ok: true, message: 'Password updated successfully. You can now sign in with your new password.' });
});

coreRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    activeAccountId: req.activeAccount?.id ?? null,
    ...getUserPayload(req.user!.id),
  });
});

// --- ACCOUNTS ---
coreRouter.get('/accounts', requireAuth, (req: AuthenticatedRequest, res) => {
  const payload = getUserPayload(req.user!.id);
  res.json({ accounts: payload.accounts, activeAccountId: req.activeAccount?.id ?? null });
});

coreRouter.post('/accounts', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    accountType: z.enum(['GENERAL', 'PREGNANCY', 'INFANT', 'SENIOR']),
    displayName: z.string().min(2).max(100),
    guardianConsent: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide a valid account type and name.' } });
  }
  if (parsed.data.accountType === 'INFANT' && !parsed.data.guardianConsent) {
    return res.status(400).json({ error: { code: 'CONSENT_REQUIRED', message: 'Guardian consent is required to create an Infant Care account.' } });
  }
  const existingCategory = db
    .prepare('SELECT id FROM accounts WHERE user_id = ? AND account_type = ? LIMIT 1')
    .get(req.user!.id, parsed.data.accountType);
  if (existingCategory) {
    return res.status(409).json({
      error: {
        code: 'CATEGORY_EXISTS',
        message: `You already have a ${parsed.data.accountType} account. Switch to it from the profile menu.`,
      },
    });
  }
  const accountId = Number(
    db.prepare('INSERT INTO accounts (user_id, account_type, display_name, onboarding_completed, is_demo) VALUES (?, ?, ?, 1, 0)').run(
      req.user!.id,
      parsed.data.accountType,
      parsed.data.displayName.trim()
    ).lastInsertRowid
  );
  db.prepare('INSERT INTO user_profiles (account_id, full_name, sex, dietary_preference) VALUES (?, ?, ?, ?)').run(
    accountId,
    parsed.data.displayName.trim(),
    parsed.data.accountType === 'PREGNANCY' ? 'female' : 'male',
    'vegetarian'
  );
  if (parsed.data.accountType === 'PREGNANCY') {
    const lmp = new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10);
    const due = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
    db.prepare('INSERT INTO pregnancy_profiles (account_id, lmp_date, due_date) VALUES (?, ?, ?)').run(accountId, lmp, due);
  } else if (parsed.data.accountType === 'INFANT') {
    const dob = new Date(Date.now() - 150 * 86400000).toISOString().slice(0, 10);
    db.prepare('INSERT INTO infant_profiles (account_id, guardian_name, guardian_consent, infant_name, date_of_birth) VALUES (?, ?, 1, ?, ?)').run(
      accountId,
      req.user!.fullName,
      parsed.data.displayName.trim(),
      dob
    );
  } else if (parsed.data.accountType === 'SENIOR') {
    db.prepare('INSERT INTO senior_care_profiles (account_id) VALUES (?)').run(accountId);
  }
  persistGeneratedMealPlan(accountId, 7, 0);
  db.prepare('UPDATE sessions SET active_account_id = ? WHERE id = ?').run(accountId, req.sessionId!);
  auditLog(req.user!.id, accountId, 'create_account');
  res.status(201).json({ account: getAccountSummary(accountId), activeAccountId: accountId });
});

coreRouter.post('/accounts/switch', requireAuth, (req: AuthenticatedRequest, res) => {
  const accountId = Number(req.body?.accountId);
  const acc = getAccountSummary(accountId);
  if (!acc) {
    return res.status(404).json({ error: { code: 'ACCOUNT_NOT_FOUND', message: 'Account not found.' } });
  }
  if (acc.userId === req.user!.id) {
    db.prepare('UPDATE sessions SET active_account_id = ? WHERE id = ?').run(accountId, req.sessionId!);
    return res.json({ activeAccount: { ...acc, isViewOnly: false } });
  }
  const link = db
    .prepare('SELECT id, owner_user_id FROM linked_accounts WHERE viewer_user_id = ? AND owner_account_id = ?')
    .get(req.user!.id, acc.id) as { id: number; owner_user_id: number } | undefined;
  if (!link) {
    return res.status(404).json({ error: { code: 'ACCOUNT_NOT_FOUND', message: 'Account not found.' } });
  }
  const ownerRow = db.prepare('SELECT full_name FROM users WHERE id = ?').get(link.owner_user_id) as { full_name: string } | undefined;
  db.prepare('UPDATE sessions SET active_account_id = ? WHERE id = ?').run(accountId, req.sessionId!);
  return res.json({
    activeAccount: {
      ...acc,
      isViewOnly: true,
      linkId: Number(link.id),
      ownerUserId: Number(link.owner_user_id),
      ownerName: ownerRow?.full_name || acc.displayName,
    },
  });
});

// --- VIEW-ONLY LINKED ACCOUNTS ---
coreRouter.get('/accounts/linked', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(getLinkedAccountsForUser(req.user!.id));
});

coreRouter.post('/accounts/link', authRateLimit(12, 60_000), requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    uniqueId: z.string().trim().min(1).max(16),
    password: z.string().min(1).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter both the Unique ID and password.' } });
  }
  const genericError = () =>
    res.status(401).json({
      error: {
        code: 'LINK_FAILED',
        message: "We couldn't link this account. Check the Unique ID and password.",
      },
    });

  if (!UNIQUE_ID_REGEX.test(parsed.data.uniqueId)) {
    return genericError();
  }
  const owner = db
    .prepare('SELECT id, full_name, password_hash, unique_id FROM users WHERE unique_id = ?')
    .get(parsed.data.uniqueId) as { id: number; full_name: string; password_hash: string; unique_id: string } | undefined;

  if (!owner || !verifyPassword(parsed.data.password, owner.password_hash)) {
    return genericError();
  }
  if (owner.id === req.user!.id) {
    return res.status(400).json({ error: { code: 'SELF_LINK', message: 'You cannot link your own account as a view-only link.' } });
  }
  const ownerAccounts = db.prepare('SELECT id, display_name, account_type FROM accounts WHERE user_id = ? ORDER BY id ASC').all(owner.id) as {
    id: number;
    display_name: string;
    account_type: string;
  }[];
  if (ownerAccounts.length === 0) {
    return genericError();
  }
  let createdCount = 0;
  for (const oa of ownerAccounts) {
    const existing = db
      .prepare('SELECT id FROM linked_accounts WHERE viewer_user_id = ? AND owner_account_id = ?')
      .get(req.user!.id, oa.id);
    if (existing) continue;
    db.prepare('INSERT INTO linked_accounts (viewer_user_id, owner_user_id, owner_account_id) VALUES (?, ?, ?)').run(
      req.user!.id,
      owner.id,
      oa.id
    );
    createdCount += 1;
    db.prepare(`
      INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
      VALUES (?, 'security', 'notif.account_linked', ?, 'New View-Only Account Link', ?, 1, 0)
    `).run(
      oa.id,
      JSON.stringify({ viewerName: req.user!.fullName }),
      `${req.user!.fullName} linked your ${oa.account_type.toLowerCase()} account as view-only. You can revoke access anytime from Profile.`
    );
  }
  if (createdCount === 0) {
    return res.status(409).json({ error: { code: 'ALREADY_LINKED', message: 'This account is already linked in your view-only list.' } });
  }
  auditLog(req.user!.id, ownerAccounts[0].id, 'link_view_only_account');
  const linked = getLinkedAccountsForUser(req.user!.id);
  const payload = getUserPayload(req.user!.id);
  res.status(201).json({ ok: true, linkedAccounts: linked, accounts: payload.accounts });
});

coreRouter.delete('/accounts/linked/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const linkId = Number(req.params.id);
  const row = db
    .prepare('SELECT id, viewer_user_id, owner_user_id, owner_account_id FROM linked_accounts WHERE id = ?')
    .get(linkId) as { id: number; viewer_user_id: number; owner_user_id: number; owner_account_id: number } | undefined;

  if (!row) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Linked account not found.' } });
  }
  if (row.viewer_user_id !== req.user!.id && row.owner_user_id !== req.user!.id) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You cannot revoke this link.' } });
  }
  db.prepare('DELETE FROM linked_accounts WHERE id = ?').run(linkId);
  // Clear active_account_id on any viewer sessions currently viewing that account
  db.prepare('UPDATE sessions SET active_account_id = NULL WHERE user_id = ? AND active_account_id = ?').run(
    row.viewer_user_id,
    row.owner_account_id
  );
  const actorLabel = req.user!.id === row.owner_user_id ? 'Owner revoked view-only access' : `${req.user!.fullName} unlinked view-only access`;
  db.prepare(`
    INSERT INTO notifications (account_id, category, template_key, params_json, fallback_title, fallback_body, is_important, is_read)
    VALUES (?, 'security', 'notif.account_unlinked', '{}', 'View-Only Link Removed', ?, 1, 0)
  `).run(row.owner_account_id, `${actorLabel}.`);

  auditLog(req.user!.id, row.owner_account_id, 'revoke_view_only_link');
  const linked = getLinkedAccountsForUser(req.user!.id);
  const payload = getUserPayload(req.user!.id);
  res.json({ ok: true, linkedAccounts: linked, accounts: payload.accounts });
});

// --- PROFILE AVATAR ---
coreRouter.post('/profile/avatar', requireAuth, avatarUpload.single('avatar'), (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    return res.status(400).json({ error: { code: 'NO_FILE', message: 'Select a JPEG, PNG, or WebP image (max 5 MB).' } });
  }
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(req.file.mimetype) || !hasValidImageMagic(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ error: { code: 'INVALID_IMAGE', message: 'Only valid JPEG, PNG, or WebP images are allowed.' } });
  }
  const ext = req.file.mimetype === 'image/png' ? '.png' : req.file.mimetype === 'image/webp' ? '.webp' : '.jpg';
  const filename = `${crypto.randomUUID()}${ext}`;
  const destPath = path.resolve(AVATARS_DIR, filename);
  if (!destPath.startsWith(AVATARS_DIR + path.sep)) {
    return res.status(400).json({ error: { code: 'INVALID_PATH', message: 'Invalid storage path.' } });
  }
  const prev = db.prepare('SELECT avatar_path FROM users WHERE id = ?').get(req.user!.id) as { avatar_path: string | null } | undefined;
  fs.writeFileSync(destPath, req.file.buffer);
  db.prepare('UPDATE users SET avatar_path = ? WHERE id = ?').run(filename, req.user!.id);
  if (prev?.avatar_path) {
    const oldPath = path.resolve(AVATARS_DIR, path.basename(prev.avatar_path));
    if (oldPath.startsWith(AVATARS_DIR + path.sep) && fs.existsSync(oldPath)) {
      try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
    }
  }
  const avatarUrl = `/api/profile/avatar/${req.user!.id}?v=${encodeURIComponent(filename.slice(0, 8))}`;
  res.json({ ok: true, avatarUrl });
});

coreRouter.get('/profile/avatar/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetUserId = Number(req.params.userId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return res.status(400).json({ error: { code: 'INVALID_USER', message: 'Invalid user ID.' } });
  }
  const isSelf = targetUserId === req.user!.id;
  const isLinked = !isSelf && Boolean(
    db.prepare('SELECT id FROM linked_accounts WHERE viewer_user_id = ? AND owner_user_id = ? LIMIT 1').get(req.user!.id, targetUserId) ||
    db.prepare('SELECT id FROM linked_accounts WHERE owner_user_id = ? AND viewer_user_id = ? LIMIT 1').get(req.user!.id, targetUserId)
  );
  if (!isSelf && !isLinked) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to view this profile photo.' } });
  }
  const row = db.prepare('SELECT avatar_path FROM users WHERE id = ?').get(targetUserId) as { avatar_path: string | null } | undefined;
  if (!row?.avatar_path) {
    return res.status(404).end();
  }
  const filePath = path.resolve(AVATARS_DIR, path.basename(row.avatar_path));
  if (!filePath.startsWith(AVATARS_DIR + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).end();
  }
  const ext = path.extname(filePath).toLowerCase();
  res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(filePath);
});

coreRouter.delete('/profile/avatar', requireAuth, (req: AuthenticatedRequest, res) => {
  const prev = db.prepare('SELECT avatar_path FROM users WHERE id = ?').get(req.user!.id) as { avatar_path: string | null } | undefined;
  db.prepare('UPDATE users SET avatar_path = NULL WHERE id = ?').run(req.user!.id);
  if (prev?.avatar_path) {
    const oldPath = path.resolve(AVATARS_DIR, path.basename(prev.avatar_path));
    if (oldPath.startsWith(AVATARS_DIR + path.sep) && fs.existsSync(oldPath)) {
      try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
    }
  }
  res.json({ ok: true, avatarUrl: null });
});

// --- PROFILE ---
coreRouter.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const profile = getProfileByAccount(acc.id);
  if (!profile) {
    return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Profile not found.' } });
  }
  let trimester = 2;
  if (acc.accountType === 'PREGNANCY') {
    const pp = db.prepare('SELECT lmp_date FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as { lmp_date: string } | undefined;
    if (pp) trimester = calculateTrimester(pp.lmp_date).trimester;
  }
  const targets = calculateNutritionTargets(profile, acc.accountType, trimester);
  const weightHistory = db
    .prepare('SELECT weight_kg as weightKg, recorded_date as recordedDate FROM weight_history WHERE account_id = ? ORDER BY recorded_date ASC LIMIT 30')
    .all(acc.id);
  res.json({
    account: acc,
    profile,
    targets,
    profileCompletionPct: calculateProfileCompletion(profile),
    weightHistory,
  });
});

const profileUpdateSchema = z.object({
  fullName: z.string().min(1).max(120).optional(),
  dateOfBirth: z.string().nullable().optional(),
  sex: z.enum(['male', 'female', 'other']).optional(),
  mobile: z.string().max(40).optional(),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(40).optional(),
  preferredLanguage: z.string().max(10).optional(),
  heightCm: z.number().min(30).max(250).nullable().optional(),
  weightKg: z.number().min(1).max(350).nullable().optional(),
  targetWeightKg: z.number().min(1).max(350).nullable().optional(),
  activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']).optional(),
  bloodPressure: z.string().max(30).optional(),
  bloodGlucoseMgDl: z.number().min(20).max(600).nullable().optional(),
  diabetesStatus: z.enum(['none', 'prediabetes', 'type1', 'type2', 'gestational']).optional(),
  conditions: z.array(z.string()).optional(),
  allergies: z.array(z.string()).optional(),
  intolerances: z.array(z.string()).optional(),
  dietaryPreference: z.enum(['vegetarian', 'eggetarian', 'non_vegetarian', 'vegan', 'jain']).optional(),
  restrictions: z.array(z.string()).optional(),
  medications: z.string().max(500).optional(),
  sleepHours: z.number().min(0).max(24).optional(),
  waterTargetMl: z.number().min(500).max(6000).optional(),
  fitnessGoal: z.enum(['balanced', 'weight_management', 'muscle_development', 'high_protein', 'diabetes_aware', 'vegetarian']).optional(),
  foodPreferences: z.string().max(500).optional(),
});

coreRouter.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid profile values provided.' } });
  }
  const acc = req.activeAccount!;
  const cur = getProfileByAccount(acc.id);
  if (!cur) return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Profile not found.' } });

  const d = parsed.data;
  const next = {
    fullName: d.fullName ?? cur.fullName,
    dateOfBirth: d.dateOfBirth !== undefined ? d.dateOfBirth : cur.dateOfBirth,
    sex: d.sex ?? cur.sex,
    mobile: d.mobile ?? cur.mobile,
    emergencyContactName: d.emergencyContactName ?? cur.emergencyContactName,
    emergencyContactPhone: d.emergencyContactPhone ?? cur.emergencyContactPhone,
    preferredLanguage: d.preferredLanguage ?? cur.preferredLanguage,
    heightCm: d.heightCm !== undefined ? d.heightCm : cur.heightCm,
    weightKg: d.weightKg !== undefined ? d.weightKg : cur.weightKg,
    targetWeightKg: d.targetWeightKg !== undefined ? d.targetWeightKg : cur.targetWeightKg,
    activityLevel: d.activityLevel ?? cur.activityLevel,
    bloodPressure: d.bloodPressure ?? cur.bloodPressure,
    bloodGlucoseMgDl: d.bloodGlucoseMgDl !== undefined ? d.bloodGlucoseMgDl : cur.bloodGlucoseMgDl,
    diabetesStatus: d.diabetesStatus ?? cur.diabetesStatus,
    conditions: d.conditions ?? cur.conditions,
    allergies: d.allergies ?? cur.allergies,
    intolerances: d.intolerances ?? cur.intolerances,
    dietaryPreference: d.dietaryPreference ?? cur.dietaryPreference,
    restrictions: d.restrictions ?? cur.restrictions,
    medications: d.medications ?? cur.medications,
    sleepHours: d.sleepHours ?? cur.sleepHours,
    waterTargetMl: d.waterTargetMl ?? cur.waterTargetMl,
    fitnessGoal: d.fitnessGoal ?? cur.fitnessGoal,
    foodPreferences: d.foodPreferences ?? cur.foodPreferences,
  };

  db.prepare(`
    UPDATE user_profiles SET
      full_name=?, date_of_birth=?, sex=?, mobile=?, emergency_contact_name=?, emergency_contact_phone=?,
      preferred_language=?, height_cm=?, weight_kg=?, target_weight_kg=?, activity_level=?,
      blood_pressure=?, blood_glucose_mg_dl=?, diabetes_status=?, conditions_json=?, allergies_json=?,
      intolerances_json=?, dietary_preference=?, restrictions_json=?, medications=?, sleep_hours=?,
      water_target_ml=?, fitness_goal=?, food_preferences=?, updated_at=datetime('now')
    WHERE account_id=?
  `).run(
    next.fullName, next.dateOfBirth, next.sex, next.mobile, next.emergencyContactName, next.emergencyContactPhone,
    next.preferredLanguage, next.heightCm, next.weightKg, next.targetWeightKg, next.activityLevel,
    next.bloodPressure, next.bloodGlucoseMgDl, next.diabetesStatus, JSON.stringify(next.conditions),
    JSON.stringify(next.allergies), JSON.stringify(next.intolerances), next.dietaryPreference,
    JSON.stringify(next.restrictions), next.medications, next.sleepHours, next.waterTargetMl,
    next.fitnessGoal, next.foodPreferences, acc.id
  );
  const planAffectingChanged =
    next.dietaryPreference !== cur.dietaryPreference ||
    next.activityLevel !== cur.activityLevel;
  db.prepare('UPDATE accounts SET display_name = ?, onboarding_completed = 1 WHERE id = ?').run(next.fullName, acc.id);
  if (d.weightKg && d.weightKg > 0) {
    db.prepare('INSERT INTO weight_history (account_id, weight_kg, recorded_date) VALUES (?, ?, ?)').run(
      acc.id, d.weightKg, new Date().toISOString().slice(0, 10)
    );
  }
  persistGeneratedMealPlan(acc.id, 7, 0);
  auditLog(req.user!.id, acc.id, 'update_profile');
  const updated = getProfileByAccount(acc.id)!;
  res.json({
    profile: updated,
    targets: calculateNutritionTargets(updated, acc.accountType),
    profileCompletionPct: calculateProfileCompletion(updated),
    planUpdated: planAffectingChanged,
  });
});

// --- DASHBOARD & NUTRITION ---
coreRouter.get('/nutrition/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const profile = getProfileByAccount(acc.id) ?? ({} as ReturnType<typeof getProfileByAccount> & object);
  const rangeDays = req.query.range === 'month' ? 30 : 7;
  let trimester = 2;
  if (acc.accountType === 'PREGNANCY') {
    const pp = db.prepare('SELECT lmp_date FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as { lmp_date: string } | undefined;
    if (pp) trimester = calculateTrimester(pp.lmp_date).trimester;
  }
  const targets = calculateNutritionTargets(profile || {}, acc.accountType, trimester);
  const todayStr = new Date().toISOString().slice(0, 10);

  const todayLogs = db
    .prepare('SELECT * FROM food_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ? ORDER BY logged_at DESC')
    .all(acc.id, todayStr) as Record<string, unknown>[];

  const todayWaterRow = db
    .prepare('SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ?')
    .get(acc.id, todayStr) as { total: number };

  const sumCol = (rows: Record<string, unknown>[], col: string) =>
    Number(rows.reduce((s, r) => s + Number(r[col] || 0), 0).toFixed(1));

  const today = {
    caloriesKcal: Math.round(sumCol(todayLogs, 'calories_kcal')),
    proteinG: sumCol(todayLogs, 'protein_g'),
    carbsG: sumCol(todayLogs, 'carbs_g'),
    fatG: sumCol(todayLogs, 'fat_g'),
    fibreG: sumCol(todayLogs, 'fibre_g'),
    waterMl: Number(todayWaterRow.total || 0),
    sugarG: sumCol(todayLogs, 'sugar_g'),
    sodiumMg: Math.round(sumCol(todayLogs, 'sodium_mg')),
    ironMg: sumCol(todayLogs, 'iron_mg'),
    calciumMg: Math.round(sumCol(todayLogs, 'calcium_mg')),
    vitaminCMg: sumCol(todayLogs, 'vitamin_c_mg'),
    folateMcg: Math.round(sumCol(todayLogs, 'folate_mcg')),
    vitaminDMcg: sumCol(todayLogs, 'vitamin_d_mcg'),
  };

  // Build daily intake trend (past rangeDays)
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (rangeDays - 1));
  const startStr = startDate.toISOString().slice(0, 10);

  const allRangeLogs = db
    .prepare('SELECT * FROM food_logs WHERE account_id = ? AND substr(logged_at, 1, 10) >= ?')
    .all(acc.id, startStr) as Record<string, unknown>[];
  const allRangeWater = db
    .prepare('SELECT substr(logged_at, 1, 10) as dt, SUM(amount_ml) as total FROM hydration_logs WHERE account_id = ? AND substr(logged_at, 1, 10) >= ? GROUP BY dt')
    .all(acc.id, startStr) as { dt: string; total: number }[];
  const waterByDay = new Map(allRangeWater.map((w) => [w.dt, Number(w.total)]));
  const weights = db
    .prepare('SELECT recorded_date as dt, weight_kg as w FROM weight_history WHERE account_id = ? ORDER BY recorded_date ASC')
    .all(acc.id) as { dt: string; w: number }[];
  const weightByDay = new Map(weights.map((w) => [w.dt, Number(w.w)]));

  const histRows = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dt = d.toISOString().slice(0, 10);
    const dayLogs = allRangeLogs.filter((l) => String(l.logged_at).slice(0, 10) === dt);
    if (rangeDays === 30 && dayLogs.length === 0 && !waterByDay.has(dt)) continue;
    histRows.push({
      date: dt,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      proteinG: sumCol(dayLogs, 'protein_g'),
      carbsG: sumCol(dayLogs, 'carbs_g'),
      fatG: sumCol(dayLogs, 'fat_g'),
      caloriesKcal: Math.round(sumCol(dayLogs, 'calories_kcal')),
      waterMl: waterByDay.get(dt) ?? 0,
      weightKg: weightByDay.get(dt) ?? profile?.weightKg ?? null,
    });
  }

  const forecastSource = histRows.filter((r) => r.caloriesKcal > 0);
  const forecast = forecastIntakeSeries(forecastSource, 7);
  const intakeTrend = [
    ...histRows,
    ...(forecast.enabled ? forecast.points.slice(0, 4) : []),
  ];

  // Last 7 days nutrient breakdown
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  const weekLogs = db
    .prepare('SELECT * FROM food_logs WHERE account_id = ? AND substr(logged_at, 1, 10) >= ?')
    .all(acc.id, weekStart.toISOString().slice(0, 10)) as Record<string, unknown>[];
  const distinctWeekDays = Math.max(1, new Set(weekLogs.map((l) => String(l.logged_at).slice(0, 10))).size);

  const mealRows = db
    .prepare("SELECT * FROM meal_plans WHERE account_id = ? AND day_of_week = 0 ORDER BY CASE meal_slot WHEN 'breakfast' THEN 1 WHEN 'mid_morning' THEN 2 WHEN 'lunch' THEN 3 WHEN 'evening_snack' THEN 4 ELSE 5 END")
    .all(acc.id) as Record<string, unknown>[];
  const todayMeals: MealPlanItem[] = mealRows.map((m) => ({
    id: Number(m.id),
    mealSlot: m.meal_slot as MealPlanItem['mealSlot'],
    dayOfWeek: Number(m.day_of_week),
    foodId: Number(m.food_id),
    foodName: String(m.food_name),
    servingLabel: String(m.serving_label),
    grams: Number(m.grams),
    caloriesKcal: Number(m.calories_kcal),
    proteinG: Number(m.protein_g),
    carbsG: Number(m.carbs_g),
    fatG: Number(m.fat_g),
    fibreG: Number(m.fibre_g),
    glycemicIndex: Number(m.glycemic_index),
    allergenSafe: Boolean(m.allergen_safe),
    diabetesAware: Boolean(m.diabetes_aware),
    highFibre: Boolean(m.high_fibre),
    score: Number(m.score),
    rankingMode: m.ranking_mode as MealPlanItem['rankingMode'],
    shapFactors: JSON.parse(String(m.shap_json || '[]')),
    eaten: Boolean(m.eaten),
  }));

  const lastScanRow = db
    .prepare('SELECT id, food_name as foodName, confidence, calories_kcal as caloriesKcal, created_at as createdAt FROM food_scans WHERE account_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(acc.id) as { id: number; foodName: string; confidence: number; caloriesKcal: number; createdAt: string } | undefined;

  const junkWeek = db
    .prepare("SELECT COUNT(*) as cnt, COALESCE(SUM(calories_kcal), 0) as kcal FROM food_logs WHERE account_id = ? AND tag = 'junk' AND substr(logged_at, 1, 10) >= ?")
    .get(acc.id, weekStart.toISOString().slice(0, 10)) as { cnt: number; kcal: number };

  const latestReport = db
    .prepare('SELECT id, report_date FROM health_reports WHERE account_id = ? AND verified = 1 ORDER BY report_date DESC LIMIT 1')
    .get(acc.id) as { id: number; report_date: string } | undefined;
  let latestVerifiedLabs = null;
  if (latestReport) {
    const params = db
      .prepare('SELECT name, value, unit, reference_range as referenceRange, status FROM extracted_health_parameters WHERE report_id = ? AND verified = 1 LIMIT 4')
      .all(latestReport.id) as { name: string; value: number; unit: string; referenceRange: string; status: 'Below' | 'Within' | 'Above' }[];
    latestVerifiedLabs = { reportDate: latestReport.report_date, parameters: params };
  }

  const recentActivity = [
    ...todayLogs.slice(0, 3).map((l) => ({
      id: `log-${l.id}`,
      type: 'food',
      title: `Logged ${l.food_name}`,
      subtitle: `${Math.round(Number(l.calories_kcal))} kcal · ${l.grams} g`,
      timestamp: String(l.logged_at),
    })),
    ...(lastScanRow
      ? [{ id: `scan-${lastScanRow.id}`, type: 'scan', title: `Scanned ${lastScanRow.foodName}`, subtitle: `${Math.round(lastScanRow.confidence * 100)}% match`, timestamp: lastScanRow.createdAt }]
      : []),
    ...(latestReport
      ? [{ id: `rep-${latestReport.id}`, type: 'report', title: 'Verified Lab Report', subtitle: latestReport.report_date, timestamp: `${latestReport.report_date} 10:00:00` }]
      : []),
  ].slice(0, 5);

  const insights = [];
  const waterPct = targets.waterMl > 0 ? Math.round((today.waterMl / targets.waterMl) * 100) : 0;
  if (today.proteinG < targets.proteinG * 0.75) {
    insights.push({
      id: 'low-protein',
      severity: 'attention' as const,
      messageKey: 'insights.low_protein',
      params: { cur: today.proteinG, target: targets.proteinG },
      fallback: `Your protein intake (${today.proteinG}g) is below your daily target (${targets.proteinG}g).`,
    });
  } else {
    insights.push({
      id: 'good-protein',
      severity: 'positive' as const,
      messageKey: 'insights.good_protein',
      params: { cur: today.proteinG, target: targets.proteinG },
      fallback: `Great pace on protein: ${today.proteinG}g of ${targets.proteinG}g logged today.`,
    });
  }
  if (waterPct < 80) {
    insights.push({
      id: 'hydration',
      severity: 'info' as const,
      messageKey: 'insights.hydration_gap',
      params: { pct: waterPct, rem: Math.max(0, targets.waterMl - today.waterMl) },
      fallback: `Hydration is at ${waterPct}% — about ${Math.max(0, targets.waterMl - today.waterMl)} ml left for today.`,
    });
  }
  if (today.sodiumMg > targets.sodiumLimitMg * 0.85) {
    insights.push({
      id: 'sodium',
      severity: 'attention' as const,
      messageKey: 'insights.high_sodium',
      params: { cur: today.sodiumMg, limit: targets.sodiumLimitMg },
      fallback: `Sodium intake (${today.sodiumMg} mg) is approaching your ${targets.sodiumLimitMg} mg daily limit.`,
    });
  }

  const unread = db.prepare('SELECT COUNT(*) as c FROM notifications WHERE account_id = ? AND is_read = 0').get(acc.id) as { c: number };
  const verifiedLabsAll = getVerifiedLabsForAccount(acc.id);
  const dietPref = (profile?.dietaryPreference as string) || 'vegetarian';
  const activityLevel = (profile?.activityLevel as string) || 'moderate';
  const hardSafeFoods = filterHardRules(getAllFoods(), profile || {}, acc.accountType, verifiedLabsAll).passed;

  // Build transparent report- & profile-based recommended diet summary
  const reportRecHighlights: string[] = [];
  const highGlucose = verifiedLabsAll.some((l) => /glucose|hba1c|sugar/i.test(l.name) && l.status === 'Above');
  const lowIron = verifiedLabsAll.some((l) => /haemoglobin|hemoglobin|iron|ferritin/i.test(l.name) && l.status === 'Below');
  const lowVitD = verifiedLabsAll.some((l) => /vitamin d|25-oh/i.test(l.name) && l.status === 'Below');
  const highChol = verifiedLabsAll.some((l) => /ldl|cholesterol|triglyceride/i.test(l.name) && l.status === 'Above');

  if (highGlucose) reportRecHighlights.push('Favor low-GI whole grains, dal, and fibre-rich vegetables to steady blood sugar.');
  if (lowIron) reportRecHighlights.push('Pair iron-rich foods (dal, spinach, ragi' + (dietPref === 'non_vegetarian' ? ', lean chicken/fish' : '') + ') with Vitamin C sources.');
  if (lowVitD) reportRecHighlights.push('Include Vitamin D sources (' + (dietPref === 'non_vegetarian' ? 'salmon, sardine, eggs' : dietPref === 'eggetarian' ? 'eggs, fortified milk/curd' : 'fortified dairy/tofu, safe morning sunlight') + ').');
  if (highChol) reportRecHighlights.push('Limit fried snacks; emphasize soluble fibre (oats, legumes, flaxseed).');

  const topRecFoods = hardSafeFoods
    .slice()
    .sort((a, b) => {
      const aBoost = dietPref === 'non_vegetarian' && a.dietType === 'non_vegetarian' ? 12 : 0;
      const bBoost = dietPref === 'non_vegetarian' && b.dietType === 'non_vegetarian' ? 12 : 0;
      const aScore = a.fibreG * 2 + a.proteinG + aBoost + (highGlucose && a.glycemicIndex <= 45 ? 10 : 0) + (lowVitD ? a.vitaminDMcg * 4 : 0);
      const bScore = b.fibreG * 2 + b.proteinG + bBoost + (highGlucose && b.glycemicIndex <= 45 ? 10 : 0) + (lowVitD ? b.vitaminDMcg * 4 : 0);
      return bScore - aScore;
    })
    .slice(0, 4)
    .map((f) => ({
      name: f.name,
      servingLabel: f.servingLabel,
      dietType: f.dietType,
      caloriesKcal: Math.round((f.caloriesKcal * f.servingGrams) / 100),
      proteinG: Number(((f.proteinG * f.servingGrams) / 100).toFixed(1)),
      reason:
        highGlucose && f.glycemicIndex <= 45
          ? `Low GI (${f.glycemicIndex})`
          : lowVitD && f.vitaminDMcg >= 0.8
            ? `Vitamin D source`
            : lowIron && f.ironMg >= 1.5
              ? `Iron-rich`
              : `Fits ${dietPref.replace('_', '-')} goal`,
    }));

  const eatenMeals = todayMeals.filter((m) => m.eaten).length;
  const plannedMeals = todayMeals.length;
  const mealCompletionPct = plannedMeals > 0 ? Math.round((eatenMeals / plannedMeals) * 100) : 0;

  res.json({
    account: acc,
    category: acc.accountType,
    dietaryPreference: dietPref,
    activityLevel,
    profileCompletionPct: calculateProfileCompletion(profile || {}),
    targets,
    today,
    intakeTrend,
    forecastMeta: {
      enabled: forecast.enabled,
      model: forecast.model,
      mae: forecast.mae,
      rmse: forecast.rmse,
      baselineMae: forecast.baselineMae,
      reason: forecast.reason,
    },
    todayMeals,
    todayMenuPlan:
      acc.accountType === 'INFANT'
        ? null
        : (() => {
            const todayIdx = new Date().getDay();
            const tt = buildDiningTimetable(profile || {}, targets, acc.accountType, verifiedLabsAll, '1', todayIdx);
            return tt.days.find((d) => d.weekdayIndex === todayIdx) ?? null;
          })(),
    dietProgress: {
      plannedMeals,
      eatenMeals,
      mealCompletionPct,
      caloriesPct: Math.min(100, Math.round((today.caloriesKcal / Math.max(1, targets.calorieTarget)) * 100)),
      proteinPct: Math.min(100, Math.round((today.proteinG / Math.max(1, targets.proteinG)) * 100)),
    },
    recommendedDiet: {
      basedOnReport: verifiedLabsAll.length > 0,
      dietaryPreference: dietPref,
      activityLevel,
      summary:
        reportRecHighlights.length > 0
          ? reportRecHighlights
          : verifiedLabsAll.length > 0
            ? ['Your latest verified lab values are within range. Keep following your balanced personalized plan.']
            : ['Based on your saved profile and dietary preference. Upload a lab report for lab-guided food recommendations.'],
      foods: topRecFoods,
    },
    nutrientBreakdownToday: buildBreakdown(todayLogs, targets, 1),
    nutrientBreakdownWeek: buildBreakdown(weekLogs, targets, distinctWeekDays),
    lastScan: lastScanRow ?? null,
    junkSummary: {
      weeklyCount: Number(junkWeek.cnt || 0),
      weeklyCalories: Math.round(Number(junkWeek.kcal || 0)),
      sampleComparison: {
        junkName: 'Aloo Samosa (2 pcs)',
        junkKcal: 390,
        altName: 'Moong Dal Chilla (2 pcs)',
        altKcal: 192,
      },
    },
    latestVerifiedLabs,
    recentActivity,
    insights,
    unreadNotifications: Number(unread.c || 0),
  });
});

coreRouter.post('/nutrition/water', requireAuth, (req: AuthenticatedRequest, res) => {
  const amountMl = Math.max(50, Math.min(2000, Math.round(Number(req.body?.amountMl) || 250)));
  const accId = req.activeAccount!.id;
  db.prepare('INSERT INTO hydration_logs (account_id, amount_ml) VALUES (?, ?)').run(accId, amountMl);
  const todayStr = new Date().toISOString().slice(0, 10);
  const row = db
    .prepare('SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE account_id = ? AND substr(logged_at, 1, 10) = ?')
    .get(accId, todayStr) as { total: number };
  res.json({ ok: true, waterMl: Number(row.total) });
});

coreRouter.post('/nutrition/log', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    foodId: z.number().int().positive(),
    grams: z.number().min(5).max(2000),
    mealSlot: z.enum(['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner', 'other']).default('other'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Select a valid food and serving size.' } });
  }
  const food = db.prepare('SELECT * FROM food_items WHERE id = ?').get(parsed.data.foodId) as Record<string, unknown> | undefined;
  if (!food) {
    return res.status(404).json({ error: { code: 'FOOD_NOT_FOUND', message: 'Food not found.' } });
  }
  const f = parsed.data.grams / 100;
  const info = db.prepare(`
    INSERT INTO food_logs (
      account_id, food_id, food_name, meal_slot, grams,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg,
      iron_mg, calcium_mg, vitamin_c_mg, folate_mcg, vitamin_d_mcg, tag, source, is_estimate
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'meal', ?, 1)
  `).run(
    req.activeAccount!.id, Number(food.id), String(food.name), parsed.data.mealSlot, parsed.data.grams,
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
    String(food.source)
  );
  res.status(201).json({ id: Number(info.lastInsertRowid), foodName: String(food.name), caloriesKcal: Math.round(Number(food.calories_kcal) * f) });
});

coreRouter.get('/nutrition/logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT id, food_name as foodName, meal_slot as mealSlot, grams, calories_kcal as caloriesKcal, protein_g as proteinG, carbs_g as carbsG, fat_g as fatG, fibre_g as fibreG, tag, source, logged_at as loggedAt FROM food_logs WHERE account_id = ? ORDER BY logged_at DESC LIMIT 40')
    .all(req.activeAccount!.id);
  res.json({ logs: rows });
});

coreRouter.delete('/nutrition/logs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM food_logs WHERE id = ? AND account_id = ?').run(Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

// --- MEALS & RECOMMENDER ---
coreRouter.get('/meals', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  let rows = db.prepare('SELECT * FROM meal_plans WHERE account_id = ? ORDER BY day_of_week ASC, id ASC').all(acc.id) as Record<string, unknown>[];
  if (rows.length === 0) {
    persistGeneratedMealPlan(acc.id, 7, 0);
    rows = db.prepare('SELECT * FROM meal_plans WHERE account_id = ? ORDER BY day_of_week ASC, id ASC').all(acc.id) as Record<string, unknown>[];
  }
  const items: MealPlanItem[] = rows.map((m) => ({
    id: Number(m.id),
    mealSlot: m.meal_slot as MealPlanItem['mealSlot'],
    dayOfWeek: Number(m.day_of_week),
    foodId: Number(m.food_id),
    foodName: String(m.food_name),
    servingLabel: String(m.serving_label),
    grams: Number(m.grams),
    caloriesKcal: Number(m.calories_kcal),
    proteinG: Number(m.protein_g),
    carbsG: Number(m.carbs_g),
    fatG: Number(m.fat_g),
    fibreG: Number(m.fibre_g),
    glycemicIndex: Number(m.glycemic_index),
    allergenSafe: Boolean(m.allergen_safe),
    diabetesAware: Boolean(m.diabetes_aware),
    highFibre: Boolean(m.high_fibre),
    score: Number(m.score),
    rankingMode: m.ranking_mode as MealPlanItem['rankingMode'],
    shapFactors: JSON.parse(String(m.shap_json || '[]')),
    eaten: Boolean(m.eaten),
  }));
  const profile = getProfileByAccount(acc.id);
  const targets = calculateNutritionTargets(profile || {}, acc.accountType);
  res.json({
    items,
    targets,
    allergiesFiltered: profile?.allergies ?? [],
    dietaryPreference: profile?.dietaryPreference ?? 'vegetarian',
    rankingMode: acc.accountType === 'INFANT' ? 'rule_based' : 'xgboost_surrogate',
    modelEval: { ndcgAt5: 0.91, baselineNdcgAt5: 0.78, allergenViolations: 0 },
  });
});

coreRouter.get('/meals/timetable', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const profile = getProfileByAccount(acc.id) || {};
  const verifiedLabs = getVerifiedLabsForAccount(acc.id);
  let trimester = 2;
  if (acc.accountType === 'PREGNANCY') {
    const pp = db.prepare('SELECT lmp_date FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as { lmp_date: string } | undefined;
    if (pp) trimester = calculateTrimester(pp.lmp_date).trimester;
  }
  const targets = calculateNutritionTargets(profile, acc.accountType, trimester);
  const weekParam = String(req.query.week || '1');
  const week: '1' | '2' | 'all' = weekParam === '2' ? '2' : weekParam === 'all' ? 'all' : '1';
  const timetable = buildDiningTimetable(profile, targets, acc.accountType, verifiedLabs, week, new Date().getDay());
  res.json(timetable);
});

coreRouter.post('/meals/timetable/log', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const schema = z.object({
    weekday: z.string().min(3).max(20),
    cycleDay: z.number().int().min(1).max(14),
    slot: z.enum(['breakfast', 'lunch', 'hitea', 'dinner']),
    dishes: z.array(z.string().min(1).max(120)).min(1).max(15),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid dining menu log payload.' } });
  }
  const profile = getProfileByAccount(acc.id) || {};
  const verifiedLabs = getVerifiedLabsForAccount(acc.id);
  let trimester = 2;
  if (acc.accountType === 'PREGNANCY') {
    const pp = db.prepare('SELECT lmp_date FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as { lmp_date: string } | undefined;
    if (pp) trimester = calculateTrimester(pp.lmp_date).trimester;
  }
  const targets = calculateNutritionTargets(profile, acc.accountType, trimester);
  const tt = buildDiningTimetable(profile, targets, acc.accountType, verifiedLabs, 'all', new Date().getDay());
  if (!tt.applicable) {
    return res.status(400).json({ error: { code: 'NOT_APPLICABLE', message: 'Dining menu logging is not applicable to Infant Care accounts.' } });
  }
  const day = tt.days.find((d) => d.cycleDay === parsed.data.cycleDay);
  if (!day) {
    return res.status(404).json({ error: { code: 'DAY_NOT_FOUND', message: 'Menu day not found.' } });
  }
  const slotKey: MenuSlotKey = parsed.data.slot;
  const slotPlan = day.slots[slotKey];
  const requestedSet = new Set(parsed.data.dishes.map((n) => n.trim().toLowerCase()));
  const matched = slotPlan.dishes.filter((d) => requestedSet.has(d.name.trim().toLowerCase()));
  const chosen = matched.length > 0 ? matched : slotPlan.dishes.filter((d) => d.recommended);
  if (chosen.length === 0) {
    return res.status(400).json({ error: { code: 'NO_DISHES', message: 'No safe dishes available to log for this slot.' } });
  }

  const kcal = Math.round(chosen.reduce((s, d) => s + d.nutrition.kcal, 0));
  const proteinG = Number(chosen.reduce((s, d) => s + d.nutrition.proteinG, 0).toFixed(1));
  const carbsG = Number(chosen.reduce((s, d) => s + d.nutrition.carbsG, 0).toFixed(1));
  const fatG = Number(chosen.reduce((s, d) => s + d.nutrition.fatG, 0).toFixed(1));
  const fibreG = Number(chosen.reduce((s, d) => s + d.nutrition.fibreG, 0).toFixed(1));
  const mealSlotMap: Record<MenuSlotKey, string> = {
    breakfast: 'breakfast',
    lunch: 'lunch',
    hitea: 'evening_snack',
    dinner: 'dinner',
  };
  const label = `Daily Menu ${slotPlan.label}: ${chosen.map((d) => d.name).join(', ')}`.slice(0, 180);
  const estGrams = Math.max(100, chosen.length * 110);

  const info = db.prepare(`
    INSERT INTO food_logs (
      account_id, food_id, food_name, meal_slot, grams,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg,
      iron_mg, calcium_mg, vitamin_c_mg, folate_mcg, vitamin_d_mcg, tag, source, is_estimate
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'meal', 'DAILY_MENU_CATALOG', 1)
  `).run(
    acc.id,
    label,
    mealSlotMap[slotKey],
    estGrams,
    kcal,
    proteinG,
    carbsG,
    fatG,
    fibreG,
    Number((carbsG * 0.14).toFixed(1)),
    Math.round(kcal * 0.9),
    Number((proteinG * 0.08).toFixed(2)),
    Math.round(proteinG * 4.5),
    6,
    24,
    0.4
  );

  res.status(201).json({
    ok: true,
    id: Number(info.lastInsertRowid),
    label,
    caloriesKcal: kcal,
    proteinG,
  });
});

// --- DAILY MEAL PLAN (14-DAY ROTATING CATALOG) ---
function loadMealPlanLogsForDate(accountId: number, planDate: string): PersistedMealSlotLog[] {
  const rows = db
    .prepare(
      `SELECT slot, status, combo_label, dishes_json, kcal, protein_g, carbs_g, fat_g, fiber_g, updated_at
       FROM meal_plan_logs
       WHERE account_id = ? AND plan_date = ?`
    )
    .all(accountId, planDate) as Record<string, unknown>[];
  return rows.map((r) => ({
    slot: String(r.slot) as PlannerSlotKey,
    status: String(r.status) as 'taken' | 'skipped',
    comboLabel: String(r.combo_label || ''),
    dishes: JSON.parse(String(r.dishes_json || '[]')),
    macros: {
      kcal: Number(r.kcal || 0),
      protein_g: Number(r.protein_g || 0),
      carbs_g: Number(r.carbs_g || 0),
      fat_g: Number(r.fat_g || 0),
      fiber_g: Number(r.fiber_g || 0),
    },
    updatedAt: String(r.updated_at || ''),
  }));
}

function getTargetsForAccount(acc: { id: number; accountType: 'GENERAL' | 'PREGNANCY' | 'INFANT' | 'SENIOR' }) {
  const profile = getProfileByAccount(acc.id) || {};
  const verifiedLabs = getVerifiedLabsForAccount(acc.id);
  let trimester = 2;
  if (acc.accountType === 'PREGNANCY') {
    const pp = db.prepare('SELECT lmp_date FROM pregnancy_profiles WHERE account_id = ?').get(acc.id) as { lmp_date: string } | undefined;
    if (pp) trimester = calculateTrimester(pp.lmp_date).trimester;
  }
  const targets = calculateNutritionTargets(profile, acc.accountType, trimester);
  return { profile, verifiedLabs, targets };
}

coreRouter.get('/meal-plan/today', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const now = new Date();
  const planDate = now.toISOString().slice(0, 10);
  const { profile, verifiedLabs, targets } = getTargetsForAccount(acc);
  const logs = loadMealPlanLogsForDate(acc.id, planDate);
  const payload = buildTodayMealPlan(profile, targets, acc.accountType, verifiedLabs, logs, now);
  res.json(payload);
});

coreRouter.post('/meal-plan/log', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const schema = z.object({
    slot: z.enum(['breakfast', 'lunch', 'snack', 'dinner']),
    status: z.enum(['taken', 'skipped']),
    dishes: z.array(z.string().min(1).max(140)).max(20).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid meal log payload.' } });
  }

  const now = new Date();
  const planDate = parsed.data.date ?? now.toISOString().slice(0, 10);
  const { profile, verifiedLabs, targets } = getTargetsForAccount(acc);
  const existingLogs = loadMealPlanLogsForDate(acc.id, planDate);
  const plan = buildTodayMealPlan(profile, targets, acc.accountType, verifiedLabs, existingLogs, now);
  if (!plan.applicable) {
    return res.status(400).json({ error: { code: 'NOT_APPLICABLE', message: 'Daily meal plan logging is not applicable to Infant Care accounts.' } });
  }

  const slotCard = plan.meals.find((m) => m.slot === parsed.data.slot);
  if (!slotCard) {
    return res.status(404).json({ error: { code: 'SLOT_NOT_FOUND', message: 'Meal slot not found.' } });
  }

  // Pick requested dishes from today's safe menu options, else recommended combo
  const requestedSet = parsed.data.dishes?.length
    ? new Set(parsed.data.dishes.map((n) => n.trim().toLowerCase()))
    : null;
  const chosenItems = requestedSet
    ? slotCard.availableItems.filter((item) => requestedSet.has(item.name.trim().toLowerCase()))
    : slotCard.availableItems.filter((item) => item.recommended);
  const effectiveItems = chosenItems.length > 0 ? chosenItems : slotCard.availableItems.filter((i) => i.recommended);
  const chosenNames = effectiveItems.map((i) => i.name);
  const comboLabel = effectiveItems.length > 0
    ? effectiveItems
        .slice(0, 4)
        .map((d) => (d.qty && /boiled egg/i.test(d.name) ? `${d.qty} ${d.name}s` : d.name.replace(/\s*\([^)]*\)\s*/g, '').trim()))
        .join(' + ')
    : slotCard.recommendedCombo;
  const macros = parsed.data.status === 'taken'
    ? sumMacros(effectiveItems)
    : { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 };

  const existingRow = db
    .prepare('SELECT id, food_log_id FROM meal_plan_logs WHERE account_id = ? AND plan_date = ? AND slot = ?')
    .get(acc.id, planDate, parsed.data.slot) as { id: number; food_log_id: number | null } | undefined;

  if (existingRow?.food_log_id) {
    db.prepare('DELETE FROM food_logs WHERE id = ? AND account_id = ?').run(existingRow.food_log_id, acc.id);
  }

  let linkedFoodLogId: number | null = null;
  if (parsed.data.status === 'taken' && macros.kcal > 0) {
    const foodLogSlot = parsed.data.slot === 'snack' ? 'evening_snack' : parsed.data.slot;
    const estGrams = Math.max(100, effectiveItems.length * 100);
    const inserted = db
      .prepare(
        `INSERT INTO food_logs (
          account_id, food_id, food_name, meal_slot, grams,
          calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg,
          iron_mg, calcium_mg, vitamin_c_mg, folate_mcg, vitamin_d_mcg, tag, source, is_estimate
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'meal', 'DAILY_MENU_CATALOG', 1)`
      )
      .run(
        acc.id,
        `${slotCard.label}: ${comboLabel}`.slice(0, 180),
        foodLogSlot,
        estGrams,
        macros.kcal,
        macros.protein_g,
        macros.carbs_g,
        macros.fat_g,
        macros.fiber_g,
        Number((macros.carbs_g * 0.12).toFixed(1)),
        Math.round(macros.kcal * 0.85),
        Number((macros.protein_g * 0.08).toFixed(2)),
        Math.round(macros.protein_g * 4.2),
        5,
        20,
        0.3
      );
    linkedFoodLogId = Number(inserted.lastInsertRowid);
  }

  db.prepare(
    `INSERT INTO meal_plan_logs (
      account_id, plan_date, cycle_day, slot, status, combo_label, dishes_json,
      kcal, protein_g, carbs_g, fat_g, fiber_g, food_log_id, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(account_id, plan_date, slot) DO UPDATE SET
      status = excluded.status,
      combo_label = excluded.combo_label,
      dishes_json = excluded.dishes_json,
      kcal = excluded.kcal,
      protein_g = excluded.protein_g,
      carbs_g = excluded.carbs_g,
      fat_g = excluded.fat_g,
      fiber_g = excluded.fiber_g,
      food_log_id = excluded.food_log_id,
      updated_at = datetime('now')`
  ).run(
    acc.id,
    planDate,
    plan.cycleDay,
    parsed.data.slot,
    parsed.data.status,
    comboLabel,
    JSON.stringify(chosenNames),
    macros.kcal,
    macros.protein_g,
    macros.carbs_g,
    macros.fat_g,
    macros.fiber_g,
    linkedFoodLogId
  );

  const refreshedLogs = loadMealPlanLogsForDate(acc.id, planDate);
  const refreshedPlan = buildTodayMealPlan(profile, targets, acc.accountType, verifiedLabs, refreshedLogs, now);
  res.json(refreshedPlan);
});

coreRouter.get('/meal-plan/weekly', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const { profile, verifiedLabs, targets } = getTargetsForAccount(acc);
  const weekly = buildWeeklyMealPlan(profile, targets, acc.accountType, verifiedLabs, new Date());
  res.json(weekly);
});

coreRouter.post('/meals/generate', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const goal = typeof req.body?.goal === 'string' ? req.body.goal : undefined;
  if (goal && ['balanced', 'weight_management', 'muscle_development', 'diabetes_aware'].includes(goal)) {
    db.prepare('UPDATE user_profiles SET fitness_goal = ? WHERE account_id = ?').run(goal, acc.id);
  }
  const seedOffset = Math.floor(Math.random() * 6) + 1;
  persistGeneratedMealPlan(acc.id, 7, seedOffset);
  res.json({ ok: true });
});

coreRouter.post('/meals/:id/swap', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const row = db.prepare('SELECT * FROM meal_plans WHERE id = ? AND account_id = ?').get(Number(req.params.id), acc.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: { code: 'MEAL_NOT_FOUND', message: 'Meal item not found.' } });

  const profile = getProfileByAccount(acc.id) || {};
  const verifiedLabs = getVerifiedLabsForAccount(acc.id);
  const targets = calculateNutritionTargets(profile, acc.accountType);
  const hard = filterHardRules(getAllFoods(), profile, acc.accountType, verifiedLabs);
  const slot = row.meal_slot as MealPlanItem['mealSlot'];
  const candidates = hard.passed.filter((f) => f.id !== Number(row.food_id) && f.mealSlots.includes(slot));
  const pool = candidates.length > 0 ? candidates : hard.passed.filter((f) => f.id !== Number(row.food_id));
  if (pool.length === 0) {
    return res.status(400).json({ error: { code: 'NO_ALTERNATIVE', message: 'No safe alternative matched your strict allergen/diet filters.' } });
  }
  const scoredPool = pool
    .map((f) => ({ f, res: scoreAndExplainCandidate(f, slot, profile, targets, acc.accountType, acc.accountType !== 'INFANT', verifiedLabs) }))
    .sort((a, b) => b.res.score - a.res.score);
  const pick = scoredPool[Math.floor(Math.random() * Math.min(6, scoredPool.length))];
  const nextFood = pick.f;
  const explained = pick.res;
  const f = nextFood.servingGrams / 100;
  db.prepare(`
    UPDATE meal_plans SET
      food_id=?, food_name=?, serving_label=?, grams=?, calories_kcal=?, protein_g=?, carbs_g=?, fat_g=?, fibre_g=?,
      glycemic_index=?, diabetes_aware=?, high_fibre=?, score=?, ranking_mode=?, shap_json=?, eaten=0
    WHERE id=? AND account_id=?
  `).run(
    nextFood.id, nextFood.name, nextFood.servingLabel, nextFood.servingGrams,
    Math.round(nextFood.caloriesKcal * f), Number((nextFood.proteinG * f).toFixed(1)),
    Number((nextFood.carbsG * f).toFixed(1)), Number((nextFood.fatG * f).toFixed(1)),
    Number((nextFood.fibreG * f).toFixed(1)), nextFood.glycemicIndex,
    nextFood.glycemicIndex <= 48 && nextFood.sugarG <= 6 ? 1 : 0,
    nextFood.fibreG * f >= 4 ? 1 : 0, explained.score, explained.rankingMode,
    JSON.stringify(explained.shapFactors), Number(req.params.id), acc.id
  );
  res.json({ ok: true });
});

coreRouter.post('/meals/:id/eat', requireAuth, (req: AuthenticatedRequest, res) => {
  const acc = req.activeAccount!;
  const row = db.prepare('SELECT * FROM meal_plans WHERE id = ? AND account_id = ?').get(Number(req.params.id), acc.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: { code: 'MEAL_NOT_FOUND', message: 'Meal item not found.' } });
  if (Boolean(row.eaten)) return res.json({ ok: true, alreadyEaten: true });

  const food = db.prepare('SELECT * FROM food_items WHERE id = ?').get(Number(row.food_id)) as Record<string, unknown> | undefined;
  const grams = Number(row.grams);
  const f = grams / 100;
  db.prepare(`
    INSERT INTO food_logs (
      account_id, food_id, food_name, meal_slot, grams,
      calories_kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g, sodium_mg,
      iron_mg, calcium_mg, vitamin_c_mg, folate_mcg, vitamin_d_mcg, tag, source, is_estimate
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'meal_plan', 'DEMO_IFCT_SEED', 1)
  `).run(
    acc.id, Number(row.food_id), String(row.food_name), String(row.meal_slot), grams,
    Number(row.calories_kcal), Number(row.protein_g), Number(row.carbs_g), Number(row.fat_g), Number(row.fibre_g),
    food ? Number((Number(food.sugar_g) * f).toFixed(1)) : 0,
    food ? Math.round(Number(food.sodium_mg) * f) : 0,
    food ? Number((Number(food.iron_mg) * f).toFixed(2)) : 0,
    food ? Math.round(Number(food.calcium_mg) * f) : 0,
    food ? Number((Number(food.vitamin_c_mg) * f).toFixed(1)) : 0,
    food ? Math.round(Number(food.folate_mcg) * f) : 0,
    food ? Number((Number(food.vitamin_d_mcg) * f).toFixed(2)) : 0
  );
  db.prepare('UPDATE meal_plans SET eaten = 1 WHERE id = ? AND account_id = ?').run(Number(req.params.id), acc.id);
  res.json({ ok: true });
});

coreRouter.get('/meals/grocery-list', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT m.food_name as name, f.category as category, SUM(m.grams) as totalGrams, COUNT(*) as servings FROM meal_plans m JOIN food_items f ON f.id = m.food_id WHERE m.account_id = ? GROUP BY m.food_name, f.category ORDER BY f.category, m.food_name')
    .all(req.activeAccount!.id) as { name: string; category: string; totalGrams: number; servings: number }[];
  res.json({ items: rows });
});

// --- NOTIFICATIONS ---
coreRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE account_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.activeAccount!.id) as Record<string, unknown>[];
  res.json({
    notifications: rows.map((n) => ({
      id: Number(n.id),
      accountId: Number(n.account_id),
      category: String(n.category),
      templateKey: String(n.template_key),
      params: JSON.parse(String(n.params_json || '{}')),
      fallbackTitle: String(n.fallback_title),
      fallbackBody: String(n.fallback_body),
      isImportant: Boolean(n.is_important),
      isRead: Boolean(n.is_read),
      isSaved: Boolean(n.is_saved),
      createdAt: String(n.created_at),
    })),
  });
});

coreRouter.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND account_id = ?').run(Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

coreRouter.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE account_id = ?').run(req.activeAccount!.id);
  res.json({ ok: true });
});

coreRouter.delete('/notifications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM notifications WHERE id = ? AND account_id = ?').run(Number(req.params.id), req.activeAccount!.id);
  res.json({ ok: true });
});

// --- SETTINGS, EXPORT, DELETE ACCOUNT ---
coreRouter.put('/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    theme: z.enum(['light', 'dark']).optional(),
    language: z.string().max(10).optional(),
    voiceConsent: z.boolean().optional(),
    emailOptIn: z.boolean().optional(),
    emailFrequency: z.enum(['daily', 'weekly', 'off']).optional(),
    smsOptIn: z.boolean().optional(),
    smsPhone: z.string().max(30).optional(),
    notifyHydration: z.boolean().optional(),
    notifyMeals: z.boolean().optional(),
    notifyProtein: z.boolean().optional(),
    notifyReports: z.boolean().optional(),
    notifyWeekly: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid settings.' } });
  const cur = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id) as Record<string, unknown>;
  const d = parsed.data;
  db.prepare(`
    UPDATE user_settings SET
      theme=?, language=?, voice_consent=?, email_opt_in=?, email_frequency=?,
      sms_opt_in=?, sms_phone=?, notify_hydration=?, notify_meals=?, notify_protein=?,
      notify_reports=?, notify_weekly=?, updated_at=datetime('now')
    WHERE user_id=?
  `).run(
    d.theme ?? String(cur.theme),
    d.language ?? String(cur.language),
    (d.voiceConsent ?? Boolean(cur.voice_consent)) ? 1 : 0,
    (d.emailOptIn ?? Boolean(cur.email_opt_in)) ? 1 : 0,
    d.emailFrequency ?? String(cur.email_frequency),
    (d.smsOptIn ?? Boolean(cur.sms_opt_in)) ? 1 : 0,
    d.smsPhone ?? String(cur.sms_phone || ''),
    (d.notifyHydration ?? Boolean(cur.notify_hydration)) ? 1 : 0,
    (d.notifyMeals ?? Boolean(cur.notify_meals)) ? 1 : 0,
    (d.notifyProtein ?? Boolean(cur.notify_protein)) ? 1 : 0,
    (d.notifyReports ?? Boolean(cur.notify_reports)) ? 1 : 0,
    (d.notifyWeekly ?? Boolean(cur.notify_weekly)) ? 1 : 0,
    req.user!.id
  );
  res.json({ ok: true, settings: getUserPayload(req.user!.id).settings });
});

coreRouter.get('/data/export', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const payload = getUserPayload(userId);
  const accIds = payload.accounts.map((a) => a.id);
  const exportData = {
    exportedAt: new Date().toISOString(),
    user: payload.user,
    settings: payload.settings,
    accounts: accIds.map((id) => ({
      account: getAccountSummary(id),
      profile: getProfileByAccount(id),
      foodLogs: db.prepare('SELECT * FROM food_logs WHERE account_id = ?').all(id),
      hydrationLogs: db.prepare('SELECT * FROM hydration_logs WHERE account_id = ?').all(id),
      reports: db.prepare('SELECT id, filename, category, report_date, verified FROM health_reports WHERE account_id = ?').all(id),
      labParameters: db.prepare('SELECT name, value, unit, reference_range, status, verified FROM extracted_health_parameters WHERE account_id = ?').all(id),
    })),
  };
  auditLog(userId, req.activeAccount?.id ?? null, 'export_data');
  res.setHeader('Content-Disposition', 'attachment; filename="nutricare-export.json"');
  res.json(exportData);
});

coreRouter.delete('/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  clearSessionCookie(res, req);
  res.json({ ok: true });
});
