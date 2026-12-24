import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Globe, Heart, Scale, Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { VisualCardMedia } from '../components/VisualCardMedia';
import type { Destination } from '../types';

const CATEGORIES = ['All', 'Backwaters & Hills', 'Temple & Heritage', 'Historical', 'Beaches', 'Hill Station', 'International'];

export function ExplorePage() {
  const { t } = useTranslation();
  const { isFavourited, toggleFavourite, setActiveDestination } = useApp();
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('popular');
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);

  useEffect(() => {
    setLoading(true);
    const endpoint = query.trim() ? '/destinations/search' : '/destinations';
    const params = query.trim() ? { q: query.trim() } : { category, sort };
    api
      .get<Destination[]>(endpoint, { params })
      .then((r) => setDestinations(r.data))
      .catch(() => setDestinations([]))
      .finally(() => setLoading(false));
  }, [query, category, sort]);

  const compareList = useMemo(
    () => destinations.filter((d) => compareSlugs.includes(d.slug)),
    [destinations, compareSlugs]
  );

  const toggleCompare = (slug: string) => {
    setCompareSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev.slice(-1), slug]
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Explore Locations
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
            Search cities, states, hill stations, beaches, heritage sites, and international escapes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/explore-world"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-800"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Explore the World Map</span>
          </Link>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Kerala, Tirupati, Kyoto..."
              className="w-60 rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort destinations"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="popular">Sort: Popular</option>
            <option value="budget_asc">Budget: Low to High</option>
            <option value="budget_desc">Budget: High to Low</option>
            <option value="name">Name: A to Z</option>
          </select>
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setQuery('');
              setCategory(cat);
            }}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              category === cat && !query
                ? 'bg-sky-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Comparison Panel */}
      {compareList.length === 2 && (
        <div className="mt-8 rounded-2xl border border-sky-200 bg-sky-50/60 p-5 dark:border-sky-900 dark:bg-sky-950/30">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Scale className="h-4 w-4 text-sky-700 dark:text-sky-400" />
              Destination Comparison
            </h2>
            <button
              type="button"
              onClick={() => setCompareSlugs([])}
              className="rounded-md p-1 text-slate-500 hover:bg-white/60 dark:hover:bg-slate-800"
              aria-label="Close comparison"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sky-200 dark:border-sky-800">
                  <th className="py-2 pr-4 font-semibold text-slate-600 dark:text-slate-300">Metric</th>
                  {compareList.map((d) => (
                    <th key={d.slug} className="py-2 pr-4 font-bold text-slate-900 dark:text-white">{d.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100 text-slate-700 dark:divide-sky-900/60 dark:text-slate-300">
                <tr>
                  <td className="py-2 pr-4 font-medium">Region</td>
                  {compareList.map((d) => <td key={d.slug} className="py-2 pr-4">{d.state}, {d.country}</td>)}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Best Time</td>
                  {compareList.map((d) => <td key={d.slug} className="py-2 pr-4">{d.bestTime}</td>)}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Est. Budget</td>
                  {compareList.map((d) => <td key={d.slug} className="font-mono-num py-2 pr-4">₹{d.estimatedBudgetInr.toLocaleString()}</td>)}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Highlights</td>
                  {compareList.map((d) => <td key={d.slug} className="py-2 pr-4">{d.popularAttractions.slice(0, 3).join(', ')}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : destinations.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {t('common.noResults')}
        </div>
      ) : (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {destinations.map((dest) => {
            const fav = isFavourited('destination', dest.id);
            const comparing = compareSlugs.includes(dest.slug);
            return (
              <article
                key={dest.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <VisualCardMedia
                  imageUrl={dest.imageUrl}
                  title={dest.name}
                  subtitle={`${dest.state}, ${dest.country}`}
                  palette={dest.themePalette}
                  variant="destination"
                />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {dest.category} · {dest.bestTime}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void toggleFavourite({
                          itemType: 'destination',
                          itemId: dest.id,
                          title: dest.name,
                          subtitle: `${dest.state}, ${dest.country}`,
                          destinationSlug: dest.slug,
                        })
                      }
                      aria-label={fav ? 'Remove from favourites' : 'Save to favourites'}
                      className={`shrink-0 rounded-md p-1 transition-colors ${
                        fav ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <h2 className="font-display mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {dest.name}
                  </h2>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {dest.description}
                  </p>
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    Top: {dest.popularAttractions.slice(0, 3).join(' · ')}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <span className="font-mono-num text-xs font-medium text-slate-700 dark:text-slate-300">
                      Est. ₹{dest.estimatedBudgetInr.toLocaleString()}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleCompare(dest.slug)}
                        className={`text-xs font-medium transition-colors ${
                          comparing ? 'text-sky-700 underline dark:text-sky-400' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {comparing ? 'Comparing' : 'Compare'}
                      </button>
                      <Link
                        to={`/destinations/${dest.slug}`}
                        onClick={() => setActiveDestination(dest.slug)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        <span>{t('sections.exploreMore')}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
