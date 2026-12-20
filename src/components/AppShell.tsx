import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Baby,
  Bell,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Eye,
  FileText,
  HeartPulse,
  Home,
  Link2,
  LogOut,
  MessageSquareHeart,
  Mic,
  MicOff,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  UserCircle,
  Users,
  Globe,
  X,
} from 'lucide-react';
import { NutriCareLogo } from './Logo';
import { useApp } from '../context/AppContext';
import { LANGUAGES } from '../i18n';
import { apiFetch } from '../services/api';
import type { AccountType, NotificationItem } from '../types';

const ACCOUNT_LABELS: Record<AccountType, string> = {
  GENERAL: 'General',
  PREGNANCY: 'Pregnancy',
  INFANT: 'Infant',
  SENIOR: 'Senior 60+',
};

function UserAvatar({
  src,
  name,
  className,
}: {
  src: string | null | undefined;
  name: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'U';
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name || 'User avatar'}
        onError={() => setFailed(true)}
        className={`${className} rounded-full object-cover shrink-0 aspect-square`}
      />
    );
  }
  return (
    <span
      className={`${className} rounded-full inline-flex items-center justify-center font-bold text-xs shrink-0 aspect-square`}
      style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    user,
    accounts,
    activeAccount,
    isViewOnly,
    theme,
    setTheme,
    language,
    setLanguage,
    switchAccount,
    createAccount,
    linkAccount,
    logout,
    notify,
    setGlobalSearchQuery,
    setPendingVoicePrompt,
    dataVersion,
  } = useApp();

  const [searchVal, setSearchVal] = useState('');
  const [listening, setListening] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [langFilter, setLangFilter] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'create' | 'link'>('create');
  const [newAccType, setNewAccType] = useState<AccountType>('PREGNANCY');
  const [newAccName, setNewAccName] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [creating, setCreating] = useState(false);
  const [linkUniqueId, setLinkUniqueId] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeAccount) return;
    apiFetch<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => undefined);
  }, [activeAccount, dataVersion]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setLangOpen(false);
        setNotifOpen(false);
        setAvatarOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const ownAccounts = accounts.filter((a) => !a.isViewOnly);
  const linkedViewerAccounts = accounts.filter((a) => a.isViewOnly);
  const ownedTypesKey = ownAccounts.map((a) => a.accountType).sort().join(',');
  const ownedTypes = new Set(ownedTypesKey ? ownedTypesKey.split(',') : []);
  const availableTypes = (['GENERAL', 'PREGNANCY', 'INFANT', 'SENIOR'] as AccountType[]).filter(
    (type) => !ownedTypes.has(type)
  );

  useEffect(() => {
    if (!addModalOpen) return;
    const owned = new Set(ownedTypesKey ? ownedTypesKey.split(',') : []);
    const avail = (['GENERAL', 'PREGNANCY', 'INFANT', 'SENIOR'] as AccountType[]).filter((type) => !owned.has(type));
    if (avail.length > 0 && !avail.includes(newAccType)) {
      setNewAccType(avail[0]);
    }
  }, [addModalOpen, ownedTypesKey, newAccType]);

  const handleMarkAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleMarkRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const handleDeleteNotif = async (id: number) => {
    await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchVal.trim()) return;
    const q = searchVal.trim();
    setGlobalSearchQuery(q);
    setPendingVoicePrompt(q);
    navigate('/coach');
  };

  const handleVoiceSearch = () => {
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => { lang: string; onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void; onerror: () => void; onend: () => void; start: () => void }; webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void; onerror: () => void; onend: () => void; start: () => void } }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void; onerror: () => void; onend: () => void; start: () => void } }).webkitSpeechRecognition;
    if (!SpeechRec) {
      notify('Voice input is not supported in this browser. Type your question instead.', 'info');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : language === 'te' ? 'te-IN' : language === 'ta' ? 'ta-IN' : language === 'ur' ? 'ur-PK' : 'en-IN';
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setSearchVal(transcript);
      setPendingVoicePrompt(transcript);
      navigate('/coach');
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) return;
    setCreating(true);
    try {
      const created = await createAccount(newAccType, newAccName.trim(), guardianConsent);
      setAddModalOpen(false);
      setNewAccName('');
      setGuardianConsent(false);
      if (created.accountType === 'PREGNANCY') navigate('/care/pregnancy');
      else if (created.accountType === 'INFANT') navigate('/care/infant');
      else if (created.accountType === 'SENIOR') navigate('/care/senior');
      else navigate('/');
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleLinkAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError('');
    if (!linkUniqueId.trim() || !linkPassword) {
      setLinkError('Enter both the Unique ID and password.');
      return;
    }
    setLinking(true);
    try {
      await linkAccount(linkUniqueId.trim(), linkPassword);
      setAddModalOpen(false);
      setLinkUniqueId('');
      setLinkPassword('');
      setLinkError('');
    } catch (err) {
      setLinkError((err as Error).message || "We couldn't link this account. Check the Unique ID and password.");
    } finally {
      setLinking(false);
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

  const mainNav = [
    { to: '/', label: t('nav.dashboard'), shortLabel: 'Home', icon: Home },
    { to: '/scanner', label: t('nav.scanner'), shortLabel: 'Scan', icon: Camera },
    { to: '/planner', label: t('nav.planner'), shortLabel: 'Meals', icon: CalendarDays },
    { to: '/reports', label: t('nav.reports'), shortLabel: 'Reports', icon: FileText },
    { to: '/coach', label: t('nav.coach'), shortLabel: 'Coach', icon: MessageSquareHeart },
    { to: '/settings', label: t('nav.settings'), shortLabel: 'Settings', icon: Settings },
  ];

  const shortcuts = [
    { to: '/care/pregnancy', label: t('nav.pregnancy'), icon: HeartPulse, tileBg: '#FCE8EE', tileColor: '#B8335E' },
    { to: '/care/infant', label: t('nav.infant'), icon: Baby, tileBg: '#E6F1FC', tileColor: '#2563A6' },
    { to: '/care/senior', label: t('nav.senior'), icon: Users, tileBg: '#F4ECE1', tileColor: '#8B5A2B' },
  ];

  const filteredLangs = LANGUAGES.filter(
    (l) => l.name.toLowerCase().includes(langFilter.toLowerCase()) || l.nativeName.toLowerCase().includes(langFilter.toLowerCase())
  );
  const currentLang = LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--nc-bg)', color: 'var(--nc-text)' }}>
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex flex-col w-64 shrink-0 border-e sticky top-0 h-screen px-4 py-5 overflow-y-auto"
        style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)' }}
      >
        <div className="px-2 mb-6">
          <NutriCareLogo size={36} />
          <p className="text-[11px] mt-2 leading-snug" style={{ color: 'var(--nc-muted)' }}>
            {t('brand.tagline')}
          </p>
        </div>

        <nav aria-label="Main navigation" className="flex flex-col gap-1">
          {mainNav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap"
              style={({ isActive }) =>
                isActive
                  ? { backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }
                  : { color: 'var(--nc-text)' }
              }
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="my-5 border-t pt-4" style={{ borderColor: 'var(--nc-border)' }}>
          <p className="px-3 mb-2 text-[11px] font-semibold tracking-wide" style={{ color: 'var(--nc-muted)' }}>
            {t('nav.shortcuts')}
          </p>
          <div className="flex flex-col gap-1">
            {shortcuts.map(({ to, label, icon: Icon, tileBg, tileColor }) => (
              <NavLink
                key={to}
                to={to}
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium hover:opacity-90 transition-opacity"
                style={({ isActive }) => ({
                  backgroundColor: isActive ? 'var(--nc-surface-subtle)' : 'transparent',
                  color: 'var(--nc-text)',
                })}
              >
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: theme === 'dark' ? 'var(--nc-surface-subtle)' : tileBg, color: theme === 'dark' ? 'var(--nc-primary)' : tileColor }}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </div>
        </div>

        <div className="mt-auto px-2 pt-3 border-t text-[11px] leading-relaxed" style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
          {t('common.educationalOnly')}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header
          ref={menuRef}
          className="sticky top-0 z-30 border-b px-4 md:px-6 h-16 flex items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)' }}
        >
          {/* Mobile Brand */}
          <div className="lg:hidden shrink-0">
            <NutriCareLogo size={30} showWordmark={false} />
          </div>

          {/* Search with Voice Mic (full bar sm+, compact button mobile) */}
          <form onSubmit={handleSearchSubmit} className="hidden sm:block relative flex-1 max-w-md min-w-0">
            <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--nc-muted)' }} />
            <input
              type="search"
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              placeholder={t('top.searchPlaceholder')}
              aria-label={t('top.searchPlaceholder')}
              className="w-full ps-10 pe-10 py-2 rounded-full text-sm outline-none border transition-colors"
              style={{
                backgroundColor: 'var(--nc-surface-subtle)',
                borderColor: 'var(--nc-border)',
                color: 'var(--nc-text)',
              }}
            />
            <button
              type="button"
              onClick={handleVoiceSearch}
              aria-label={listening ? 'Stop voice search' : 'Start voice search'}
              className="absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              style={{
                backgroundColor: listening ? 'var(--nc-coral)' : 'transparent',
                color: listening ? '#fff' : 'var(--nc-primary)',
              }}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </form>
          <button
            type="button"
            onClick={() => navigate('/coach')}
            aria-label="Ask AI Coach"
            className="sm:hidden ms-auto w-9 h-9 rounded-full flex items-center justify-center border shrink-0 cursor-pointer"
            style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Language Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setLangOpen(!langOpen); setNotifOpen(false); setAvatarOpen(false); }}
                aria-label="Select language"
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-full text-xs font-semibold border cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
              >
                <Globe className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
                <span className="hidden sm:inline">{currentLang.nativeName}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>
              {langOpen && (
                <div
                  className="absolute end-0 mt-2 w-60 nc-card p-2 z-50"
                  style={{ backgroundColor: 'var(--nc-card)' }}
                >
                  <input
                    type="text"
                    value={langFilter}
                    onChange={(e) => setLangFilter(e.target.value)}
                    placeholder="Filter language..."
                    aria-label="Filter language"
                    className="w-full px-3 py-1.5 mb-1.5 rounded-lg text-xs border outline-none"
                    style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                  />
                  <div className="max-h-64 overflow-y-auto flex flex-col">
                    {filteredLangs.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => { setLanguage(lang.code); setLangOpen(false); }}
                        className="flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-start hover:opacity-80 cursor-pointer"
                        style={{
                          backgroundColor: language === lang.code ? 'var(--nc-mint)' : 'transparent',
                          color: language === lang.code ? 'var(--nc-mint-text)' : 'var(--nc-text)',
                        }}
                      >
                        <span>
                          {lang.nativeName} <span style={{ opacity: 0.7 }}>· {lang.name}</span>
                        </span>
                        {lang.code === language && <Check className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setNotifOpen(!notifOpen); setLangOpen(false); setAvatarOpen(false); }}
                aria-label={t('top.notifications')}
                className="relative w-9 h-9 rounded-full flex items-center justify-center border cursor-pointer"
                style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span
                    className="absolute -top-0.5 -end-0.5 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white"
                    style={{ backgroundColor: 'var(--nc-coral)' }}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="fixed sm:absolute top-16 sm:top-auto end-3 sm:end-0 mt-1 sm:mt-2 w-[min(340px,calc(100vw-1.5rem))] nc-card p-3 z-50 shadow-xl">
                  <div className="flex items-center justify-between pb-2 border-b mb-2" style={{ borderColor: 'var(--nc-border)' }}>
                    <span className="text-sm font-semibold">
                      {t('top.notifications')} {unreadCount > 0 && `(${unreadCount})`}
                    </span>
                    <button type="button" onClick={handleMarkAllRead} className="text-xs font-medium cursor-pointer" style={{ color: 'var(--nc-primary)' }}>
                      {t('top.markAllRead')}
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto flex flex-col gap-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs py-4 text-center" style={{ color: 'var(--nc-muted)' }}>{t('top.noNotifications')}</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => !n.isRead && handleMarkRead(n.id)}
                          className="p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 cursor-pointer transition-colors"
                          style={{
                            borderColor: n.isRead ? 'var(--nc-border)' : 'var(--nc-primary)',
                            backgroundColor: n.isRead ? 'transparent' : 'var(--nc-surface-subtle)',
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 font-semibold mb-0.5">
                              {!n.isRead && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--nc-coral)' }} />}
                              <span className="truncate">{n.fallbackTitle}</span>
                            </div>
                            <div style={{ color: 'var(--nc-muted)' }}>{n.fallbackBody}</div>
                          </div>
                          <button
                            type="button"
                            aria-label="Delete notification"
                            onClick={(e) => { e.stopPropagation(); handleDeleteNotif(n.id); }}
                            className="p-1 rounded hover:opacity-70 shrink-0 cursor-pointer"
                            style={{ color: 'var(--nc-muted)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              className="w-9 h-9 rounded-full flex items-center justify-center border cursor-pointer"
              style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Avatar & Account Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setAvatarOpen(!avatarOpen); setLangOpen(false); setNotifOpen(false); }}
                aria-label="Account menu"
                className="flex items-center gap-2 p-0.5 md:ps-1 md:pe-2.5 md:py-1 rounded-full border cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}
              >
                <UserAvatar
                  src={user?.avatarUrl}
                  name={activeAccount?.displayName || user?.fullName || 'User'}
                  className="w-8 h-8 md:w-7 md:h-7"
                />
                <div className="hidden md:flex flex-col items-start leading-tight">
                  <span className="text-xs font-semibold max-w-[120px] truncate">{activeAccount?.displayName || user?.fullName}</span>
                  <span className="text-[10px] inline-flex items-center gap-1" style={{ color: isViewOnly ? 'var(--nc-amber)' : 'var(--nc-muted)' }}>
                    {activeAccount ? ACCOUNT_LABELS[activeAccount.accountType] : 'General'}
                    {isViewOnly && ' · View only'}
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 hidden md:block" style={{ color: 'var(--nc-muted)' }} />
              </button>

              {avatarOpen && (
                <div className="fixed sm:absolute top-16 sm:top-auto end-3 sm:end-0 mt-1 sm:mt-2 w-72 nc-card p-2.5 z-50 shadow-xl">
                  <div className="flex items-center gap-2.5 px-2 py-2 border-b mb-2" style={{ borderColor: 'var(--nc-border)' }}>
                    <UserAvatar
                      src={user?.avatarUrl}
                      name={activeAccount?.displayName || user?.fullName || 'User'}
                      className="w-10 h-10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold truncate">{activeAccount?.displayName || user?.fullName}</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--nc-muted)' }}>{user?.email}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span
                          className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-mint-text)' }}
                        >
                          {activeAccount ? t(`categories.${activeAccount.accountType}`, ACCOUNT_LABELS[activeAccount.accountType]) : 'General'}
                        </span>
                        {user?.uniqueId && (
                          <button
                            type="button"
                            onClick={handleCopyUniqueId}
                            title="Copy your 4-character Unique ID"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono-num font-bold cursor-pointer"
                            style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                          >
                            ID: {user.uniqueId}
                            <Copy className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => { setAvatarOpen(false); navigate('/profile'); }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{ color: 'var(--nc-text)' }}
                  >
                    <UserCircle className="w-4 h-4" style={{ color: 'var(--nc-primary)' }} />
                    {t('top.viewProfile')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAvatarOpen(false); navigate('/settings'); }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--nc-text)' }}
                  >
                    <Settings className="w-4 h-4" style={{ color: 'var(--nc-muted)' }} />
                    {t('top.accountSettings')}
                  </button>

                  <div className="border-t my-1.5" style={{ borderColor: 'var(--nc-border)' }} />
                  <div className="px-2.5 py-1 text-[11px] font-semibold" style={{ color: 'var(--nc-muted)' }}>
                    {t('top.switchAccount')}
                  </div>
                  {ownAccounts.map((acc) => (
                    <button
                      key={`own-${acc.id}`}
                      type="button"
                      onClick={() => {
                        switchAccount(acc.id);
                        setAvatarOpen(false);
                        if (acc.accountType === 'PREGNANCY') navigate('/care/pregnancy');
                        else if (acc.accountType === 'INFANT') navigate('/care/infant');
                        else if (acc.accountType === 'SENIOR') navigate('/care/senior');
                        else navigate('/');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-start cursor-pointer"
                      style={{
                        backgroundColor: activeAccount?.id === acc.id && !activeAccount?.isViewOnly ? 'var(--nc-mint)' : 'transparent',
                        color: activeAccount?.id === acc.id && !activeAccount?.isViewOnly ? 'var(--nc-mint-text)' : 'var(--nc-text)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{acc.displayName}</div>
                        <div className="text-[10px] opacity-80">{t(`categories.${acc.accountType}`, ACCOUNT_LABELS[acc.accountType])}</div>
                      </div>
                      {activeAccount?.id === acc.id && !activeAccount?.isViewOnly && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}

                  {linkedViewerAccounts.length > 0 && (
                    <>
                      <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold flex items-center gap-1" style={{ color: 'var(--nc-muted)' }}>
                        <Eye className="w-3 h-3" />
                        Linked (View only)
                      </div>
                      {linkedViewerAccounts.map((acc) => (
                        <button
                          key={`link-${acc.linkId || acc.id}`}
                          type="button"
                          onClick={() => {
                            switchAccount(acc.id);
                            setAvatarOpen(false);
                            if (acc.accountType === 'PREGNANCY') navigate('/care/pregnancy');
                            else if (acc.accountType === 'INFANT') navigate('/care/infant');
                            else if (acc.accountType === 'SENIOR') navigate('/care/senior');
                            else navigate('/');
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-start cursor-pointer"
                          style={{
                            backgroundColor: activeAccount?.id === acc.id && activeAccount?.isViewOnly ? 'var(--nc-mint)' : 'transparent',
                            color: activeAccount?.id === acc.id && activeAccount?.isViewOnly ? 'var(--nc-mint-text)' : 'var(--nc-text)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate flex items-center gap-1.5">
                              {acc.displayName}
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                                View only
                              </span>
                            </div>
                            <div className="text-[10px] opacity-80">{t(`categories.${acc.accountType}`, ACCOUNT_LABELS[acc.accountType])}</div>
                          </div>
                          {activeAccount?.id === acc.id && activeAccount?.isViewOnly && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      ))}
                    </>
                  )}

                  <div className="border-t my-1.5" style={{ borderColor: 'var(--nc-border)' }} />
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab(availableTypes.length > 0 ? 'create' : 'link');
                      setLinkError('');
                      setAddModalOpen(true);
                      setAvatarOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--nc-primary)' }}
                  >
                    <Plus className="w-4 h-4" />
                    {t('top.addAccount')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAvatarOpen(false); logout(); }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--nc-coral)' }}
                  >
                    <LogOut className="w-4 h-4" />
                    {t('top.signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* View-only banner when viewing a linked account */}
        {isViewOnly && (
          <div
            role="status"
            className="px-4 md:px-6 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 border-b"
            style={{ backgroundColor: 'rgba(217,119,6,0.12)', borderColor: 'var(--nc-border)', color: '#92400E' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" />
              <strong>View only</strong> — viewing {activeAccount?.displayName}&apos;s account. Editing, logging, and raw health reports are disabled.
            </span>
            {ownAccounts[0] && (
              <button
                type="button"
                onClick={() => {
                  switchAccount(ownAccounts[0].id);
                  navigate('/');
                }}
                className="underline font-semibold cursor-pointer"
              >
                Return to my account
              </button>
            )}
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-4 md:p-6 pb-24 lg:pb-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t flex items-center justify-around px-1 h-16"
        style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)' }}
      >
        {mainNav.slice(0, 5).map(({ to, shortLabel, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-xl text-[10px] font-medium whitespace-nowrap"
            style={({ isActive }) => ({
              color: isActive ? 'var(--nc-primary)' : 'var(--nc-muted)',
            })}
          >
            <Icon className="w-5 h-5" />
            <span>{shortLabel}</span>
          </NavLink>
        ))}
      </nav>

      {/* Add Account Modal (Create new or Link existing view-only) */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Add Care Account">
          <div className="nc-card-lg w-full max-w-md p-6 relative">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              aria-label="Close modal"
              className="absolute top-4 end-4 p-1 rounded-full cursor-pointer"
              style={{ color: 'var(--nc-muted)' }}
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold mb-1">Add Care Account</h2>
            <p className="text-xs mb-3" style={{ color: 'var(--nc-muted)' }}>
              Create a new household profile or link an existing user&apos;s account as view-only.
            </p>

            <div className="flex p-1 rounded-xl border mb-4" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
              <button
                type="button"
                onClick={() => setModalTab('create')}
                className="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={modalTab === 'create' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-primary)' } : { color: 'var(--nc-muted)' }}
              >
                Create new
              </button>
              <button
                type="button"
                onClick={() => { setModalTab('link'); setLinkError(''); }}
                className="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                style={modalTab === 'link' ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-primary)' } : { color: 'var(--nc-muted)' }}
              >
                <Link2 className="w-3.5 h-3.5" />
                Link existing (view-only)
              </button>
            </div>

            {modalTab === 'create' ? (
              availableTypes.length === 0 ? (
                <p className="text-xs py-4" style={{ color: 'var(--nc-muted)' }}>
                  {t('top.allCategoriesAdded')} Switch to the <strong>Link existing (view-only)</strong> tab to follow a family member&apos;s account.
                </p>
              ) : (
                <form onSubmit={handleCreateAccount} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Available account categories</label>
                    <p className="text-[11px] mb-2" style={{ color: 'var(--nc-muted)' }}>
                      Your existing categories are already saved and not repeated here.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {availableTypes.map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setNewAccType(type)}
                          className="px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                          style={{
                            backgroundColor: newAccType === type ? 'var(--nc-primary)' : 'var(--nc-surface-subtle)',
                            borderColor: newAccType === type ? 'var(--nc-primary)' : 'var(--nc-border)',
                            color: newAccType === type ? 'var(--nc-primary-text)' : 'var(--nc-text)',
                          }}
                        >
                          {t(`categories.${type}`, ACCOUNT_LABELS[type])}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="new-acc-name" className="block text-xs font-semibold mb-1.5">Display name</label>
                    <input
                      id="new-acc-name"
                      required
                      value={newAccName}
                      onChange={(e) => setNewAccName(e.target.value)}
                      placeholder="e.g. Ananya (Infant)"
                      className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
                      style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                    />
                  </div>
                  {newAccType === 'INFANT' && (
                    <label className="flex items-start gap-2 text-xs cursor-pointer">
                      <input type="checkbox" checked={guardianConsent} onChange={(e) => setGuardianConsent(e.target.checked)} required className="mt-0.5" />
                      <span>I confirm I am the parent/legal guardian consenting to track this infant profile for educational feeding guidance.</span>
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={creating}
                    className="w-full py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                  >
                    {creating ? 'Creating...' : 'Create Account'}
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={handleLinkAccount} className="space-y-4">
                <div className="text-[11px] px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
                  Enter the other user&apos;s 4-character <strong>Unique ID</strong> and <strong>password</strong>. Access is strictly <strong>view-only</strong> — you won&apos;t be able to edit logs or view raw health reports, and their password is never stored.
                </div>
                <div>
                  <label htmlFor="link-unique-id" className="block text-xs font-semibold mb-1.5">
                    Unique ID <span style={{ color: 'var(--nc-coral)' }} aria-label="required">*</span>
                  </label>
                  <input
                    id="link-unique-id"
                    type="text"
                    required
                    maxLength={4}
                    autoComplete="off"
                    value={linkUniqueId}
                    onChange={(e) => setLinkUniqueId(e.target.value)}
                    placeholder="e.g. aB3k (case-sensitive)"
                    className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono-num outline-none"
                    style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                  />
                </div>
                <div>
                  <label htmlFor="link-password" className="block text-xs font-semibold mb-1.5">
                    Password <span style={{ color: 'var(--nc-coral)' }} aria-label="required">*</span>
                  </label>
                  <input
                    id="link-password"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={linkPassword}
                    onChange={(e) => setLinkPassword(e.target.value)}
                    placeholder="Account owner's password"
                    className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
                    style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                  />
                </div>
                {linkError && (
                  <p role="alert" className="text-xs font-medium px-3 py-2 rounded-lg" style={{ backgroundColor: 'rgba(242,107,79,0.12)', color: 'var(--nc-coral)' }}>
                    {linkError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={linking}
                  className="w-full py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                >
                  {linking ? 'Verifying...' : 'Link Account (View-only)'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
