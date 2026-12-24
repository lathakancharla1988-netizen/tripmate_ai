import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Compass, MapPin, Utensils } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { VisualCardMedia } from '../components/VisualCardMedia';
import type { Destination, FoodItem } from '../types';

const HERO_IMG = '/src/assets/images/hero_travel_panorama_1798087250549.jpg';

const AGENT_OVERVIEW = [
  { num: '01', name: 'Travel Coordinator', role: 'Extracts structured trip details from natural language and validates constraints.' },
  { num: '02', name: 'Flight Research Agent', role: 'Queries configured AviationStack feeds and flags unavailable live fares transparently.' },
  { num: '03', name: 'Hotel Recommendation Agent', role: 'Matches budget, standard, and premium stays with clear estimate labeling.' },
  { num: '04', name: 'Weather Agent', role: 'Retrieves real destination temperatures, rain forecasts, and packing guidance.' },
  { num: '05', name: 'Destination Agent', role: 'Surfaces iconic attractions, cultural venues, and quieter hidden spots.' },
  { num: '06', name: 'Food & Restaurant Agent', role: 'Pairs famous regional dishes with established neighborhood kitchens.' },
  { num: '07', name: 'Location Research Agent', role: 'Geocodes points via OpenStreetMap and computes driving routes with OSRM.' },
  { num: '08', name: 'Itinerary Planning Agent', role: 'Groups nearby sights into realistic morning, afternoon, and evening schedules.' },
  { num: '09', name: 'Budget Estimation Agent', role: 'Breaks down transport, lodging, dining, sightseeing, shopping, and buffer costs.' },
  { num: '10', name: 'Final Recommendation Agent', role: 'Synthesizes results, removes duplicates, and writes in English, Telugu, or Hindi.' },
];

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setActiveDestination } = useApp();
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [quickQuery, setQuickQuery] = useState('');

  useEffect(() => {
    api.get<Destination[]>('/destinations').then((r) => setDestinations(r.data)).catch(() => {});
    api.get<FoodItem[]>('/food').then((r) => setFoods(r.data)).catch(() => {});
  }, []);

  const featuredDests = destinations.filter((d) => ['kerala', 'tirupati', 'hyderabad', 'goa', 'jaipur'].includes(d.slug)).slice(0, 5);
  const spotlightFoods = foods.filter((f) => f.imageUrl).concat(foods.filter((f) => !f.imageUrl)).slice(0, 4);

  return (
    <div className="bg-white dark:bg-slate-950">
      {/* Full-viewport Hero */}
      <section className="relative flex min-h-[78vh] items-center overflow-hidden bg-slate-950">
        <img
          src={HERO_IMG}
          alt="Emerald mountain valleys meeting a serene turquoise coastline at golden hour"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-900/55 to-slate-950/30" />
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h1 className="font-display text-balance text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              {t('hero.title')}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-100 sm:text-lg">
              {t('hero.subtitle')}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/planner"
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-sky-500"
              >
                <span>{t('hero.ctaPrimary')}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                <span>{t('hero.ctaSecondary')}</span>
              </Link>
            </div>
          </div>

          {/* Quick natural-language launcher */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (quickQuery.trim()) {
                navigate(`/planner?prompt=${encodeURIComponent(quickQuery.trim())}`);
              } else {
                navigate('/planner');
              }
            }}
            className="mt-12 flex max-w-2xl flex-col gap-2 rounded-xl border border-white/20 bg-white/10 p-2 backdrop-blur-md sm:flex-row"
          >
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Try: 5-day trip from Tirupati to Kerala for 2 within ₹25,000"
              className="min-w-0 flex-1 rounded-lg bg-white/95 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none dark:bg-slate-900/95 dark:text-white"
            />
            <button
              type="submit"
              className="shrink-0 whitespace-nowrap rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-500"
            >
              {t('hero.ctaPrimary')}
            </button>
          </form>
        </div>
      </section>

      {/* Featured Destinations Asymmetric Grid */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {t('sections.featuredDestinations')}
            </h2>
            <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
              {t('sections.featuredDestinationsSub')}
            </p>
          </div>
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:underline dark:text-sky-400"
          >
            <span>{t('sections.viewAll')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {featuredDests.map((dest, idx) => (
            <Link
              key={dest.id}
              to={`/destinations/${dest.slug}`}
              onClick={() => setActiveDestination(dest.slug)}
              className={`group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-lg dark:border-slate-800 dark:bg-slate-900 ${
                idx === 0 ? 'md:col-span-2' : ''
              }`}
            >
              <VisualCardMedia
                imageUrl={dest.imageUrl}
                title={dest.name}
                subtitle={`${dest.state}, ${dest.country}`}
                palette={dest.themePalette}
                variant="destination"
                className={idx === 0 ? 'aspect-[16/9] md:aspect-[2/1]' : 'aspect-[4/3]'}
              />
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dest.category} · {dest.state}, {dest.country}
                </p>
                <h3 className="font-display mt-1.5 text-xl font-bold text-slate-900 dark:text-white">
                  {dest.name}
                </h3>
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {dest.description}
                </p>
                <div className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-mono-num">
                    Est. from ₹{dest.estimatedBudgetInr.toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400">
                    {t('sections.exploreMore')} <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Culinary Spotlight */}
      <section className="border-y border-slate-200 bg-slate-50 py-20 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                {t('sections.culinarySpotlight')}
              </h2>
              <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
                {t('sections.culinarySpotlightSub')}
              </p>
            </div>
            <Link
              to="/food"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:underline dark:text-sky-400"
            >
              <span>{t('nav.food')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {spotlightFoods.map((food) => (
              <Link
                key={food.id}
                to={`/food?destination=${food.destinationSlug}`}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <VisualCardMedia
                  imageUrl={food.imageUrl}
                  title={food.name}
                  subtitle={food.destinationSlug.charAt(0).toUpperCase() + food.destinationSlug.slice(1)}
                  palette={food.themePalette}
                  variant="food"
                  className="aspect-[4/3]"
                />
                <div className="p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {food.category} · {food.dietary}
                  </p>
                  <h3 className="font-display mt-1 text-base font-bold text-slate-900 dark:text-white">
                    {food.name}
                  </h3>
                  {food.approxPriceInr != null && (
                    <p className="font-mono-num mt-2 text-xs text-slate-600 dark:text-slate-400">
                      Approx. ₹{food.approxPriceInr}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Ten-Agent Architecture Section */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="font-display text-balance text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {t('sections.howItWorks')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t('sections.howItWorksSub')}
            </p>
            <div className="mt-8 space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-start gap-3">
                <Compass className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
                <span>Real-time SSE progress stream as agents finish each stage.</span>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                <span>OpenStreetMap pins, OSRM distances, and keyless live weather.</span>
              </div>
              <div className="flex items-start gap-3">
                <Utensils className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
                <span>Downloadable PDF itineraries saved to your SQLite trip vault.</span>
              </div>
            </div>
            <Link
              to="/planner"
              className="mt-8 inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <span>{t('hero.ctaPrimary')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:col-span-8">
            {AGENT_OVERVIEW.map((agent) => (
              <div
                key={agent.num}
                className="border-t border-slate-200 pt-4 dark:border-slate-800"
              >
                <p className="font-mono-num text-xs font-medium text-sky-700 dark:text-sky-400">
                  {agent.num}.
                </p>
                <h3 className="font-display mt-1 text-base font-semibold text-slate-900 dark:text-white">
                  {agent.name}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {agent.role}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
