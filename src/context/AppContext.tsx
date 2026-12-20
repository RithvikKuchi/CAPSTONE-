import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch, setActiveAccountHeader, setAuthToken } from '../services/api';
import i18n, { LANGUAGES } from '../i18n';
import type { AccountSummary, AccountType, AuthUser, LanguageCode, LinkedAccountItem, ThemeMode } from '../types';

export interface UserSettingsState {
  theme: ThemeMode;
  language: LanguageCode;
  voiceConsent: boolean;
  emailOptIn: boolean;
  emailFrequency: string;
  smsOptIn: boolean;
  smsPhone: string;
  notifyHydration: boolean;
  notifyMeals: boolean;
  notifyProtein: boolean;
  notifyReports: boolean;
  notifyWeekly: boolean;
}

interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
}

interface LinkedAccountsState {
  viewing: LinkedAccountItem[];
  viewers: LinkedAccountItem[];
}

interface AppContextValue {
  user: AuthUser | null;
  accounts: AccountSummary[];
  linkedAccounts: LinkedAccountsState;
  activeAccount: AccountSummary | null;
  isViewOnly: boolean;
  settings: UserSettingsState;
  bootLoading: boolean;
  theme: ThemeMode;
  language: LanguageCode;
  dataVersion: number;
  coachOpen: boolean;
  setCoachOpen: (v: boolean) => void;
  globalSearchQuery: string;
  setGlobalSearchQuery: (q: string) => void;
  pendingVoicePrompt: string | null;
  setPendingVoicePrompt: (q: string | null) => void;
  bumpDataVersion: () => void;
  notify: (message: string, tone?: ToastItem['tone']) => void;
  login: (identifier: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string, accountType: AccountType) => Promise<void>;
  logout: () => Promise<void>;
  switchAccount: (accountId: number) => Promise<void>;
  createAccount: (accountType: AccountType, displayName: string, guardianConsent?: boolean) => Promise<AccountSummary>;
  linkAccount: (uniqueId: string, password: string) => Promise<void>;
  revokeLink: (linkId: number) => Promise<void>;
  refreshAuth: () => Promise<void>;
  setUserAvatar: (avatarUrl: string | null) => void;
  setTheme: (mode: ThemeMode) => Promise<void>;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  updateSettings: (partial: Partial<UserSettingsState>) => Promise<void>;
}

const defaultSettings: UserSettingsState = {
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
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [linkedAccounts, setLinkedAccounts] = useState<LinkedAccountsState>({ viewing: [], viewers: [] });
  const [activeAccount, setActiveAccount] = useState<AccountSummary | null>(null);
  const [settings, setSettings] = useState<UserSettingsState>(defaultSettings);
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('nc_theme') === 'dark' ? 'dark' : 'light';
    }
    return 'light';
  });
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    if (typeof window !== 'undefined') {
      return (window.localStorage.getItem('nc_lang') as LanguageCode) || 'en';
    }
    return 'en';
  });
  const [bootLoading, setBootLoading] = useState(true);
  const [dataVersion, setDataVersion] = useState(0);
  const [coachOpen, setCoachOpen] = useState(true);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [pendingVoicePrompt, setPendingVoicePrompt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const applyThemeDom = useCallback((mode: ThemeMode) => {
    document.documentElement.classList.toggle('dark', mode === 'dark');
    window.localStorage.setItem('nc_theme', mode);
  }, []);

  const applyLanguageDom = useCallback((lang: LanguageCode) => {
    i18n.changeLanguage(lang);
    const meta = LANGUAGES.find((l) => l.code === lang);
    document.documentElement.dir = meta?.rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    window.localStorage.setItem('nc_lang', lang);
  }, []);

  useEffect(() => {
    applyThemeDom(theme);
  }, [theme, applyThemeDom]);

  useEffect(() => {
    applyLanguageDom(language);
  }, [language, applyLanguageDom]);

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const applyAuthPayload = useCallback((data: {
    token?: string;
    user: AuthUser;
    accounts: AccountSummary[];
    linkedAccounts?: LinkedAccountsState;
    activeAccountId: number | null;
    settings: UserSettingsState;
  }) => {
    if (data.token) setAuthToken(data.token);
    setUser(data.user);
    setAccounts(data.accounts);
    if (data.linkedAccounts) setLinkedAccounts(data.linkedAccounts);
    const chosen = data.accounts.find((a) => a.id === data.activeAccountId) ?? data.accounts[0] ?? null;
    setActiveAccount(chosen);
    setActiveAccountHeader(chosen?.id ?? null);
    if (data.settings) {
      setSettings(data.settings);
      setThemeState(data.settings.theme === 'dark' ? 'dark' : 'light');
      setLanguageState((data.settings.language as LanguageCode) || 'en');
    }
    setDataVersion((v) => v + 1);
  }, []);

  const refreshAuth = useCallback(async () => {
    const res = await apiFetch<{
      user: AuthUser;
      accounts: AccountSummary[];
      linkedAccounts?: LinkedAccountsState;
      activeAccountId: number | null;
      settings: UserSettingsState;
    }>('/api/auth/me');
    applyAuthPayload(res);
  }, [applyAuthPayload]);

  useEffect(() => {
    refreshAuth()
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBootLoading(false));
  }, [refreshAuth]);

  const login = async (identifier: string, password: string) => {
    const res = await apiFetch<{
      token: string;
      user: AuthUser;
      accounts: AccountSummary[];
      linkedAccounts?: LinkedAccountsState;
      activeAccountId: number | null;
      settings: UserSettingsState;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    applyAuthPayload(res);
  };

  const register = async (fullName: string, email: string, password: string, accountType: AccountType) => {
    const res = await apiFetch<{ token: string; user: AuthUser; accounts: AccountSummary[]; activeAccountId: number | null; settings: UserSettingsState }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password, accountType }),
    });
    applyAuthPayload(res);
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear locally regardless
    }
    setAuthToken(null);
    setActiveAccountHeader(null);
    setUser(null);
    setAccounts([]);
    setActiveAccount(null);
  };

  const switchAccount = async (accountId: number) => {
    const res = await apiFetch<{ activeAccount: AccountSummary }>('/api/accounts/switch', {
      method: 'POST',
      body: JSON.stringify({ accountId }),
    });
    setActiveAccount(res.activeAccount);
    setActiveAccountHeader(res.activeAccount.id);
    setDataVersion((v) => v + 1);
    notify(`Switched to ${res.activeAccount.displayName}`, 'info');
  };

  const createAccount = async (accountType: AccountType, displayName: string, guardianConsent?: boolean) => {
    const res = await apiFetch<{ account: AccountSummary; activeAccountId: number }>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify({ accountType, displayName, guardianConsent }),
    });
    setAccounts((prev) => [...prev, res.account]);
    setActiveAccount(res.account);
    setActiveAccountHeader(res.account.id);
    setDataVersion((v) => v + 1);
    notify(`Created ${res.account.displayName}`);
    return res.account;
  };

  const linkAccount = async (uniqueId: string, password: string) => {
    const res = await apiFetch<{ ok: boolean; linkedAccounts: LinkedAccountsState; accounts: AccountSummary[] }>('/api/accounts/link', {
      method: 'POST',
      body: JSON.stringify({ uniqueId, password }),
    });
    setLinkedAccounts(res.linkedAccounts);
    setAccounts(res.accounts);
    notify('Linked account added (view-only).');
  };

  const revokeLink = async (linkId: number) => {
    const res = await apiFetch<{ ok: boolean; linkedAccounts: LinkedAccountsState; accounts: AccountSummary[] }>(`/api/accounts/linked/${linkId}`, {
      method: 'DELETE',
    });
    setLinkedAccounts(res.linkedAccounts);
    setAccounts(res.accounts);
    if (activeAccount?.linkId === linkId) {
      const nextOwn = res.accounts.find((a) => !a.isViewOnly) ?? res.accounts[0] ?? null;
      setActiveAccount(nextOwn);
      setActiveAccountHeader(nextOwn?.id ?? null);
    }
    setDataVersion((v) => v + 1);
    notify('View-only link removed.', 'info');
  };

  const setUserAvatar = (avatarUrl: string | null) => {
    setUser((prev) => (prev ? { ...prev, avatarUrl } : prev));
  };

  const updateSettings = async (partial: Partial<UserSettingsState>) => {
    const res = await apiFetch<{ settings: UserSettingsState }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(partial),
    });
    setSettings(res.settings);
    if (partial.theme) setThemeState(partial.theme);
    if (partial.language) setLanguageState(partial.language);
  };

  const setTheme = async (mode: ThemeMode) => {
    setThemeState(mode);
    applyThemeDom(mode);
    if (user) {
      await updateSettings({ theme: mode }).catch(() => undefined);
    }
  };

  const setLanguage = async (lang: LanguageCode) => {
    setLanguageState(lang);
    applyLanguageDom(lang);
    if (user) {
      await updateSettings({ language: lang }).catch(() => undefined);
    }
  };

  return (
    <AppContext.Provider
      value={{
        user,
        accounts,
        linkedAccounts,
        activeAccount,
        isViewOnly: Boolean(activeAccount?.isViewOnly),
        settings,
        bootLoading,
        theme,
        language,
        dataVersion,
        coachOpen,
        setCoachOpen,
        globalSearchQuery,
        setGlobalSearchQuery,
        pendingVoicePrompt,
        setPendingVoicePrompt,
        bumpDataVersion: () => setDataVersion((v) => v + 1),
        notify,
        login,
        register,
        logout,
        switchAccount,
        createAccount,
        linkAccount,
        revokeLink,
        refreshAuth,
        setUserAvatar,
        setTheme,
        setLanguage,
        updateSettings,
      }}
    >
      {children}
      <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg border transition-all"
            style={{
              backgroundColor: 'var(--nc-card)',
              borderColor: t.tone === 'error' ? 'var(--nc-coral)' : t.tone === 'info' ? 'var(--nc-border)' : 'var(--nc-primary)',
              color: 'var(--nc-text)',
            }}
          >
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
