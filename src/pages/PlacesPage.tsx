import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, Heart, MapPin, Search } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { VisualCardMedia } from '../components/VisualCardMedia';
import { TravelMap } from '../components/TravelMap';
import type { TouristPlace } from '../types';

const CATEGORIES = ['All', 'Beaches', 'Hill Stations', 'Waterfalls', 'Temples', 'Historical monuments', 'Nature and Wildlife', 'Adventure destinations', 'International attractions'];
const DESTS = ['all', 'kerala', 'tirupati', 'hyderabad', 'chennai', 'bengaluru', 'goa', 'jaipur', 'manali', 'kyoto', 'paris'];

export function PlacesPage() {
  const [searchParams] = useSearchParams();
  const initialDest = searchParams.get('destination') || 'all';
  const { isFavourited, toggleFavourite, setActiveDestination } = useApp();
  const [places, setPlaces] = useState<TouristPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [destination, setDestination] = useState(initialDest);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [showMap, setShowMap] = useState(false);

  useEffect(() => {
    setLoading(true);
    if (destination !== 'all') setActiveDestination(destination);
    api
      .get<TouristPlace[]>('/places', { params: { destination, category, q: query } })
      .then((r) => setPlaces(r.data))
      .catch(() => setPlaces([]))
      .finally(() => setLoading(false));
  }, [destination, category, query, setActiveDestination]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tourist Places
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
            Beaches, hill stations, waterfalls, temples, monuments, and global icons with visiting tips and maps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search places..."
              className="w-52 rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <select
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            aria-label="Filter by destination"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm capitalize text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {DESTS.map((d) => (
              <option key={d} value={d}>{d === 'all' ? 'All Destinations' : d}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              showMap
                ? 'border-sky-700 bg-sky-700 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            {showMap ? 'Hide Map' : 'Show Map'}
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              category === cat
                ? 'bg-sky-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {showMap && places.length > 0 && (
        <div className="mt-6">
          <TravelMap
            markers={places.map((p) => ({ id: p.id, label: p.name, subtitle: p.location, lat: p.lat, lng: p.lng, kind: 'place' }))}
            heightClass="h-96"
          />
        </div>
      )}

      {loading ? (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />)}
        </div>
      ) : places.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          No tourist places match these filters.
        </div>
      ) : (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {places.map((p) => {
            const fav = isFavourited('place', p.id);
            const flags = [
              p.familyFriendly ? 'Family-friendly' : null,
              p.coupleFriendly ? 'Couple-friendly' : null,
              p.photographySpot ? 'Photo spot' : null,
            ].filter(Boolean).join(' · ');
            return (
              <article key={p.id} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <VisualCardMedia imageUrl={p.imageUrl} title={p.name} subtitle={p.location} palette={p.themePalette} variant="place" />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {p.category} · {p.duration}
                    </p>
                    <button
                      type="button"
                      onClick={() => void toggleFavourite({ itemType: 'place', itemId: p.id, title: p.name, subtitle: p.location, destinationSlug: p.destinationSlug })}
                      aria-label={fav ? 'Remove favourite' : 'Save place'}
                      className={`shrink-0 p-1 ${fav ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'}`}
                    >
                      <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <h2 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-white">{p.name}</h2>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> {p.location}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>
                  <div className="mt-3 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                    <p><strong className="text-slate-800 dark:text-slate-200">Entry:</strong> {p.entryFee}</p>
                    <p><strong className="text-slate-800 dark:text-slate-200">Hours:</strong> {p.openingHours}</p>
                    <p><strong className="text-slate-800 dark:text-slate-200">Best Season:</strong> {p.bestSeason}</p>
                    {flags && <p className="text-teal-700 dark:text-teal-400">{flags}</p>}
                  </div>
                  <div className="mt-auto border-t border-slate-100 pt-3.5 dark:border-slate-800">
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=14/${p.lat}/${p.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                    >
                      <span>View Directions on Map</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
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
