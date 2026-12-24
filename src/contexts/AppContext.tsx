import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api, setAccessToken } from '../lib/api';
import type { FavouriteItem, LangCode, SavedTrip, TravelPlan, User } from '../types';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  language: LangCode;
  setLanguage: (lang: LangCode) => void;
  activeDestination: string;
  setActiveDestination: (slug: string) => void;
  activePlan: TravelPlan | null;
  setActivePlan: (plan: TravelPlan | null) => void;
  favourites: FavouriteItem[];
  refreshFavourites: () => Promise<void>;
  toggleFavourite: (item: { itemType: FavouriteItem['itemType']; itemId: string; title: string; subtitle?: string; destinationSlug?: string }) => Promise<void>;
  isFavourited: (itemType: FavouriteItem['itemType'], itemId: string) => boolean;
  trips: SavedTrip[];
  refreshTrips: () => Promise<void>;
  toast: (text: string, tone?: ToastMessage['tone']) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('tripmate_theme') : null;
    if (stored === 'dark' || stored === 'light') return stored;
    return 'light';
  });
  const [language, setLanguageState] = useState<LangCode>(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('tripmate_lang') : null;
    return stored === 'te' || stored === 'hi' ? stored : 'en';
  });
  const [activeDestination, setActiveDestination] = useState<string>('kerala');
  const [activePlan, setActivePlan] = useState<TravelPlan | null>(null);
  const [favourites, setFavourites] = useState<FavouriteItem[]>([]);
  const [trips, setTrips] = useState<SavedTrip[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('tripmate_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setLanguage = useCallback(
    (lang: LangCode) => {
      setLanguageState(lang);
      void i18n.changeLanguage(lang);
      window.localStorage.setItem('tripmate_lang', lang);
    },
    [i18n]
  );

  const refreshFavourites = useCallback(async () => {
    try {
      const res = await api.get<FavouriteItem[]>('/favourites');
      setFavourites(res.data);
    } catch {
      // unauthenticated or offline
    }
  }, []);

  const refreshTrips = useCallback(async () => {
    try {
      const res = await api.get<SavedTrip[]>('/trips');
      setTrips(res.data);
    } catch {
      // unauthenticated
    }
  }, []);

  // Silent session restore on mount via HttpOnly refresh cookie
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.post<{ accessToken: string; user: User }>('/auth/refresh');
        if (active && res.data?.accessToken) {
          setAccessToken(res.data.accessToken);
          setUser(res.data.user);
        }
      } catch {
        setAccessToken(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      void refreshFavourites();
      void refreshTrips();
    } else {
      setFavourites([]);
      setTrips([]);
    }
  }, [user, refreshFavourites, refreshTrips]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ accessToken: string; user: User }>('/auth/login', { email, password });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    toast(`Welcome back, ${res.data.user.name}.`, 'success');
  }, [toast]);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await api.post<{ accessToken: string; user: User }>('/auth/register', {
      name,
      email,
      password,
      preferredLanguage: language,
    });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    toast(`Account created. Welcome, ${res.data.user.name}.`, 'success');
  }, [language, toast]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // clear locally either way
    }
    setAccessToken(null);
    setUser(null);
    toast('Signed out.', 'info');
  }, [toast]);

  const isFavourited = useCallback(
    (itemType: FavouriteItem['itemType'], itemId: string) =>
      favourites.some((f) => f.itemType === itemType && f.itemId === itemId),
    [favourites]
  );

  const toggleFavourite = useCallback(
    async (item: { itemType: FavouriteItem['itemType']; itemId: string; title: string; subtitle?: string; destinationSlug?: string }) => {
      if (!user) {
        toast('Please sign in to save favourites.', 'info');
        return;
      }
      const existing = favourites.find((f) => f.itemType === item.itemType && f.itemId === item.itemId);
      if (existing) {
        await api.delete(`/favourites/${existing.id}`);
        setFavourites((prev) => prev.filter((f) => f.id !== existing.id));
        toast('Removed from favourites.', 'info');
      } else {
        const res = await api.post<FavouriteItem>('/favourites', item);
        setFavourites((prev) => [res.data, ...prev]);
        toast('Saved to favourites.', 'success');
      }
    },
    [user, favourites, toast]
  );

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        login,
        register,
        logout,
        theme,
        toggleTheme,
        language,
        setLanguage,
        activeDestination,
        setActiveDestination,
        activePlan,
        setActivePlan,
        favourites,
        refreshFavourites,
        toggleFavourite,
        isFavourited,
        trips,
        refreshTrips,
        toast,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
