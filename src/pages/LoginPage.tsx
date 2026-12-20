import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NutriCareLogo } from '../components/Logo';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import type { AccountType } from '../types';

export function LoginPage() {
  const { t } = useTranslation();
  const { login, register, notify } = useApp();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetNotice, setResetNotice] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('GENERAL');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'register') {
        await register(fullName, email, password, accountType);
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string; smsMessage?: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ identifier: email }),
        });
        setResetNotice(res.smsMessage ? `${res.message} ${res.smsMessage}` : res.message);
        notify(res.message, 'info');
        setMode('reset');
      } else {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ identifier: email, code: resetCode, newPassword }),
        });
        notify(res.message, 'info');
        setResetCode('');
        setNewPassword('');
        setResetNotice('');
        setMode('login');
      }
    } catch (err) {
      setError((err as Error).message || 'Unable to complete request.');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setEmail('demo@nutricare.ai');
    setPassword('Demo@1234');
    setError('');
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4 py-10"
      style={{ backgroundColor: 'var(--nc-bg)', color: 'var(--nc-text)' }}
    >
      <div className="mb-7">
        <NutriCareLogo size={48} stack />
      </div>

      <div className="nc-card-lg w-full max-w-[440px] p-8">
        <h1 className="text-2xl font-bold tracking-tight mb-1 text-center">
          {mode === 'login'
            ? t('auth.welcomeBack')
            : mode === 'register'
              ? t('auth.createAccountTitle')
              : t('auth.resetTitle', 'Reset password')}
        </h1>
        <p className="text-xs text-center mb-6" style={{ color: 'var(--nc-muted)' }}>
          {mode === 'reset'
            ? 'Enter the 6-digit verification code sent to your email and choose a new password.'
            : 'Personalized healthcare nutrition, all in one place.'}
        </p>

        {resetNotice && mode === 'reset' && (
          <div className="mb-4 text-xs px-3 py-2.5 rounded-xl border leading-relaxed" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}>
            {resetNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label htmlFor="nc-fullname" className="block text-sm font-medium mb-1.5">{t('auth.fullName')}</label>
                <input
                  id="nc-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full px-4 py-3 rounded-xl border text-sm outline-none transition-colors"
                  style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                />
              </div>
              <div>
                <label htmlFor="nc-acctype" className="block text-sm font-medium mb-1.5">{t('auth.accountType')}</label>
                <select
                  id="nc-acctype"
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as AccountType)}
                  className="w-full px-4 py-3 rounded-xl border text-sm outline-none"
                  style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                >
                  <option value="GENERAL">General Adult Health</option>
                  <option value="PREGNANCY">Pregnancy Care</option>
                  <option value="INFANT">Infant Care (by Guardian)</option>
                  <option value="SENIOR">Senior Care (60+)</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label htmlFor="nc-email" className="block text-sm font-medium mb-1.5">
              {mode === 'register' ? t('auth.email') : 'Unique ID or Email'}
            </label>
            <input
              id="nc-email"
              type={mode === 'register' ? 'email' : 'text'}
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={mode === 'register' ? 'you@example.com' : 'e.g. aB3k or you@example.com'}
              className="w-full px-4 py-3 rounded-xl border text-sm outline-none transition-colors"
              style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
            />
          </div>

          {mode === 'reset' && (
            <>
              <div>
                <label htmlFor="nc-reset-code" className="block text-sm font-medium mb-1.5">
                  {t('auth.verificationCode', '6-digit verification code')}
                </label>
                <input
                  id="nc-reset-code"
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-4 py-3 rounded-xl border text-sm font-mono-num outline-none"
                  style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                />
              </div>
              <div>
                <label htmlFor="nc-new-pass" className="block text-sm font-medium mb-1.5">
                  {t('auth.newPassword', 'New password')}
                </label>
                <input
                  id="nc-new-pass"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-4 py-3 rounded-xl border text-sm outline-none"
                  style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                />
              </div>
            </>
          )}

          {(mode === 'login' || mode === 'register') && (
            <div>
              <label htmlFor="nc-password" className="block text-sm font-medium mb-1.5">{t('auth.password')}</label>
              <input
                id="nc-password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-xl border text-sm outline-none transition-colors"
                style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
              />
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium px-3 py-2 rounded-lg" style={{ backgroundColor: 'rgba(242,107,79,0.12)', color: 'var(--nc-coral)' }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-full text-sm font-semibold transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
          >
            {busy
              ? t('common.loading')
              : mode === 'login'
                ? t('auth.signIn')
                : mode === 'register'
                  ? t('auth.register')
                  : mode === 'forgot'
                    ? t('auth.sendCode', 'Send reset code')
                    : t('auth.verifyReset', 'Verify code & reset password')}
          </button>
        </form>

        <div className="flex items-center justify-between mt-5 text-xs font-medium">
          {mode === 'login' ? (
            <>
              <button type="button" onClick={() => { setError(''); setMode('forgot'); }} className="cursor-pointer hover:underline" style={{ color: 'var(--nc-muted)' }}>
                {t('auth.forgot')}
              </button>
              <button type="button" onClick={() => { setError(''); setMode('register'); }} className="cursor-pointer hover:underline" style={{ color: 'var(--nc-primary)' }}>
                {t('auth.createLink')}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => { setError(''); setResetNotice(''); setMode('login'); }} className="mx-auto cursor-pointer hover:underline" style={{ color: 'var(--nc-primary)' }}>
              {t('auth.backToSignIn')}
            </button>
          )}
        </div>

        <div className="mt-6 pt-5 border-t text-center" style={{ borderColor: 'var(--nc-border)' }}>
          <p className="text-[11px] mb-2" style={{ color: 'var(--nc-muted)' }}>
            Demo account: <span className="font-mono-num">demo@nutricare.ai</span> / <span className="font-mono-num">Demo@1234</span>
          </p>
          <button
            type="button"
            onClick={fillDemo}
            className="text-xs font-semibold px-4 py-1.5 rounded-full border cursor-pointer transition-colors"
            style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }}
          >
            {t('auth.demoButton')}
          </button>
        </div>
      </div>

      <p className="mt-6 text-[11px] text-center max-w-sm" style={{ color: 'var(--nc-muted)' }}>
        Educational nutrition monitoring only. Not intended to diagnose, treat, or replace a physician or registered dietitian.
      </p>
    </div>
  );
}
