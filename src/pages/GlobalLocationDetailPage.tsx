import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  CloudSun,
  Coins,
  Compass,
  Download,
  ExternalLink,
  Heart,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Sparkles,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { AdvancedGeoMap, type GeoMapMarker, type GeoRouteLine } from '../components/AdvancedGeoMap';
import { VisualCardMedia } from '../components/VisualCardMedia';
import type { CalculatedRoute, GlobalLocation, NearbyCategory, NearbyPlace, RouteMode, WeatherData } from '../types';

const RADIUS_OPTIONS = [1, 5, 10, 25, 50, 100];

const NEARBY_TABS: Array<{ id: NearbyCategory; label: string }> = [
  { id: 'all', label: 'All Nearby' },
  { id: 'attractions', label: 'Attractions' },
  { id: 'hotels', label: 'Hotels' },
  { id: 'veg_restaurants', label: 'Veg Restaurants' },
  { id: 'non_veg_restaurants', label: 'Non-Veg' },
  { id: 'family_restaurants', label: 'Family Dining' },
  { id: 'cafes', label: 'Cafes' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'museums', label: 'Museums' },
  { id: 'parks', label: 'Parks' },
  { id: 'historical', label: 'Historical' },
  { id: 'natural', label: 'Natural' },
  { id: 'airports', label: 'Airports' },
  { id: 'railway_stations', label: 'Railway' },
  { id: 'bus_stations', label: 'Bus Stations' },
  { id: 'hospitals', label: 'Hospitals' },
];

interface AgentReport {
  overview: string;
  bestTimeToVisit: string;
  localCultureAndFestivals: string;
  famousLocalFood: string[];
  shoppingHighlights: string[];
  transportSummary: string;
  safetyTips: string[];
  estimatedDailyBudgetLocal: string;
  budgetNote: string;
  coordinatedHighlights: string[];
  unavailableNotes: string[];
}

export function GlobalLocationDetailPage() {
  const { locationId } = useParams<{ locationId: string }>();
  const { t } = useTranslation();
  const { isFavourited, toggleFavourite, language, toast } = useApp();

  const [loc, setLoc] = useState<GlobalLocation | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [preferredCurrency, setPreferredCurrency] = useState('INR');
  const [exchange, setExchange] = useState<{ localCode: string; preferredCode: string; rate: number; source: string } | null>(null);
  const [sampleAmount, setSampleAmount] = useState(100);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Nearby state
  const [radiusKm, setRadiusKm] = useState(10);
  const [activeCategory, setActiveCategory] = useState<NearbyCategory>('all');
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>([]);
  const [nearbySources, setNearbySources] = useState<string[]>([]);

  // Quick Route Finder state
  const [routeFrom, setRouteFrom] = useState('');
  const [routeMode, setRouteMode] = useState<RouteMode>('driving');
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeErr, setRouteErr] = useState<string | null>(null);
  const [activeRoute, setActiveRoute] = useState<CalculatedRoute | null>(null);

  // AI Research Agent state
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentReport, setAgentReport] = useState<AgentReport | null>(null);

  useEffect(() => {
    if (!locationId) return;
    setLoading(true);
    setError(null);
    setAgentReport(null);
    setActiveRoute(null);
    api
      .get<{
        location: GlobalLocation;
        weather: WeatherData;
        currency: { localCode: string; preferredCode: string; rate: number; source: string };
      }>(`/locations/${encodeURIComponent(locationId)}`, { params: { currency: preferredCurrency } })
      .then((r) => {
        setLoc(r.data.location);
        setWeather(r.data.weather);
        setExchange(r.data.currency);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [locationId, preferredCurrency]);

  useEffect(() => {
    if (!loc) return;
    setNearbyLoading(true);
    api
      .get<{ places: NearbyPlace[]; sources: string[] }>('/locations/nearby', {
        params: {
          lat: loc.lat,
          lng: loc.lng,
          radiusKm,
          categories: activeCategory === 'all' ? 'all' : activeCategory,
        },
      })
      .then((r) => {
        setNearbyPlaces(r.data.places || []);
        setNearbySources(r.data.sources || []);
      })
      .catch(() => {
        setNearbyPlaces([]);
        setNearbySources([]);
      })
      .finally(() => setNearbyLoading(false));
  }, [loc?.id, radiusKm, activeCategory]);

  const handleComputeRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loc || !routeFrom.trim()) return;
    setRouteLoading(true);
    setRouteErr(null);
    try {
      const r = await api.get<{ route: CalculatedRoute }>(`/locations/${encodeURIComponent(loc.id)}/routes`, {
        params: { from: routeFrom.trim(), mode: routeMode },
      });
      setActiveRoute(r.data.route);
    } catch (err) {
      setRouteErr(getErrorMessage(err));
      setActiveRoute(null);
    } finally {
      setRouteLoading(false);
    }
  };

  const handleRunAgent = async () => {
    if (!loc) return;
    setAgentLoading(true);
    setAgentError(null);
    try {
      const r = await api.post<{ agentReport: AgentReport }>('/locations/recommend', {
        locationId: loc.id,
        preferredCurrency,
        language,
      });
      setAgentReport(r.data.agentReport);
    } catch (err) {
      setAgentError(getErrorMessage(err));
    } finally {
      setAgentLoading(false);
    }
  };

  const mapMarkers: GeoMapMarker[] = useMemo(() => {
    if (!loc) return [];
    const centerPin: GeoMapMarker = {
      id: `center-${loc.id}`,
      label: loc.name,
      categoryLabel: `${loc.category} · ${loc.country}`,
      address: [loc.city, loc.state, loc.country].filter(Boolean).join(', '),
      lat: loc.lat,
      lng: loc.lng,
      imageUrl: loc.imageUrl,
      kind: 'center',
    };
    const nearbyPins: GeoMapMarker[] = nearbyPlaces.map((p) => ({
      id: p.id,
      label: p.name,
      categoryLabel: p.categoryLabel,
      address: p.address,
      lat: p.lat,
      lng: p.lng,
      distanceKm: p.distanceKm,
      rating: p.rating,
      kind: p.category,
    }));
    if (activeRoute) {
      return [
        {
          id: 'quick-origin',
          label: activeRoute.origin.name,
          categoryLabel: 'Starting Point',
          lat: activeRoute.origin.lat,
          lng: activeRoute.origin.lng,
          kind: 'origin',
        },
        centerPin,
        ...nearbyPins,
      ];
    }
    return [centerPin, ...nearbyPins];
  }, [loc, nearbyPlaces, activeRoute]);

  const mapRoutes: GeoRouteLine[] = useMemo(() => {
    if (!activeRoute) return [];
    return [
      { coordinates: activeRoute.coordinates, color: '#0284c7' },
      ...activeRoute.alternatives.map((a) => ({ coordinates: a.coordinates, color: '#64748b', dashed: true })),
    ];
  }, [activeRoute]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-sky-600" />
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Loading live geographical data...</p>
      </div>
    );
  }

  if (error || !loc) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-base font-semibold text-rose-600">{error || 'Location not found.'}</p>
        <Link to="/explore-world" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Back to Explore the World
        </Link>
      </div>
    );
  }

  const fav = isFavourited('global_location', loc.id);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/explore-world"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-sky-700 dark:text-slate-400 dark:hover:text-sky-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Explore the World</span>
      </Link>

      {/* Hero Banner */}
      <div className="mt-4 grid gap-6 overflow-hidden rounded-3xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="lg:col-span-5">
          <VisualCardMedia
            imageUrl={loc.imageUrl}
            title={loc.name}
            subtitle={[loc.state, loc.country].filter(Boolean).join(', ')}
            palette="indigo-sky"
            className="h-64 w-full lg:h-full"
          />
        </div>
        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              {loc.continent} · {loc.category} · {loc.provider}
            </p>
            <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {loc.name}
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
              <MapPin className="h-4 w-4 shrink-0 text-sky-600" />
              <span>{[loc.city, loc.state, loc.country].filter(Boolean).join(', ')}</span>
            </p>
            <p className="font-mono-num mt-2 text-xs text-slate-500">
              Coordinates: {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)} · Local Currency: {loc.currencyCode}
            </p>
            {loc.description && (
              <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {loc.description}
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                void toggleFavourite({
                  itemType: 'global_location',
                  itemId: loc.id,
                  title: loc.name,
                  subtitle: [loc.state, loc.country].filter(Boolean).join(', '),
                  destinationSlug: loc.slug,
                })
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                fav
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${fav ? 'fill-current' : ''}`} />
              <span>{fav ? 'Saved' : t('worldExplorer.saveFavourite')}</span>
            </button>
            <a
              href={`/api/v1/locations/${encodeURIComponent(loc.id)}/guide-pdf`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('worldExplorer.downloadPdf')}</span>
            </a>
            <Link
              to={`/planner?destination=${encodeURIComponent(loc.name)}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Plan This Trip</span>
            </Link>
            <Link
              to={`/restaurants?location=${encodeURIComponent(loc.city || loc.name)}`}
              onClick={() => toast(`Opening restaurant discovery for ${loc.city || loc.name}`, 'info')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <span>Food & Restaurants</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Live Weather + Currency Row */}
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <CloudSun className="h-4 w-4 text-amber-500" />
              <span>Live Weather</span>
            </h2>
            <span className="text-[11px] text-slate-500">{weather?.source}</span>
          </div>
          {weather?.available ? (
            <div className="mt-3 space-y-3">
              <div className="flex items-baseline gap-3">
                <span className="font-mono-num text-3xl font-bold text-slate-900 dark:text-white">
                  {weather.temperatureC}°C
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-300">{weather.condition}</span>
              </div>
              {weather.forecast.length > 0 && (
                <div className="grid grid-cols-5 gap-2 text-center text-[11px]">
                  {weather.forecast.map((d) => (
                    <div key={d.date} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/70">
                      <p className="text-slate-500">{d.date.slice(5)}</p>
                      <p className="font-mono-num mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {d.maxC}° / {d.minC}°
                      </p>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {weather.clothingTips[0]} · {weather.activityTips[0]}
              </p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Live weather data is currently unavailable for this location.</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Coins className="h-4 w-4 text-emerald-600" />
              <span>Local Currency & Conversion</span>
            </h2>
            <span className="text-[11px] text-slate-500">{exchange?.source}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input
              type="number"
              min={1}
              value={sampleAmount}
              onChange={(e) => setSampleAmount(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono-num w-28 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{loc.currencyCode}</span>
            <span className="text-slate-400">=</span>
            <span className="font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
              {exchange ? (sampleAmount * exchange.rate).toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}
            </span>
            <select
              value={preferredCurrency}
              onChange={(e) => setPreferredCurrency(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
            >
              {['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AED', 'SGD', 'AUD', 'CAD'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          {exchange && (
            <p className="font-mono-num mt-3 text-xs text-slate-500">
              Live Rate: 1 {exchange.localCode} = {exchange.rate} {exchange.preferredCode}
            </p>
          )}
          <form onSubmit={handleComputeRoute} className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <input
              type="text"
              value={routeFrom}
              onChange={(e) => setRouteFrom(e.target.value)}
              placeholder="Route from (city or landmark)..."
              className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={routeMode}
              onChange={(e) => setRouteMode(e.target.value as RouteMode)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="driving">Driving</option>
              <option value="walking">Walking</option>
              <option value="cycling">Cycling</option>
            </select>
            <button
              type="submit"
              disabled={routeLoading}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600"
            >
              <Navigation className="h-3 w-3" />
              <span>{routeLoading ? '...' : 'Route'}</span>
            </button>
          </form>
          {routeErr && <p className="mt-2 text-xs text-rose-600">{routeErr}</p>}
          {activeRoute && (
            <p className="font-mono-num mt-2 text-xs text-sky-700 dark:text-sky-400">
              Road: {activeRoute.roadDistanceKm} km ({Math.floor(activeRoute.durationMinutes / 60)}h {activeRoute.durationMinutes % 60}m) · Straight-line: {activeRoute.straightLineKm} km
            </p>
          )}
        </div>
      </div>

      {/* Individual Interactive Geo Map + Nearby Discovery Controls */}
      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Interactive Map & Nearby Discovery
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {nearbyLoading
                ? 'Searching live OpenStreetMap Overpass records...'
                : `${nearbyPlaces.length} live places within ${radiusKm} km${nearbySources.length ? ` · ${nearbySources.join(', ')}` : ''}`}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Radius:</span>
            {RADIUS_OPTIONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusKm(r)}
                className={`font-mono-num rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  radiusKm === r
                    ? 'bg-sky-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {NEARBY_TABS.map((nt) => (
            <button
              key={nt.id}
              type="button"
              onClick={() => setActiveCategory(nt.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                activeCategory === nt.id
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {nt.label}
            </button>
          ))}
        </div>

        <AdvancedGeoMap
          markers={mapMarkers}
          routes={mapRoutes}
          center={[loc.lat, loc.lng]}
          defaultZoom={radiusKm <= 5 ? 13 : radiusKm <= 25 ? 11 : 9}
          heightClass="h-[480px]"
          cluster={true}
          showLegend={true}
        />
      </section>

      {/* Nearby Places Cards */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Nearby Listings ({nearbyPlaces.length})
        </h2>
        {nearbyLoading ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : nearbyPlaces.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No public records found for this category within {radiusKm} km. Try expanding the radius or choosing All Nearby.
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {nearbyPlaces.slice(0, 24).map((p) => (
              <article
                key={p.id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                      {p.categoryLabel}
                      {p.stars ? ` · ${p.stars}★` : ''}
                    </p>
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">{p.name}</h3>
                  </div>
                  <span className="font-mono-num shrink-0 text-[11px] font-medium text-slate-500">
                    {p.distanceKm.toFixed(1)} km
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{p.address}</p>
                {p.openingHours && <p className="mt-1 text-[11px] text-slate-500">Hours: {p.openingHours}</p>}
                {p.amenities && p.amenities.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-500">{p.amenities.join(' · ')}</p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-3 text-xs">
                  {p.phone && (
                    <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                      <Phone className="h-3 w-3" /> {p.phone}
                    </span>
                  )}
                  {p.website && (
                    <a
                      href={p.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-400"
                    >
                      <span>Website</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <a
                    href={`https://www.openstreetmap.org/directions?to=${p.lat},${p.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Directions →
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* AI Global Destination Research Agent */}
      <section className="mt-10 rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-50 to-sky-50/50 p-6 dark:border-slate-800 dark:from-slate-900 dark:to-sky-950/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white">
              <Sparkles className="h-5 w-5 text-sky-600" />
              <span>AI Destination Research Report</span>
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Coordinates live weather, currency, nearby attractions, hotels, and restaurants into one honest brief.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRunAgent()}
            disabled={agentLoading}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
          >
            {agentLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{agentLoading ? 'Researching...' : 'Generate AI Guide'}</span>
          </button>
        </div>

        {agentError && (
          <p className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">
            {agentError}
          </p>
        )}

        {agentReport && (
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <div className="space-y-3 rounded-2xl bg-white p-5 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Overview & Best Time</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{agentReport.overview}</p>
              <p className="text-xs text-slate-700 dark:text-slate-300"><strong>Best Time:</strong> {agentReport.bestTimeToVisit}</p>
              <p className="text-xs text-slate-700 dark:text-slate-300"><strong>Culture & Festivals:</strong> {agentReport.localCultureAndFestivals}</p>
              <p className="text-xs text-slate-700 dark:text-slate-300"><strong>Transport:</strong> {agentReport.transportSummary}</p>
              <p className="text-xs text-slate-700 dark:text-slate-300"><strong>Est. Daily Budget:</strong> {agentReport.estimatedDailyBudgetLocal} ({agentReport.budgetNote})</p>
            </div>
            <div className="space-y-3 rounded-2xl bg-white p-5 text-xs dark:bg-slate-900">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Famous Local Food</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                  {agentReport.famousLocalFood.map((f, i) => <li key={i}>{f}</li>)}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Shopping Places</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                  {agentReport.shoppingHighlights.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Travel Safety Tips</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                  {agentReport.safetyTips.map((tip, i) => <li key={i}>{tip}</li>)}
                </ul>
              </div>
              {agentReport.unavailableNotes.length > 0 && (
                <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500 dark:bg-slate-800">
                  Unavailable live fields: {agentReport.unavailableNotes.join(' ')}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
