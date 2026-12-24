import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Compass,
  Globe,
  Heart,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  Scale,
  Search,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { AdvancedGeoMap, type GeoMapMarker, type GeoRouteLine } from '../components/AdvancedGeoMap';
import { VisualCardMedia } from '../components/VisualCardMedia';
import type {
  CalculatedRoute,
  GlobalAutocompleteSuggestion,
  GlobalCountryEntry,
  GlobalLocation,
  RouteMode,
  WeatherData,
} from '../types';

type ExplorerTab = 'discover' | 'routes' | 'compare';

const THEME_FILTERS = [
  { id: 'all', label: 'All Worldwide' },
  { id: 'trending', label: 'Trending' },
  { id: 'hidden-gem', label: 'Hidden Gems' },
  { id: 'photography', label: 'Photography' },
  { id: 'family', label: 'Family-Friendly' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'historical', label: 'Historical' },
  { id: 'religious', label: 'Religious' },
  { id: 'beach', label: 'Beaches & Islands' },
  { id: 'hill', label: 'Hill Stations' },
];

interface ComparisonResult {
  straightLineKm: number;
  preferredCurrency: string;
  a: { location: GlobalLocation; weather: WeatherData; currency: { code: string; rateToPreferred: number; source: string } };
  b: { location: GlobalLocation; weather: WeatherData; currency: { code: string; rateToPreferred: number; source: string } };
}

export function ExploreWorldPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isFavourited, toggleFavourite, toast } = useApp();

  const [tab, setTab] = useState<ExplorerTab>((searchParams.get('tab') as ExplorerTab) || 'discover');
  const [continents, setContinents] = useState<Array<{ name: string; countryCount: number; countries: GlobalCountryEntry[] }>>([]);
  const [selectedContinent, setSelectedContinent] = useState<string>('All');
  const [selectedCountry, setSelectedCountry] = useState<GlobalCountryEntry | null>(null);
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');

  // Search + autocomplete
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GlobalAutocompleteSuggestion[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalLocation[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const suggestRef = useRef<HTMLDivElement>(null);

  // Route Planner state
  const [origin, setOrigin] = useState('Tirupati');
  const [destination, setDestination] = useState('Hyderabad');
  const [waypoints, setWaypoints] = useState<string[]>([]);
  const [mode, setMode] = useState<RouteMode>('driving');
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [calculatedRoute, setCalculatedRoute] = useState<CalculatedRoute | null>(null);

  // Comparison state
  const [compareA, setCompareA] = useState('Kyoto, Japan');
  const [compareB, setCompareB] = useState('Santorini, Greece');
  const [preferredCurrency, setPreferredCurrency] = useState('INR');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);

  useEffect(() => {
    api
      .get<{ continents: Array<{ name: string; countryCount: number; countries: GlobalCountryEntry[] }> }>('/locations/continents')
      .then((r) => setContinents(r.data.continents))
      .catch(() => setContinents([]));
  }, []);

  // Load shared route if ?route=<id> present
  useEffect(() => {
    const routeId = searchParams.get('route');
    if (routeId) {
      setTab('routes');
      api
        .get<{ route: CalculatedRoute }>(`/locations/routes/${encodeURIComponent(routeId)}`)
        .then((r) => {
          setCalculatedRoute(r.data.route);
          setOrigin(r.data.route.origin.name);
          setDestination(r.data.route.destination.name);
          setMode(r.data.route.mode);
          setWaypoints(r.data.route.waypoints.map((w) => w.name));
        })
        .catch(() => undefined);
    }
  }, [searchParams]);

  // Autocomplete debounce
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      api
        .get<{ suggestions: GlobalAutocompleteSuggestion[] }>('/locations/autocomplete', { params: { q } })
        .then((r) => setSuggestions(r.data.suggestions || []))
        .catch(() => setSuggestions([]));
    }, 320);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (suggestRef.current && !suggestRef.current.contains(e.target as Node)) {
        setShowSuggest(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const allCountries = useMemo(
    () => continents.flatMap((c) => c.countries),
    [continents]
  );

  const visibleCountries = useMemo(() => {
    const pool =
      selectedContinent === 'All'
        ? allCountries
        : allCountries.filter((c) => c.continent === selectedContinent);
    if (themeFilter === 'all') return pool;
    return pool.filter((c) => c.majorCities.some((city) => city.tags.includes(themeFilter)));
  }, [allCountries, selectedContinent, themeFilter]);

  const handleGlobalSearch = async (searchText?: string) => {
    const q = (searchText ?? query).trim();
    if (!q) return;
    setShowSuggest(false);
    setSearching(true);
    setSearchError(null);
    setTab('discover');
    try {
      const res = await api.get<{ locations: GlobalLocation[] }>('/locations/search', {
        params: { q, limit: 10 },
      });
      setSearchResults(res.data.locations || []);
      if (!res.data.locations?.length) {
        setSearchError(`No locations found for "${q}". Try adding a country or region name.`);
      }
    } catch (err) {
      setSearchError(getErrorMessage(err));
    } finally {
      setSearching(false);
    }
  };

  const handleOpenCity = async (cityName: string, countryName?: string) => {
    const full = countryName ? `${cityName}, ${countryName}` : cityName;
    setSearching(true);
    try {
      const res = await api.get<{ location: GlobalLocation }>('/locations/geocode', { params: { q: full } });
      if (res.data.location?.id) {
        navigate(`/location/${encodeURIComponent(res.data.location.id)}`);
      }
    } catch (err) {
      toast(getErrorMessage(err), 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleCalculateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim()) return;
    setRouteLoading(true);
    setRouteError(null);
    try {
      const res = await api.post<{ route: CalculatedRoute }>('/locations/routes/calculate', {
        origin: { name: origin.trim() },
        destination: { name: destination.trim() },
        waypoints: waypoints.map((w) => w.trim()).filter(Boolean).map((name) => ({ name })),
        mode,
      });
      setCalculatedRoute(res.data.route);
      setSearchParams({ tab: 'routes', route: res.data.route.id });
    } catch (err) {
      setRouteError(getErrorMessage(err));
      setCalculatedRoute(null);
    } finally {
      setRouteLoading(false);
    }
  };

  const handleShareRoute = async () => {
    if (!calculatedRoute) return;
    const url = `${window.location.origin}/explore-world?tab=routes&route=${calculatedRoute.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Shareable route link copied!', 'success');
    } catch {
      toast(`Route ID: ${calculatedRoute.id}`, 'info');
    }
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compareA.trim() || !compareB.trim()) return;
    setCompareLoading(true);
    setCompareError(null);
    try {
      const res = await api.post<ComparisonResult>('/locations/compare', {
        locationA: compareA.trim(),
        locationB: compareB.trim(),
        preferredCurrency,
      });
      setComparison(res.data);
    } catch (err) {
      setCompareError(getErrorMessage(err));
      setComparison(null);
    } finally {
      setCompareLoading(false);
    }
  };

  const discoverMarkers: GeoMapMarker[] = useMemo(() => {
    if (searchResults.length > 0) {
      return searchResults.map((l) => ({
        id: l.id,
        label: l.name,
        categoryLabel: `${l.category}${l.country ? ` · ${l.country}` : ''}`,
        address: [l.city, l.state, l.country].filter(Boolean).join(', '),
        lat: l.lat,
        lng: l.lng,
        imageUrl: l.imageUrl,
        kind: 'attractions',
        detailsPath: `/location/${encodeURIComponent(l.id)}`,
      }));
    }
    return visibleCountries.map((c) => ({
      id: `country-${c.code}`,
      label: c.name,
      categoryLabel: `${c.continent} · ${c.currencyCode}`,
      address: `Capital: ${c.capital} · ${c.majorCities.length} featured cities`,
      lat: c.lat,
      lng: c.lng,
      kind: 'attractions',
      onSelect: () => {
        setSelectedCountry(c);
        window.scrollTo({ top: 420, behavior: 'smooth' });
      },
    }));
  }, [searchResults, visibleCountries]);

  const routeMarkers: GeoMapMarker[] = useMemo(() => {
    if (!calculatedRoute) return [];
    return [
      {
        id: 'route-origin',
        label: calculatedRoute.origin.name,
        categoryLabel: 'Starting Point',
        lat: calculatedRoute.origin.lat,
        lng: calculatedRoute.origin.lng,
        kind: 'origin',
      },
      ...calculatedRoute.waypoints.map((w, i) => ({
        id: `route-wp-${i}`,
        label: w.name,
        categoryLabel: `Stop ${i + 1}`,
        lat: w.lat,
        lng: w.lng,
        kind: 'waypoint' as const,
      })),
      {
        id: 'route-dest',
        label: calculatedRoute.destination.name,
        categoryLabel: 'Destination',
        lat: calculatedRoute.destination.lat,
        lng: calculatedRoute.destination.lng,
        kind: 'destination',
      },
    ];
  }, [calculatedRoute]);

  const routeLines: GeoRouteLine[] = useMemo(() => {
    if (!calculatedRoute) return [];
    return [
      { coordinates: calculatedRoute.coordinates, color: '#0284c7' },
      ...calculatedRoute.alternatives.map((alt) => ({
        coordinates: alt.coordinates,
        color: '#64748b',
        dashed: true,
      })),
    ];
  }, [calculatedRoute]);

  const exampleSearches = [
    'Eiffel Tower, Paris',
    'Tirumala, Andhra Pradesh',
    'Niagara Falls, Canada',
    'Burj Khalifa, Dubai',
    'Bali, Indonesia',
    'Swiss Alps, Switzerland',
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header + Global Search */}
      <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-sky-950 via-slate-900 to-teal-950 p-6 text-white shadow-sm sm:p-10 dark:border-slate-800">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Worldwide Geospatial Discovery</span>
            </p>
            <h1 className="font-display mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              {t('worldExplorer.title')}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {t('worldExplorer.subtitle')}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 rounded-xl bg-white/10 p-1 backdrop-blur">
            {([
              { id: 'discover', label: t('worldExplorer.exploreTab'), icon: Compass },
              { id: 'routes', label: t('worldExplorer.routeTab'), icon: RouteIcon },
              { id: 'compare', label: t('worldExplorer.compareTab'), icon: Scale },
            ] as Array<{ id: ExplorerTab; label: string; icon: typeof Compass }>).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  setSearchParams({ tab: id });
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Worldwide Autocomplete Search Bar */}
        <div className="relative mt-6" ref={suggestRef}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGlobalSearch();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onFocus={() => setShowSuggest(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggest(true);
                }}
                placeholder={t('worldExplorer.searchPlaceholder')}
                className="w-full rounded-xl border border-white/20 bg-white py-3 pr-4 pl-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-500 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-sky-400 disabled:opacity-60"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>{t('worldExplorer.searchBtn')}</span>
            </button>
          </form>

          {showSuggest && suggestions.length > 0 && (
            <div className="absolute right-0 left-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setShowSuggest(false);
                    setQuery(s.displayLabel);
                    navigate(`/location/${encodeURIComponent(s.id)}`);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {[s.city !== s.name ? s.city : '', s.state, s.country].filter(Boolean).join(', ')}
                        {' · '}
                        {s.category}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-[11px] text-slate-400">
                    {s.lat.toFixed(3)}, {s.lng.toFixed(3)}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span className="font-medium text-slate-400">Try:</span>
            {exampleSearches.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setQuery(ex);
                  void handleGlobalSearch(ex);
                }}
                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 transition-colors hover:bg-white/15"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TAB 1: DISCOVER */}
      {tab === 'discover' && (
        <div className="mt-8 space-y-8">
          {/* Search Results Panel */}
          {searchError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {searchError}
            </div>
          )}

          {searchResults.length > 0 && (
            <section>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Search Results ({searchResults.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setSearchResults([])}
                  className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                >
                  Reset to World Map
                </button>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {searchResults.map((loc) => {
                  const fav = isFavourited('global_location', loc.id);
                  return (
                    <article
                      key={loc.id}
                      className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                            {loc.category} · {loc.continent}
                          </p>
                          <h3 className="font-display mt-0.5 truncate text-lg font-bold text-slate-900 dark:text-white">
                            {loc.name}
                          </h3>
                        </div>
                        <button
                          type="button"
                          aria-label={fav ? 'Remove favourite' : 'Save favourite'}
                          onClick={() =>
                            void toggleFavourite({
                              itemType: 'global_location',
                              itemId: loc.id,
                              title: loc.name,
                              subtitle: [loc.state, loc.country].filter(Boolean).join(', '),
                              destinationSlug: loc.slug,
                            })
                          }
                          className={`rounded-md p-1 ${fav ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'}`}
                        >
                          <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                        {loc.displayName}
                      </p>
                      <p className="font-mono-num mt-2 text-[11px] text-slate-500">
                        {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)} · {loc.currencyCode}
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 mt-4 dark:border-slate-800">
                        <span className="text-[11px] text-slate-500">{loc.provider}</span>
                        <button
                          type="button"
                          onClick={() => navigate(`/location/${encodeURIComponent(loc.id)}`)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                        >
                          <span>{t('worldExplorer.openDetails')}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Continent + Smart Theme Filters + View Toggle */}
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {['All', ...continents.map((c) => c.name)].map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setSelectedContinent(name);
                      setSelectedCountry(null);
                    }}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      selectedContinent === name
                        ? 'bg-sky-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium ${
                    viewMode === 'map' ? 'bg-slate-900 text-white dark:bg-sky-600' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>{t('worldExplorer.viewMap')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium ${
                    viewMode === 'list' ? 'bg-slate-900 text-white dark:bg-sky-600' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>{t('worldExplorer.viewList')}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {THEME_FILTERS.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setThemeFilter(tf.id)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    themeFilter === tf.id
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive World Map */}
          {viewMode === 'map' && (
            <AdvancedGeoMap
              markers={discoverMarkers}
              center={[20, 12]}
              defaultZoom={2}
              heightClass="h-[480px]"
              cluster={true}
              showLegend={false}
            />
          )}

          {/* Selected Country Drill-Down */}
          {selectedCountry && (
            <section className="rounded-2xl border border-sky-200 bg-sky-50/60 p-6 dark:border-sky-900 dark:bg-sky-950/30">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400">
                    {selectedCountry.continent} · {selectedCountry.currencyCode}
                  </p>
                  <h2 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                    {selectedCountry.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Capital: {selectedCountry.capital} · Key regions: {selectedCountry.states.join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCountry(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Close
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {selectedCountry.majorCities.map((city) => (
                  <button
                    key={city.name}
                    type="button"
                    onClick={() => void handleOpenCity(city.name, selectedCountry.name)}
                    className="group flex flex-col items-start rounded-xl border border-white/80 bg-white p-4 text-left shadow-sm transition-all hover:border-sky-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="font-display text-base font-bold text-slate-900 group-hover:text-sky-700 dark:text-white dark:group-hover:text-sky-400">
                      {city.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{city.state}</p>
                    <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400">
                      <span>Open Live Map & Guide</span>
                      <ArrowRight className="h-3 w-3" />
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Country Directory Cards */}
          <section>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {selectedContinent === 'All' ? 'Explore Countries Worldwide' : `${selectedContinent} Destinations`} ({visibleCountries.length})
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleCountries.map((country) => (
                <article
                  key={country.code}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <VisualCardMedia
                    title={country.name}
                    subtitle={`${country.continent} · ${country.currencyCode}`}
                    palette={
                      country.continent === 'Asia'
                        ? 'emerald-teal'
                        : country.continent === 'Europe'
                        ? 'indigo-sky'
                        : country.continent === 'North America'
                        ? 'cyan-slate'
                        : country.continent === 'South America'
                        ? 'amber-emerald'
                        : country.continent === 'Africa'
                        ? 'amber-rose'
                        : 'sky-teal'
                    }
                    variant="destination"
                    className="aspect-[16/9]"
                  />
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Capital: {country.capital} · {country.states.length} regions
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {country.majorCities.map((city) => (
                        <button
                          key={city.name}
                          type="button"
                          onClick={() => void handleOpenCity(city.name, country.name)}
                          className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-sky-100 hover:text-sky-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-sky-950/60 dark:hover:text-sky-300"
                        >
                          {city.name}
                        </button>
                      ))}
                    </div>
                    <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 mt-4 dark:border-slate-800">
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {country.lat.toFixed(2)}, {country.lng.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedCountry(country)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        <span>Explore Regions</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: MULTI-STOP ROUTE PLANNER */}
      {tab === 'routes' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCalculateRoute}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Multi-Stop Route Planner
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Computes real OSRM road-network distances alongside straight-line Haversine distance.
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Starting Location</label>
              <input
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g., Tirupati"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            {waypoints.map((wp, idx) => (
              <div key={idx} className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Intermediate Stop {idx + 1}</label>
                  <input
                    type="text"
                    value={wp}
                    onChange={(e) => setWaypoints((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    placeholder="e.g., Nellore"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setWaypoints((prev) => prev.filter((_, i) => i !== idx))}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  aria-label="Remove stop"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setWaypoints((prev) => (prev.length < 5 ? [...prev, ''] : prev))}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Intermediate Stop</span>
            </button>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Destination</label>
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g., Hyderabad"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Travel Mode</label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(['driving', 'walking', 'cycling'] as RouteMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold capitalize transition-colors ${
                      mode === m
                        ? 'border-sky-700 bg-sky-700 text-white'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={routeLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              {routeLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
              <span>Calculate Route</span>
            </button>

            {routeError && (
              <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">
                {routeError}
              </p>
            )}

            {calculatedRoute && (
              <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs dark:border-sky-900 dark:bg-sky-950/30">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-slate-500">Road Route Distance</p>
                    <p className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                      {calculatedRoute.roadDistanceKm} km
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Straight-Line</p>
                    <p className="font-mono-num text-lg font-bold text-slate-700 dark:text-slate-300">
                      {calculatedRoute.straightLineKm} km
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-sky-200/80 pt-2 dark:border-sky-900">
                  <span className="text-slate-600 dark:text-slate-300">
                    Est. Duration:{' '}
                    <strong className="font-mono-num">
                      {Math.floor(calculatedRoute.durationMinutes / 60)}h {calculatedRoute.durationMinutes % 60}m
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleShareRoute()}
                    className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-400"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </button>
                </div>
                {calculatedRoute.alternatives.length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    {calculatedRoute.alternatives.length} alternative road route(s) shown as dashed lines.
                  </p>
                )}
              </div>
            )}
          </form>

          <div className="lg:col-span-8">
            <AdvancedGeoMap
              markers={routeMarkers}
              routes={routeLines}
              center={[15.9, 78.8]}
              defaultZoom={6}
              heightClass="h-[540px]"
              cluster={false}
            />
          </div>
        </div>
      )}

      {/* TAB 3: COUNTRY / CITY COMPARISON */}
      {tab === 'compare' && (
        <div className="mt-8 space-y-6">
          <form
            onSubmit={handleCompare}
            className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Location A</label>
              <input
                type="text"
                value={compareA}
                onChange={(e) => setCompareA(e.target.value)}
                placeholder="City or country"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Location B</label>
              <input
                type="text"
                value={compareB}
                onChange={(e) => setCompareB(e.target.value)}
                placeholder="City or country"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Your Currency</label>
              <select
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AED', 'SGD', 'AUD', 'CAD'].map((cur) => (
                  <option key={cur} value={cur}>{cur}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={compareLoading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
              >
                {compareLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>Compare Live</span>
              </button>
            </div>
          </form>

          {compareError && (
            <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">
              {compareError}
            </div>
          )}

          {comparison && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                Straight-line distance between <strong>{comparison.a.location.name}</strong> and{' '}
                <strong>{comparison.b.location.name}</strong>:{' '}
                <strong className="font-mono-num text-sky-700 dark:text-sky-400">
                  {comparison.straightLineKm.toLocaleString()} km
                </strong>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                {[comparison.a, comparison.b].map((side) => (
                  <article
                    key={side.location.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  >
                    <VisualCardMedia
                      imageUrl={side.location.imageUrl}
                      title={side.location.name}
                      subtitle={[side.location.state, side.location.country].filter(Boolean).join(', ')}
                      palette="indigo-sky"
                      className="aspect-[16/9]"
                    />
                    <div className="space-y-3 p-5 text-sm">
                      <p className="font-mono-num text-xs text-slate-500">
                        Coords: {side.location.lat.toFixed(4)}, {side.location.lng.toFixed(4)}
                      </p>
                      <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                        <div>
                          <p className="text-slate-500">Live Weather</p>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {side.weather.available ? `${side.weather.temperatureC}°C · ${side.weather.condition}` : 'Unavailable'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Currency Rate</p>
                          <p className="font-mono-num font-semibold text-slate-900 dark:text-white">
                            1 {side.currency.code} = {side.currency.rateToPreferred} {comparison.preferredCurrency}
                          </p>
                        </div>
                      </div>
                      {side.location.description && (
                        <p className="line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {side.location.description}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/location/${encodeURIComponent(side.location.id)}`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        <span>Open Full Guide & Map</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <AdvancedGeoMap
                markers={[
                  {
                    id: comparison.a.location.id,
                    label: comparison.a.location.name,
                    categoryLabel: comparison.a.location.country,
                    lat: comparison.a.location.lat,
                    lng: comparison.a.location.lng,
                    kind: 'origin',
                    detailsPath: `/location/${encodeURIComponent(comparison.a.location.id)}`,
                  },
                  {
                    id: comparison.b.location.id,
                    label: comparison.b.location.name,
                    categoryLabel: comparison.b.location.country,
                    lat: comparison.b.location.lat,
                    lng: comparison.b.location.lng,
                    kind: 'destination',
                    detailsPath: `/location/${encodeURIComponent(comparison.b.location.id)}`,
                  },
                ]}
                routes={[
                  {
                    coordinates: [
                      [comparison.a.location.lat, comparison.a.location.lng],
                      [comparison.b.location.lat, comparison.b.location.lng],
                    ],
                    color: '#0284c7',
                    dashed: true,
                  },
                ]}
                heightClass="h-[340px]"
                cluster={false}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
