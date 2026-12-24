import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Copy, Download, Heart, Plus, Square, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { SavedTrip } from '../types';

export function MyTripsPage() {
  const { user, trips, refreshTrips, favourites, refreshFavourites, setActivePlan, toast } = useApp();
  const [selectedTrip, setSelectedTrip] = useState<SavedTrip | null>(null);
  const [newReminder, setNewReminder] = useState('');

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">My Trips Dashboard</h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
          Sign in to view your saved trips, packing checklists, trip reminders, favourites, and downloadable PDFs.
        </p>
        <Link
          to="/auth"
          className="mt-6 inline-flex rounded-lg bg-sky-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
        >
          Sign In / Create Account
        </Link>
      </div>
    );
  }

  const active = selectedTrip ? trips.find((t) => t.id === selectedTrip.id) || trips[0] || null : trips[0] || null;

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/trips/${id}`);
      await refreshTrips();
      toast('Trip deleted.', 'info');
    } catch (err) {
      toast(getErrorMessage(err), 'error');
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await api.post(`/trips/${id}/duplicate`);
      await refreshTrips();
      toast('Trip duplicated.', 'success');
    } catch (err) {
      toast(getErrorMessage(err), 'error');
    }
  };

  const handleToggleChecklist = async (trip: SavedTrip, index: number) => {
    const next = trip.packingChecklist.map((item, idx) =>
      idx === index ? { ...item, checked: !item.checked } : item
    );
    await api.put(`/trips/${trip.id}`, { packingChecklist: next });
    await refreshTrips();
  };

  const handleAddReminder = async (trip: SavedTrip) => {
    if (!newReminder.trim()) return;
    const next = [
      ...trip.reminders,
      { id: `${Date.now()}`, text: newReminder.trim(), date: trip.departureDate, done: false },
    ];
    await api.put(`/trips/${trip.id}`, { reminders: next });
    setNewReminder('');
    await refreshTrips();
  };

  const handlePdf = async (trip: SavedTrip, kind: 'pdf' | 'budget-pdf') => {
    try {
      const res = await api.get(`/trips/${trip.id}/${kind}`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `TripMate_${trip.destination}_${kind}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(getErrorMessage(err), 'error');
    }
  };

  const removeFav = async (id: string) => {
    await api.delete(`/favourites/${id}`);
    await refreshFavourites();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Trips
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Signed in as {user.name} ({user.email}) · All trips persist in your database.
          </p>
        </div>
        <Link
          to="/planner"
          className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
        >
          Plan New Trip
        </Link>
      </div>

      {trips.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-400">No saved trips yet. Generate your first itinerary with TripMate AI.</p>
          <Link to="/planner" className="mt-4 inline-flex rounded-lg bg-sky-700 px-5 py-2 text-xs font-semibold text-white">
            Open AI Planner
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            {trips.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedTrip(t);
                  setActivePlan(t.plan);
                }}
                className={`w-full rounded-xl border p-4 text-left transition-colors ${
                  active?.id === t.id
                    ? 'border-sky-600 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                }`}
              >
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.origin} → {t.destination} · {t.days} days
                </p>
                <p className="font-display mt-1 font-bold text-slate-900 dark:text-white">{t.title}</p>
                <p className="font-mono-num mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {t.departureDate} · {t.currency} {Number(t.budgetTotal).toLocaleString()}
                </p>
              </button>
            ))}
          </div>

          {active && (
            <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{active.title}</h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {active.departureDate} to {active.returnDate} · {active.adults} adults, {active.children} children
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePdf(active, 'pdf')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePdf(active, 'budget-pdf')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" /> Budget PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(active.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(active.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {active.plan.summary}
              </p>

              {/* Packing Checklist */}
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">Packing Checklist</h3>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {active.packingChecklist.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void handleToggleChecklist(active, idx)}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {item.checked ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span className={item.checked ? 'line-through opacity-60' : ''}>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Reminders */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">Trip Reminders</h3>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={newReminder}
                    onChange={(e) => setNewReminder(e.target.value)}
                    placeholder="Add reminder (e.g., Book train tickets)"
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddReminder(active)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-sky-700"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {active.reminders.map((r) => (
                    <li key={r.id}>• {r.text}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Saved Favourites */}
      <section className="mt-14">
        <h2 className="font-display flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white">
          <Heart className="h-4 w-4 text-rose-600" />
          Saved Favourites & Food Wishlist
        </h2>
        {favourites.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Save destinations, places, dishes, or restaurants while browsing.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {favourites.map((f) => (
              <div key={f.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="min-w-0">
                  <p className="text-[11px] capitalize text-slate-500">{f.itemType}</p>
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{f.title}</p>
                  {f.subtitle && <p className="truncate text-xs text-slate-500">{f.subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void removeFav(f.id)}
                  aria-label="Remove favourite"
                  className="shrink-0 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
