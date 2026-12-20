import { useState } from 'react';
import { Download, Moon, Sun, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGUAGES } from '../i18n';
import { apiFetch } from '../services/api';

export function SettingsPage() {
  const { theme, setTheme, language, setLanguage, settings, updateSettings, logout, notify } = useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleExport = async () => {
    const data = await apiFetch<Record<string, unknown>>('/api/data/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nutricare-ai-export.json';
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported your account data as JSON');
  };

  const handleDeleteAccount = async () => {
    await apiFetch('/api/account', { method: 'DELETE' });
    notify('Account permanently deleted', 'info');
    logout();
  };

  const activeLang = LANGUAGES.find((l) => l.code === language);

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Settings & Privacy</h1>
        <p className="text-xs mt-1" style={{ color: 'var(--nc-muted)' }}>
          Manage theme, Indian &amp; global languages, notification preferences, voice consent, data export, and account removal.
        </p>
      </div>

      {/* Appearance & Language */}
      <section className="nc-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Appearance</h2>
            <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>Persists to your account database and browser storage.</p>
          </div>
          <div className="flex p-1 rounded-full border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
              style={theme === 'light' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' } : { color: 'var(--nc-muted)' }}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
              style={theme === 'dark' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-text)' } : { color: 'var(--nc-muted)' }}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
          </div>
        </div>

        <div className="pt-4 border-t" style={{ borderColor: 'var(--nc-border)' }}>
          <h2 className="text-base font-bold mb-1">Language (India First)</h2>
          <p className="text-xs mb-3" style={{ color: 'var(--nc-muted)' }}>
            Tier 1 fully localized: English, Hindi, Kannada, Telugu, Tamil. Urdu enables Right-to-Left layout.
            {activeLang?.needsReview ? ' (Note: non-English copy is flagged for native-speaker review.)' : ''}
          </p>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as typeof language)}
            aria-label="Preferred language"
            className="w-full max-w-xs px-3.5 py-2.5 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeName} · {l.name} (Tier {l.tier}{l.rtl ? ', RTL' : ''})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Notifications, Email & SMS */}
      <section className="nc-card p-6 space-y-4">
        <h2 className="text-base font-bold">Notifications &amp; Communication</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {[
            ['notifyHydration', 'Hydration reminders'],
            ['notifyMeals', 'Meal plan check-ins'],
            ['notifyProtein', 'Protein target alerts'],
            ['notifyReports', 'Health report verification updates'],
            ['notifyWeekly', 'Weekly summary'],
            ['voiceConsent', 'Voice microphone consent (browser speech vendor notice)'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
              <input
                type="checkbox"
                checked={Boolean(settings[key as keyof typeof settings])}
                onChange={(e) => updateSettings({ [key]: e.target.checked })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t text-xs" style={{ borderColor: 'var(--nc-border)' }}>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" checked={settings.emailOptIn} onChange={(e) => updateSettings({ emailOptIn: e.target.checked })} className="mt-0.5" />
            <span>
              <strong>Email summaries (opt-in)</strong><br />
              <span style={{ color: 'var(--nc-muted)' }}>Daily/weekly nutrition digest (simulated SMTP in dev).</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" checked={settings.smsOptIn} onChange={(e) => updateSettings({ smsOptIn: e.target.checked })} className="mt-0.5" />
            <span>
              <strong>SMS reminders (opt-in)</strong><br />
              <span style={{ color: 'var(--nc-muted)' }}>TRAI DLT-ready mock adapter; never includes private lab details.</span>
            </span>
          </label>
        </div>
      </section>

      {/* Privacy & Data Controls */}
      <section className="nc-card p-6 space-y-4">
        <h2 className="text-base font-bold">Data Control &amp; Privacy</h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold border cursor-pointer"
            style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }}
          >
            <Download className="w-4 h-4" />
            Export My Data (JSON)
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold border cursor-pointer"
              style={{ borderColor: 'var(--nc-coral)', color: 'var(--nc-coral)' }}
            >
              <Trash2 className="w-4 h-4" />
              Delete Account
            </button>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span>Permanently delete all accounts &amp; logs?</span>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="px-3 py-1.5 rounded-full text-white font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nc-coral)' }}
              >
                Confirm Delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-full border cursor-pointer" style={{ borderColor: 'var(--nc-border)' }}>
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
