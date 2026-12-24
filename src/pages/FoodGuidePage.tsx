import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Heart, Search } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { VisualCardMedia } from '../components/VisualCardMedia';
import type { FoodItem } from '../types';

const CATEGORIES = ['All', 'Traditional Food', 'Street Food', 'Breakfast', 'Lunch', 'Desserts', 'Regional Specialities'];
const DESTS = ['all', 'tirupati', 'hyderabad', 'kerala', 'chennai', 'bengaluru'];

export function FoodGuidePage() {
  const [searchParams] = useSearchParams();
  const initialDest = searchParams.get('destination') || 'all';
  const { isFavourited, toggleFavourite, setActiveDestination } = useApp();
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [destination, setDestination] = useState(initialDest);
  const [category, setCategory] = useState('All');
  const [dietary, setDietary] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    setLoading(true);
    if (destination !== 'all') setActiveDestination(destination);
    const endpoint = query.trim() ? '/food/search' : '/food';
    const params = query.trim() ? { q: query.trim() } : { destination, category, dietary };
    api
      .get<FoodItem[]>(endpoint, { params })
      .then((r) => setFoods(r.data))
      .catch(() => setFoods([]))
      .finally(() => setLoading(false));
  }, [destination, category, dietary, query, setActiveDestination]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Food Guide
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
            Authentic local dishes from Tirupati, Hyderabad, Kerala, Chennai, Bengaluru, and beyond.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search biryani, dosa, sadya..."
              className="w-56 rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <select
            value={destination}
            onChange={(e) => {
              setQuery('');
              setDestination(e.target.value);
            }}
            aria-label="Filter food by destination"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm capitalize text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {DESTS.map((d) => <option key={d} value={d}>{d === 'all' ? 'All Cities' : d}</option>)}
          </select>
          <select
            value={dietary}
            onChange={(e) => {
              setQuery('');
              setDietary(e.target.value);
            }}
            aria-label="Filter by dietary type"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">All Dietary</option>
            <option value="Vegetarian">Vegetarian</option>
            <option value="Non-Vegetarian">Non-Vegetarian</option>
          </select>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setQuery('');
              setCategory(cat);
            }}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              category === cat && !query
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />)}
        </div>
      ) : foods.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          No dishes match your search.
        </div>
      ) : (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {foods.map((f) => {
            const fav = isFavourited('food', f.id);
            return (
              <article key={f.id} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <VisualCardMedia
                  imageUrl={f.imageUrl}
                  title={f.name}
                  subtitle={f.destinationSlug.charAt(0).toUpperCase() + f.destinationSlug.slice(1)}
                  palette={f.themePalette}
                  variant="food"
                />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {f.category} · {f.dietary}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void toggleFavourite({
                          itemType: 'food',
                          itemId: f.id,
                          title: f.name,
                          subtitle: f.famousLocation,
                          destinationSlug: f.destinationSlug,
                        })
                      }
                      aria-label={fav ? 'Remove from food wishlist' : 'Add to food wishlist'}
                      className={`shrink-0 p-1 ${fav ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'}`}
                    >
                      <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <h2 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-white">{f.name}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{f.description}</p>
                  <div className="mt-3 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                    <p><strong className="text-slate-800 dark:text-slate-200">Ingredients:</strong> {f.ingredients.join(', ')}</p>
                    <p><strong className="text-slate-800 dark:text-slate-200">Famous In:</strong> {f.famousLocation}</p>
                    <p><strong className="text-slate-800 dark:text-slate-200">Where to Try:</strong> {f.restaurants.join(', ')}</p>
                  </div>
                  {f.approxPriceInr != null && (
                    <p className="font-mono-num mt-auto border-t border-slate-100 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">
                      Approx. ₹{f.approxPriceInr} (estimate)
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
