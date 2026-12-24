import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Heart, MapPin, ShieldAlert, ShoppingBag, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { VisualCardMedia } from '../components/VisualCardMedia';
import { WeatherWidget } from '../components/WeatherWidget';
import { TravelMap, type MapMarkerItem } from '../components/TravelMap';
import type { Destination, FoodItem, Restaurant, TouristPlace } from '../types';

export function DestinationDetailPage() {
  const { slug } = useParams();
  const { setActiveDestination, isFavourited, toggleFavourite } = useApp();
  const [data, setData] = useState<{
    destination: Destination;
    places: TouristPlace[];
    foods: FoodItem[];
    restaurants: Restaurant[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setActiveDestination(slug);
    setLoading(true);
    api
      .get(`/destinations/${slug}`)
      .then((res) => setData(res.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [slug, setActiveDestination]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-sm text-slate-500">
        Loading destination guide...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16">
        <p className="text-slate-700 dark:text-slate-300">Destination not found.</p>
        <Link to="/explore" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-sky-700">
          <ArrowLeft className="h-4 w-4" /> Back to Explore Locations
        </Link>
      </div>
    );
  }

  const { destination, places, foods, restaurants } = data;
  const markers: MapMarkerItem[] = [
    { id: destination.id, label: destination.name, subtitle: destination.category, lat: destination.lat, lng: destination.lng, kind: 'destination' },
    ...places.map((p) => ({ id: p.id, label: p.name, subtitle: p.category, lat: p.lat, lng: p.lng, kind: 'place' as const })),
    ...restaurants.map((r) => ({ id: r.id, label: r.name, subtitle: r.cuisine, lat: r.lat, lng: r.lng, kind: 'restaurant' as const })),
  ];

  const fav = isFavourited('destination', destination.id);

  return (
    <div className="bg-white dark:bg-slate-950">
      {/* Banner */}
      <div className="relative overflow-hidden bg-slate-900">
        <VisualCardMedia
          imageUrl={destination.imageUrl}
          title={destination.name}
          subtitle={`${destination.state}, ${destination.country}`}
          palette={destination.themePalette}
          variant="destination"
          className="h-72 w-full sm:h-96"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
        <div className="absolute right-0 bottom-0 left-0 mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
          <Link to="/explore" className="inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Explore Locations
          </Link>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-white/80">
                {destination.category} · {destination.state}, {destination.country} · Best: {destination.bestTime}
              </p>
              <h1 className="font-display mt-1 text-3xl font-bold text-white sm:text-4xl">
                {destination.name}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void toggleFavourite({
                    itemType: 'destination',
                    itemId: destination.id,
                    title: destination.name,
                    subtitle: `${destination.state}, ${destination.country}`,
                    destinationSlug: destination.slug,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-sm hover:bg-white/20"
              >
                <Heart className={`h-3.5 w-3.5 ${fav ? 'fill-rose-400 text-rose-400' : ''}`} />
                {fav ? 'Saved' : 'Save'}
              </button>
              <Link
                to={`/planner?destination=${encodeURIComponent(destination.name)}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <span>Plan This Trip</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6 lg:px-8">
        {/* Overview + Live Weather */}
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <p className="text-base leading-relaxed text-slate-700 dark:text-slate-300">
              {destination.description}
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <Sparkles className="h-3.5 w-3.5 text-sky-600" /> Culture & Festivals
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{destination.cultureNote}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <ShoppingBag className="h-3.5 w-3.5 text-teal-600" /> Local Shopping
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{destination.shoppingNote}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" /> Emergency Info
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{destination.emergencyNote}</p>
              </div>
            </div>
          </div>
          <WeatherWidget location={destination.name} />
        </div>

        {/* Tourist Places */}
        <section>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Tourist Places in {destination.name}
            </h2>
            <Link to={`/places?destination=${destination.slug}`} className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400">
              All Places
            </Link>
          </div>
          {places.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Top highlights: {destination.popularAttractions.join(', ')}</p>
          ) : (
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {places.map((p) => (
                <article key={p.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <VisualCardMedia imageUrl={p.imageUrl} title={p.name} subtitle={p.category} palette={p.themePalette} variant="place" />
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{p.category} · {p.duration}</p>
                    <h3 className="font-display mt-1 text-base font-bold text-slate-900 dark:text-white">{p.name}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>
                    <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Entry: {p.entryFee}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Famous Food */}
        {foods.length > 0 && (
          <section>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Famous Local Food
              </h2>
              <Link to={`/food?destination=${destination.slug}`} className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400">
                Full Food Guide
              </Link>
            </div>
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {foods.map((f) => (
                <article key={f.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <VisualCardMedia imageUrl={f.imageUrl} title={f.name} subtitle={f.category} palette={f.themePalette} variant="food" />
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{f.category} · {f.dietary}</p>
                    <h3 className="font-display mt-1 text-base font-bold text-slate-900 dark:text-white">{f.name}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{f.description}</p>
                    {f.approxPriceInr != null && (
                      <p className="font-mono-num mt-2 text-xs text-slate-700 dark:text-slate-300">Approx. ₹{f.approxPriceInr}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Restaurants */}
        {restaurants.length > 0 && (
          <section>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Notable Restaurants
              </h2>
              <Link to={`/restaurants?destination=${destination.slug}`} className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400">
                All Restaurants
              </Link>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {restaurants.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{r.cuisine} · {r.foodType} · {r.priceRange}</p>
                  <h3 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-white">{r.name}</h3>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> {r.address}
                  </p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">Popular: {r.popularDishes.join(', ')}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-500">{r.sourceNote}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interactive OpenStreetMap */}
        <section>
          <h2 className="font-display mb-4 text-2xl font-bold text-slate-900 dark:text-white">
            Interactive Map
          </h2>
          <TravelMap markers={markers} heightClass="h-96" />
        </section>
      </div>
    </div>
  );
}
