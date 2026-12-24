import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Clock,
  ExternalLink,
  Globe,
  Heart,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { TravelMap, type MapMarkerItem } from '../components/TravelMap';
import { VisualCardMedia } from '../components/VisualCardMedia';
import type { Restaurant } from '../types';

interface LocationSuggestion {
  label: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
}

interface SearchApiResponse {
  location: {
    query: string;
    displayName: string;
    city: string;
    state: string;
    country: string;
    lat: number;
    lng: number;
  };
  sources: string[];
  totalFound: number;
  filteredCount: number;
  fromCache: boolean;
  notice?: string;
  restaurants: Restaurant[];
}

interface AiRecommendationResult {
  summary: string;
  recommendations: Array<{
    id: string;
    name: string;
    reason: string;
    bestFor: string;
    dataCompletenessNote: string;
    restaurant: Restaurant;
  }>;
  unavailableNotes: string[];
}

const QUICK_CITIES = [
  'Tirupati',
  'Hyderabad',
  'Chennai',
  'Bengaluru',
  'Kerala',
  'Vijayawada',
  'Goa',
  'Mumbai',
  'Delhi',
];

function getMarkerKind(r: Restaurant): MapMarkerItem['kind'] {
  const cat = `${r.category} ${r.primaryGroup || ''}`.toLowerCase();
  if (cat.includes('cafe') || cat.includes('coffee') || cat.includes('bakery') || cat.includes('juice')) return 'cafe';
  if (cat.includes('street food') || cat.includes('fast food') || cat.includes('sweet') || cat.includes('ice cream')) return 'street_food';
  if (r.foodType === 'Vegetarian' || r.primaryGroup === 'Vegetarian Restaurants') return 'veg';
  if (r.foodType === 'Non-Vegetarian' || r.primaryGroup === 'Non-Vegetarian Restaurants') return 'non_veg';
  if (r.primaryGroup === 'Family Restaurants') return 'family';
  return 'restaurant';
}

export function RestaurantsPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const initialLocation = searchParams.get('destination') || searchParams.get('location') || 'Tirupati';
  const { isFavourited, toggleFavourite, setActiveDestination, language, toast } = useApp();

  const [locationInput, setLocationInput] = useState(initialLocation);
  const [searchedLocation, setSearchedLocation] = useState(initialLocation);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestRef = useRef<HTMLDivElement>(null);

  const [categoryTree, setCategoryTree] = useState<Record<string, string[]>>({});
  const [activeGroup, setActiveGroup] = useState<string>('All');
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [foodType, setFoodType] = useState<string>('Both');
  const [cuisine, setCuisine] = useState<string>('');
  const [budget, setBudget] = useState<string>('all');
  const [minRating, setMinRating] = useState<string>('0');
  const [sort, setSort] = useState<string>('nearest');
  const [nameFilter, setNameFilter] = useState<string>('');
  const [showMap, setShowMap] = useState<boolean>(true);

  const [data, setData] = useState<SearchApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AiRecommendationResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ categories: Record<string, string[]> }>('/restaurants/categories')
      .then((r) => setCategoryTree(r.data.categories))
      .catch(() => {});
  }, []);

  // Click outside autocomplete dropdown
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (suggestRef.current && !suggestRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Debounced live location autocomplete
  useEffect(() => {
    const q = locationInput.trim();
    if (q.length < 2 || q.toLowerCase() === searchedLocation.toLowerCase()) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .get<LocationSuggestion[]>('/restaurants/autocomplete', { params: { q } })
        .then((r) => setSuggestions(r.data))
        .catch(() => setSuggestions([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [locationInput, searchedLocation]);

  const fetchRestaurants = useCallback(
    async (loc: string, forceRefresh = false) => {
      const target = loc.trim();
      if (!target) return;
      setLoading(true);
      setError(null);
      setActiveDestination(target.toLowerCase());
      try {
        const res = await api.get<SearchApiResponse>('/restaurants/search', {
          params: {
            location: target,
            group: activeGroup === 'All' ? 'all' : activeGroup,
            category: activeCategory === 'All' ? 'all' : activeCategory,
            foodType: foodType === 'Both' ? 'all' : foodType,
            cuisine,
            budget,
            minRating: Number(minRating) || undefined,
            q: nameFilter,
            sort,
            refresh: forceRefresh ? 'true' : undefined,
          },
        });
        setData(res.data);
      } catch (err) {
        setError(getErrorMessage(err));
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [activeGroup, activeCategory, foodType, cuisine, budget, minRating, nameFilter, sort, setActiveDestination]
  );

  useEffect(() => {
    void fetchRestaurants(searchedLocation, false);
  }, [searchedLocation, fetchRestaurants]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = locationInput.trim();
    if (!trimmed) return;
    setShowSuggestions(false);
    setAiResult(null);
    setAiError(null);
    setSearchedLocation(trimmed);
  };

  const selectQuickCity = (city: string) => {
    setLocationInput(city);
    setShowSuggestions(false);
    setAiResult(null);
    setAiError(null);
    setSearchedLocation(city);
  };

  const openDetails = async (r: Restaurant) => {
    setSelected(r);
    setDetailLoading(true);
    try {
      const res = await api.get<Restaurant>(`/restaurants/${encodeURIComponent(r.id)}`);
      setSelected(res.data);
    } catch {
      // keep card record
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAiRecommend = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);
    try {
      const res = await api.post<AiRecommendationResult>('/restaurants/recommend', {
        location: searchedLocation,
        foodPreference: foodType,
        budget: budget === 'all' ? undefined : budget,
        category: activeCategory === 'All' ? activeGroup : activeCategory,
        language,
      });
      setAiResult(res.data);
      toast('AI Restaurant Discovery Agent finished ranking.', 'success');
    } catch (err) {
      setAiError(getErrorMessage(err));
    } finally {
      setAiLoading(false);
    }
  };

  const groups = useMemo(() => ['All', ...Object.keys(categoryTree)], [categoryTree]);
  const subcategories = useMemo(() => {
    if (activeGroup === 'All') {
      return ['All', 'Pure Vegetarian Hotels', 'South Indian Vegetarian Hotels', 'Biryani Restaurants', 'Seafood Restaurants', 'Family Dining Restaurants', 'Cafes', 'Street Food Shops', 'Sweet Shops', 'Breakfast and Tiffin Centres'];
    }
    return ['All', ...(categoryTree[activeGroup] || [])];
  }, [activeGroup, categoryTree]);

  const restaurants = data?.restaurants || [];

  const markers: MapMarkerItem[] = useMemo(
    () =>
      restaurants.map((r) => ({
        id: r.id,
        label: r.name,
        subtitle: `${r.category} · ${r.cuisine} · ${r.foodType}`,
        address: r.address,
        extra: r.distanceKm != null ? `${r.distanceKm} km away${r.openingHours ? ` · ${r.openingHours}` : ''}` : r.openingHours || undefined,
        lat: r.lat,
        lng: r.lng,
        kind: getMarkerKind(r),
      })),
    [restaurants]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('restaurantsPage.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            {t('restaurantsPage.subtitle')}
          </p>
        </div>
        {data && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {data.location.city}
            {data.location.state ? `, ${data.location.state}` : ''} · {data.filteredCount} of {data.totalFound} places
            {data.sources.length ? ` · ${data.sources.join(', ')}` : ''}
          </p>
        )}
      </div>

      {/* Dynamic Location Search Bar + Autocomplete */}
      <form
        onSubmit={handleSearchSubmit}
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1" ref={suggestRef}>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={locationInput}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setLocationInput(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder={t('restaurantsPage.searchPlaceholder')}
              aria-label="Enter city or destination"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {showSuggestions && suggestions.length > 0 && (
              <ul className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                {suggestions.map((s) => (
                  <li key={`${s.label}-${s.lat}`}>
                    <button
                      type="button"
                      onClick={() => selectQuickCity(s.city)}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-sky-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                      <span className="truncate font-medium">{s.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t('restaurantsPage.searchBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchRestaurants(searchedLocation, true)}
              disabled={loading}
              title="Re-query live OpenStreetMap Overpass"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('restaurantsPage.refreshBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleAiRecommend()}
              disabled={aiLoading || restaurants.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{t('restaurantsPage.aiRecommendBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMap((v) => !v)}
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                showMap
                  ? 'border-sky-700 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              {showMap ? t('restaurantsPage.hideMap') : t('restaurantsPage.showMap')}
            </button>
          </div>
        </div>

        {/* Quick Destination Suggestions */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Popular searches:</span>
          {QUICK_CITIES.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => selectQuickCity(city)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                searchedLocation.toLowerCase() === city.toLowerCase()
                  ? 'bg-sky-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {city}
            </button>
          ))}
        </div>

        {/* Filter Controls */}
        <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800">
          <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-medium dark:bg-slate-800">
            {(['Both', 'Vegetarian', 'Non-Vegetarian'] as const).map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() => setFoodType(ft)}
                className={`flex-1 whitespace-nowrap rounded-md px-2 py-1.5 transition-colors ${
                  foodType === ft
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {ft === 'Vegetarian' ? t('restaurantsPage.veg') : ft === 'Non-Vegetarian' ? t('restaurantsPage.nonVeg') : t('restaurantsPage.both')}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            placeholder={t('restaurantsPage.cuisinePlaceholder')}
            aria-label="Filter by cuisine"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />

          <select
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            aria-label="Budget range"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Budget: All Ranges</option>
            <option value="budget">Budget (₹)</option>
            <option value="moderate">Moderate (₹₹)</option>
            <option value="premium">Premium (₹₹₹+)</option>
          </select>

          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            aria-label="Minimum rating"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="0">Rating: Any (incl. unrated)</option>
            <option value="3.5">Verified 3.5+</option>
            <option value="4">Verified 4.0+</option>
            <option value="4.5">Verified 4.5+</option>
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort restaurants"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="nearest">Sort: Nearest First</option>
            <option value="rating">Sort: Highest Rated</option>
            <option value="price_asc">Sort: Lowest Price</option>
            <option value="veg_first">Sort: Vegetarian First</option>
            <option value="non_veg_first">Sort: Non-Vegetarian First</option>
            <option value="family_first">Sort: Family Restaurants</option>
          </select>
        </div>
      </form>

      {/* Primary Group Tabs */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => {
              setActiveGroup(g);
              setActiveCategory('All');
            }}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeGroup === g
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {g}
          </button>
        ))}
        <input
          type="text"
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
          placeholder="Filter by name..."
          className="ml-auto w-48 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
      </div>

      {/* Subcategory Buttons */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {subcategories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              activeCategory === cat
                ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Data transparency notice */}
      {data?.notice && (
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
          {data.notice}
        </p>
      )}

      {/* AI Discovery Agent Panel */}
      {(aiError || aiResult) && (
        <section className="mt-6 rounded-2xl border border-teal-200 bg-teal-50/50 p-5 dark:border-teal-900 dark:bg-teal-950/25">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              AI Restaurant Discovery Agent Picks
            </h2>
            <button
              type="button"
              onClick={() => { setAiResult(null); setAiError(null); }}
              className="rounded p-1 text-slate-500 hover:bg-white/60 dark:hover:bg-slate-800"
              aria-label="Close AI recommendations"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {aiError ? (
            <p className="mt-2 text-xs text-rose-700 dark:text-rose-300">{aiError}</p>
          ) : (
            aiResult && (
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">{aiResult.summary}</p>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {aiResult.recommendations.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => void openDetails(rec.restaurant)}
                      className="rounded-xl border border-teal-200/80 bg-white p-3.5 text-left transition-shadow hover:shadow-sm dark:border-teal-900 dark:bg-slate-900"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{rec.name}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-400">{rec.bestFor}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{rec.reason}</p>
                      <p className="mt-1.5 text-[10px] text-slate-500">{rec.dataCompletenessNote}</p>
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </section>
      )}

      {/* Interactive Map with Category Legend */}
      {showMap && markers.length > 0 && (
        <section className="mt-6 space-y-2">
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Map pins:</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-green-700" /> V = Vegetarian</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-red-700" /> N = Non-Veg</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-sky-700" /> F = Family</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-amber-700" /> C = Cafe / Bakery</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-violet-600" /> S = Street Food / Sweets</span>
          </div>
          <TravelMap markers={markers} heightClass="h-96" />
        </section>
      )}

      {/* Error / Loading / Empty / Cards */}
      {error ? (
        <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      ) : loading ? (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          No real restaurants matched your current filters in <strong>{searchedLocation}</strong>. Try clearing a category/rating filter or searching another city.
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((r) => {
            const fav = isFavourited('restaurant', r.id);
            const dietLabel =
              r.foodType === 'Vegetarian'
                ? 'Veg'
                : r.foodType === 'Non-Vegetarian'
                ? 'Non-Veg'
                : r.foodType === 'Both'
                ? 'Veg & Non-Veg'
                : 'Menu type unlisted';
            return (
              <article
                key={r.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <VisualCardMedia
                  imageUrl={r.imageUrl}
                  title={r.name}
                  subtitle={r.category}
                  palette={r.themePalette}
                  variant="restaurant"
                  className="aspect-[16/9]"
                />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {dietLabel} · {r.cuisine}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void toggleFavourite({
                          itemType: 'restaurant',
                          itemId: r.id,
                          title: r.name,
                          subtitle: `${r.cuisine} · ${r.address}`,
                          destinationSlug: r.destinationSlug,
                        })
                      }
                      aria-label={fav ? 'Remove restaurant favourite' : 'Save restaurant'}
                      className={`shrink-0 p-1 ${fav ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'}`}
                    >
                      <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <h2 className="font-display mt-1 text-lg font-bold leading-snug text-slate-900 dark:text-white">
                    {r.name}
                  </h2>

                  <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="line-clamp-2">{r.address}</span>
                  </p>

                  <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <p className="font-mono-num">
                      <span className="font-sans font-medium text-slate-800 dark:text-slate-200">Distance:</span>{' '}
                      {r.distanceKm != null ? `${r.distanceKm} km from center` : t('restaurantsPage.notListed')}
                    </p>
                    <p>
                      <span className="font-medium text-slate-800 dark:text-slate-200">Rating:</span>{' '}
                      {r.verifiedRating != null ? `${r.verifiedRating}/5 (verified)` : t('restaurantsPage.notListed')}
                    </p>
                    <p>
                      <span className="font-medium text-slate-800 dark:text-slate-200">Hours:</span>{' '}
                      {r.openingHours || t('restaurantsPage.notListed')}
                    </p>
                    <p>
                      <span className="font-medium text-slate-800 dark:text-slate-200">Price:</span>{' '}
                      {r.priceRange || t('restaurantsPage.notListed')}
                      {r.avgCostForTwoInr != null ? ` · Approx. ₹${r.avgCostForTwoInr} for two` : ''}
                    </p>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => void openDetails(r)}
                      className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                    >
                      {t('restaurantsPage.viewDetails')}
                    </button>
                    <div className="flex items-center gap-3">
                      {r.website && (
                        <a
                          href={r.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                          <Globe className="h-3 w-3" />
                          <span>{t('restaurantsPage.website')}</span>
                        </a>
                      )}
                      <a
                        href={`https://www.openstreetmap.org/directions?to=${r.lat},${r.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-400"
                      >
                        <span>{t('restaurantsPage.directions')}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Details Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative">
              <VisualCardMedia
                imageUrl={selected.imageUrl}
                title={selected.name}
                subtitle={selected.primaryGroup || selected.category}
                palette={selected.themePalette}
                variant="restaurant"
                className="h-44"
              />
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close details"
                className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/60 text-white hover:bg-slate-950/80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-6 text-xs">
              <p className="text-slate-500 dark:text-slate-400">
                {selected.primaryGroup || selected.category} · {selected.foodType} · {selected.source || 'Live Provider'}
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{selected.name}</h2>
              <p className="flex items-start gap-1.5 text-slate-600 dark:text-slate-300">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                <span>{selected.address}</span>
              </p>

              {detailLoading ? (
                <p className="text-slate-400">Refreshing details...</p>
              ) : (
                <div className="grid gap-2 border-t border-slate-100 pt-3 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  <p><strong>Cuisine:</strong> {selected.cuisine}</p>
                  {selected.subcategories?.length ? (
                    <p><strong>Categories:</strong> {selected.subcategories.join(', ')}</p>
                  ) : null}
                  <p className="flex items-center gap-1.5">
                    <Star className="h-3.5 w-3.5 text-amber-500" />
                    <strong>Rating:</strong> {selected.verifiedRating != null ? `${selected.verifiedRating}/5` : t('restaurantsPage.notListed')}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-sky-600" />
                    <strong>Hours:</strong> {selected.openingHours || t('restaurantsPage.notListed')}
                  </p>
                  {selected.phone && (
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-teal-600" />
                      <strong>Phone:</strong> {selected.phone}
                    </p>
                  )}
                  <p><strong>Price Range:</strong> {selected.priceRange || t('restaurantsPage.notListed')}</p>
                  {selected.popularDishes.length > 0 && (
                    <p><strong>Popular Dishes:</strong> {selected.popularDishes.join(', ')}</p>
                  )}
                  <p className="font-mono-num text-[11px] text-slate-500">
                    Coordinates: {selected.lat.toFixed(5)}, {selected.lng.toFixed(5)}
                    {selected.distanceKm != null ? ` · ${selected.distanceKm} km from center` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500">{selected.sourceNote}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                {selected.website && (
                  <a
                    href={selected.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Globe className="h-3.5 w-3.5" /> {t('restaurantsPage.website')}
                  </a>
                )}
                <a
                  href={`https://www.openstreetmap.org/directions?to=${selected.lat},${selected.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> {t('restaurantsPage.directions')}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
