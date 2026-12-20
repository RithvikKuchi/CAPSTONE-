import { useEffect, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Copy, Eye, Globe, Save, Settings, Trash2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import { LANGUAGES } from '../i18n';
import type { LanguageCode, NutritionTargets, UserProfile } from '../types';

export function ProfilePage() {
  const { t } = useTranslation();
  const {
    user,
    activeAccount,
    isViewOnly,
    linkedAccounts,
    revokeLink,
    setUserAvatar,
    language,
    setLanguage,
    dataVersion,
    bumpDataVersion,
    notify,
  } = useApp();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [targets, setTargets] = useState<NutritionTargets | null>(null);
  const [completion, setCompletion] = useState(0);
  const [weightHistory, setWeightHistory] = useState<{ weightKg: number; recordedDate: string }[]>([]);
  const [allergiesText, setAllergiesText] = useState('');
  const [conditionsText, setConditionsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    if (!activeAccount) return;
    apiFetch<{ profile: UserProfile; targets: NutritionTargets; profileCompletionPct: number; weightHistory: { weightKg: number; recordedDate: string }[] }>('/api/profile')
      .then((res) => {
        setProfile(res.profile);
        setTargets(res.targets);
        setCompletion(res.profileCompletionPct);
        setWeightHistory(res.weightHistory);
        setAllergiesText(res.profile.allergies.join(', '));
        setConditionsText(res.profile.conditions.join(', '));
      })
      .catch((err) => notify(err.message, 'error'));
  }, [activeAccount, dataVersion]);

  if (!profile || !targets) return <div className="nc-card h-64 animate-pulse" />;

  const handleAvatarUpload = async (file: File) => {
    setUploadingAvatar(true);
    setAvatarFailed(false);
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      const res = await apiFetch<{ ok: boolean; avatarUrl: string }>('/api/profile/avatar', {
        method: 'POST',
        body: fd,
      });
      setUserAvatar(res.avatarUrl);
      notify('Profile photo updated.');
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAvatarRemove = async () => {
    try {
      await apiFetch('/api/profile/avatar', { method: 'DELETE' });
      setUserAvatar(null);
      notify('Profile photo removed.', 'info');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCopyUniqueId = async () => {
    if (!user?.uniqueId) return;
    try {
      await navigator.clipboard.writeText(user.uniqueId);
      notify(`Copied Unique ID: ${user.uniqueId}`, 'info');
    } catch {
      notify(`Your Unique ID is ${user.uniqueId}`, 'info');
    }
  };

  const initials =
    (user?.fullName || activeAccount?.displayName || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'U';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewOnly) return;
    setSaving(true);
    try {
      const payload = {
        fullName: profile.fullName,
        dateOfBirth: profile.dateOfBirth,
        sex: profile.sex,
        mobile: profile.mobile,
        emergencyContactName: profile.emergencyContactName,
        emergencyContactPhone: profile.emergencyContactPhone,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        targetWeightKg: profile.targetWeightKg,
        activityLevel: profile.activityLevel,
        bloodPressure: profile.bloodPressure,
        bloodGlucoseMgDl: profile.bloodGlucoseMgDl,
        diabetesStatus: profile.diabetesStatus,
        dietaryPreference: profile.dietaryPreference,
        sleepHours: profile.sleepHours,
        waterTargetMl: profile.waterTargetMl,
        fitnessGoal: profile.fitnessGoal,
        allergies: allergiesText.split(',').map((s) => s.trim()).filter(Boolean),
        conditions: conditionsText.split(',').map((s) => s.trim()).filter(Boolean),
      };
      const res = await apiFetch<{ targets: NutritionTargets; profileCompletionPct: number; planUpdated?: boolean }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setTargets(res.targets);
      setCompletion(res.profileCompletionPct);
      notify(
        res.planUpdated
          ? 'Profile saved — your meal plan & dining recommendations were updated.'
          : 'Health profile saved & meal plan targets recalculated'
      );
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = {
    backgroundColor: 'var(--nc-surface-subtle)',
    borderColor: 'var(--nc-border)',
    color: 'var(--nc-text)',
  };

  return (
    <div className="space-y-5">
      <div className="nc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            {user?.avatarUrl && !avatarFailed ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName || 'Profile photo'}
                onError={() => setAvatarFailed(true)}
                className="w-16 h-16 rounded-full object-cover border"
                style={{ borderColor: 'var(--nc-border)' }}
              />
            ) : (
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-extrabold"
                style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
              >
                {initials}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h1 className="text-2xl font-extrabold tracking-tight">{t('profile.title', 'User Profile & Health Details')}</h1>
              {activeAccount && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                  style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }}
                >
                  {t(`categories.${activeAccount.accountType}`, activeAccount.accountType)}
                </span>
              )}
              {isViewOnly && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                  <Eye className="w-3 h-3" />
                  View only
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>
              {user?.email} · {t('profile.subtitle', 'Manage your personal info, health profile, dietary preference, category, and app language.')}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <label
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer"
                style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }}
              >
                <Camera className="w-3 h-3" />
                {uploadingAvatar ? 'Uploading...' : user?.avatarUrl ? 'Replace photo' : 'Upload photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploadingAvatar}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAvatarUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
              {user?.avatarUrl && (
                <button
                  type="button"
                  onClick={handleAvatarRemove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer"
                  style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-coral)' }}
                >
                  <Trash2 className="w-3 h-3" />
                  Remove
                </button>
              )}
              {user?.uniqueId && (
                <button
                  type="button"
                  onClick={handleCopyUniqueId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono-num font-bold cursor-pointer"
                  style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                >
                  Unique ID: <span style={{ color: 'var(--nc-primary)' }}>{user.uniqueId}</span>
                  <Copy className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold font-mono-num" style={{ color: 'var(--nc-primary)' }}>
            {completion}% Complete
          </span>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border"
            style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }}
          >
            <Settings className="w-3.5 h-3.5" />
            {t('top.accountSettings', 'Settings & Privacy')}
          </Link>
        </div>
      </div>

      {/* App Language & Category Strip */}
      <div className="nc-card p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold" style={{ color: 'var(--nc-muted)' }}>{t('profile.accountCategory', 'Account Category')}:</span>
          <span className="font-bold">{activeAccount ? t(`categories.${activeAccount.accountType}`, activeAccount.accountType) : 'General'}</span>
          <span className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>(preserved from signup)</span>
        </div>
        <label className="flex items-center gap-2 font-semibold">
          <Globe className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
          <span>{t('profile.languageLabel', 'App Language')}</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            aria-label="Select preferred application language"
            className="px-3 py-1.5 rounded-xl border text-xs font-semibold"
            style={inputStyle}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeName} ({l.name})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Calculated targets summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['BMI', targets.bmi !== null ? `${targets.bmi} (${targets.bmiCategory})` : targets.bmiCategory],
          ['Daily Calorie Target', `${targets.calorieTarget} kcal`],
          ['Protein / Carbs / Fat', `${targets.proteinG}g / ${targets.carbsG}g / ${targets.fatG}g`],
          ['Hydration Target', `${targets.waterMl} ml`],
        ].map(([k, v]) => (
          <div key={k} className="nc-card p-4">
            <div className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>{k}</div>
            <div className="text-sm font-extrabold font-mono-num mt-1">{v}</div>
          </div>
        ))}
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 nc-card p-6 space-y-4">
          <h2 className="text-base font-bold">Personal, Body & Medical Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="block font-semibold">
              Full Name
              <input value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Date of Birth
              <input type="date" value={profile.dateOfBirth || ''} onChange={(e) => setProfile({ ...profile, dateOfBirth: e.target.value || null })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Sex
              <select value={profile.sex} onChange={(e) => setProfile({ ...profile, sex: e.target.value as UserProfile['sex'] })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block font-semibold">
              Mobile
              <input value={profile.mobile} onChange={(e) => setProfile({ ...profile, mobile: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Height (cm)
              <input type="number" value={profile.heightCm ?? ''} onChange={(e) => setProfile({ ...profile, heightCm: e.target.value ? Number(e.target.value) : null })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal font-mono-num" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Current Weight (kg)
              <input type="number" step="0.1" value={profile.weightKg ?? ''} onChange={(e) => setProfile({ ...profile, weightKg: e.target.value ? Number(e.target.value) : null })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal font-mono-num" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Activity Level
              <select value={profile.activityLevel} onChange={(e) => setProfile({ ...profile, activityLevel: e.target.value as UserProfile['activityLevel'] })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle}>
                <option value="sedentary">Sedentary</option>
                <option value="light">Lightly active</option>
                <option value="moderate">Moderately active</option>
                <option value="active">Active</option>
                <option value="very_active">Very active</option>
              </select>
            </label>
            <label className="block font-semibold">
              Dietary Preference
              <select value={profile.dietaryPreference} onChange={(e) => setProfile({ ...profile, dietaryPreference: e.target.value as UserProfile['dietaryPreference'] })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle}>
                <option value="vegetarian">Vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="non_vegetarian">Non-Vegetarian</option>
                <option value="jain">Jain</option>
              </select>
            </label>
            <label className="block font-semibold">
              Fitness / Nutrition Goal
              <select value={profile.fitnessGoal} onChange={(e) => setProfile({ ...profile, fitnessGoal: e.target.value as UserProfile['fitnessGoal'] })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle}>
                <option value="balanced">Balanced</option>
                <option value="diabetes_aware">Diabetes-Aware</option>
                <option value="weight_management">Weight Management</option>
                <option value="muscle_development">Muscle Development</option>
              </select>
            </label>
            <label className="block font-semibold">
              Diabetes Status
              <select value={profile.diabetesStatus} onChange={(e) => setProfile({ ...profile, diabetesStatus: e.target.value as UserProfile['diabetesStatus'] })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle}>
                <option value="none">None</option>
                <option value="prediabetes">Prediabetes</option>
                <option value="type2">Type 2</option>
                <option value="type1">Type 1</option>
                <option value="gestational">Gestational</option>
              </select>
            </label>
            <label className="block font-semibold sm:col-span-2">
              Allergies (comma-separated — strictly excluded from ALL meal plans)
              <input value={allergiesText} onChange={(e) => setAllergiesText(e.target.value)} placeholder="peanuts, dairy, gluten, soy, shellfish" className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle} />
            </label>
            <label className="block font-semibold sm:col-span-2">
              Health Conditions (comma-separated)
              <input value={conditionsText} onChange={(e) => setConditionsText(e.target.value)} placeholder="hypertension, anaemia, thyroid" className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Blood Pressure
              <input value={profile.bloodPressure} onChange={(e) => setProfile({ ...profile, bloodPressure: e.target.value })} placeholder="120/80" className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal font-mono-num" style={inputStyle} />
            </label>
            <label className="block font-semibold">
              Water Target (ml)
              <input type="number" step="100" value={profile.waterTargetMl} onChange={(e) => setProfile({ ...profile, waterTargetMl: Number(e.target.value) })} className="w-full mt-1 px-3 py-2 rounded-xl border text-sm font-normal font-mono-num" style={inputStyle} />
            </label>
          </div>
          {!isViewOnly && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Profile & Recalculate Targets'}
            </button>
          )}
        </div>

        <div className="space-y-5">
          <div className="nc-card p-5">
            <h3 className="text-sm font-bold mb-1">Calculation Note</h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--nc-muted)' }}>
              {targets.note} Safe floor: <strong className="font-mono-num">{targets.safeCalorieFloor} kcal/day</strong>. Reference: Mifflin–St Jeor (1990) &amp; ICMR-NIN 2020.
            </p>
          </div>
          {weightHistory.length > 0 && (
            <div className="nc-card p-5">
              <h3 className="text-sm font-bold mb-3">Weight History (kg)</h3>
              <div className="w-full h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightHistory}>
                    <XAxis dataKey="recordedDate" tickFormatter={(d) => String(d).slice(5)} tick={{ fontSize: 10, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                    <YAxis domain={['dataMin - 1', 'dataMax + 1']} tick={{ fontSize: 10, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '10px', fontSize: '12px' }} />
                    <Line type="monotone" dataKey="weightKg" stroke="var(--nc-primary)" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Linked Accounts & Viewers */}
      <div className="nc-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
              Linked Accounts &amp; View-Only Access
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nc-muted)' }}>
              Share your Unique ID (<span className="font-mono-num font-bold">{user?.uniqueId || '—'}</span>) to let trusted family members view your summary. Revoke access anytime.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
            <div className="font-bold">Accounts I&apos;m viewing (View only)</div>
            {linkedAccounts.viewing.length === 0 ? (
              <p style={{ color: 'var(--nc-muted)' }}>None yet. Open the profile menu → Add account → Link existing (view-only).</p>
            ) : (
              linkedAccounts.viewing.map((l) => (
                <div key={l.linkId} className="flex items-center justify-between gap-2 p-2 rounded-lg border" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)' }}>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{l.displayName}</div>
                    <div className="text-[10px]" style={{ color: 'var(--nc-muted)' }}>
                      {l.accountType} · Owner ID <span className="font-mono-num">{l.ownerUniqueId}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => revokeLink(l.linkId)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer shrink-0"
                    style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-coral)' }}
                  >
                    Unlink
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="p-3.5 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
            <div className="font-bold">People viewing my account</div>
            {linkedAccounts.viewers.length === 0 ? (
              <p style={{ color: 'var(--nc-muted)' }}>No one currently has view-only access to your account.</p>
            ) : (
              linkedAccounts.viewers.map((l) => (
                <div key={l.linkId} className="flex items-center justify-between gap-2 p-2 rounded-lg border" style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)' }}>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{l.viewerName}</div>
                    <div className="text-[10px]" style={{ color: 'var(--nc-muted)' }}>
                      Viewing {l.displayName} · ID <span className="font-mono-num">{l.viewerUniqueId}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => revokeLink(l.linkId)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer shrink-0"
                    style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-coral)' }}
                  >
                    Revoke
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
