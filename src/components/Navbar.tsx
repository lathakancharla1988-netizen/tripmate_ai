import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Globe, LogOut, Menu, Moon, Sun, User as UserIcon, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { LangCode } from '../types';

export function Navbar() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, theme, toggleTheme, language, setLanguage } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const primaryLinks = [
    { to: '/explore', label: t('nav.explore') },
    { to: '/explore-world', label: t('nav.exploreWorld') },
    { to: '/places', label: t('nav.places') },
    { to: '/food', label: t('nav.food') },
    { to: '/restaurants', label: t('nav.restaurants') },
    { to: '/planner', label: t('nav.planner') },
  ];

  const secondaryLinks = [
    { to: '/', label: t('nav.home') },
    { to: '/my-trips', label: t('nav.myTrips') },
    { to: '/budget', label: t('nav.budget') },
    { to: '/about', label: t('nav.about') },
    { to: '/contact', label: t('nav.contact') },
  ];

  const isActive = (to: string) =>
    to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md transition-colors dark:border-slate-800/80 dark:bg-slate-950/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <Link
          to="/"
          className="font-display shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 dark:text-white"
        >
          TripMate AI
        </Link>

        {/* Zone 2: Primary navigation */}
        <nav className="hidden items-center gap-6 lg:flex" aria-label="Main navigation">
          {primaryLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`shrink-0 whitespace-nowrap text-sm font-medium transition-colors ${
                isActive(item.to)
                  ? 'text-sky-700 underline underline-offset-8 decoration-2 dark:text-sky-400'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
              aria-expanded={moreOpen}
            >
              <span>{t('nav.more')}</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {moreOpen && (
              <div className="absolute right-0 mt-3 w-48 rounded-xl border border-slate-200 bg-white py-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                {secondaryLinks.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`block px-4 py-2 text-sm transition-colors ${
                      isActive(item.to)
                        ? 'bg-sky-50 font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Language, theme, and auth action */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <label className="hidden items-center gap-1.5 text-xs font-medium text-slate-600 sm:flex dark:text-slate-300">
            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LangCode)}
              className="cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="en">EN</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
            </select>
          </label>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/my-trips"
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-w-[96px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={() => void logout().then(() => navigate('/'))}
                aria-label={t('nav.signOut')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="hidden shrink-0 whitespace-nowrap rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-800 sm:inline-flex dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {t('nav.signIn')}
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden dark:border-slate-800 dark:bg-slate-950">
          <nav className="grid gap-1" aria-label="Mobile navigation">
            {[...secondaryLinks.slice(0, 1), ...primaryLinks, ...secondaryLinks.slice(1)].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
                  isActive(item.to)
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-900'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LangCode)}
              aria-label="Language selector"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="en">English</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
            </select>
            {user ? (
              <button
                type="button"
                onClick={() => void logout().then(() => navigate('/'))}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                {t('nav.signOut')}
              </button>
            ) : (
              <Link
                to="/auth"
                className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white"
              >
                {t('nav.signIn')}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
