import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export function AboutPage() {
  const [status, setStatus] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    api.get<{ integrations: Record<string, string> }>('/system/status')
      .then((r) => setStatus(r.data.integrations))
      .catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
        About TripMate AI
      </h1>
      <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
        TripMate AI is a full-stack multi-agent travel planning platform designed to turn open-ended travel ideas into structured, realistic itineraries with live weather, OpenStreetMap routing, regional culinary guides, transparent budget breakdowns, and multilingual support in English, Telugu, and Hindi.
      </p>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Key Capabilities</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
            <li>• Natural-language trip parsing and editable requirement forms.</li>
            <li>• 10 specialized AI agents orchestrated with real SSE progress events.</li>
            <li>• Connected Explore, Tourist Places, Food Guide, and Restaurant Finder.</li>
            <li>• Real-time weather, OSRM road distances, and interactive Leaflet maps.</li>
            <li>• Recharts budget planner, live currency conversion, and downloadable PDFs.</li>
            <li>• Salted scrypt authentication, JWT sessions, and persistent SQLite database.</li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Runtime Integrations</h2>
          {status ? (
            <dl className="mt-3 space-y-2 text-xs">
              {Object.entries(status).map(([key, val]) => (
                <div key={key} className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
                  <dt className="font-medium capitalize text-slate-600 dark:text-slate-400">{key.replace(/([A-Z])/g, ' $1')}</dt>
                  <dd className="text-right font-semibold text-slate-900 dark:text-white">{val}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Checking runtime services...</p>
          )}
        </section>
      </div>
    </div>
  );
}
