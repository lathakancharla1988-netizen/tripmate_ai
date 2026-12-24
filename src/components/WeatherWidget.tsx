import { useEffect, useState } from 'react';
import { Cloud, Droplets, Sun, Wind } from 'lucide-react';
import { api } from '../lib/api';
import type { WeatherData } from '../types';

export function WeatherWidget({ location }: { location: string }) {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get<WeatherData>('/weather/current', { params: { location } })
      .then((res) => {
        if (active) setWeather(res.data);
      })
      .catch(() => {
        if (active) setWeather(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [location]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        Loading live weather for {location}...
      </div>
    );
  }

  if (!weather || !weather.available) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <p className="font-semibold text-slate-900 dark:text-white">Weather for {location}</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {weather?.condition || 'Live weather feed is temporarily unavailable.'}
        </p>
      </div>
    );
  }

  const isWarm = weather.temperatureC >= 24;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {weather.location} · {weather.source}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-semibold text-slate-900 dark:text-white">
              {weather.temperatureC}°C
            </span>
            <span className="text-sm text-slate-600 dark:text-slate-300">{weather.condition}</span>
          </div>
        </div>
        {isWarm ? (
          <Sun className="h-7 w-7 text-amber-500" aria-hidden="true" />
        ) : (
          <Cloud className="h-7 w-7 text-sky-500" aria-hidden="true" />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
        {weather.humidity != null && (
          <span className="flex items-center gap-1 tabular-nums">
            <Droplets className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
            Humidity {weather.humidity}%
          </span>
        )}
        {weather.windKmh != null && (
          <span className="flex items-center gap-1 tabular-nums">
            <Wind className="h-3.5 w-3.5 text-teal-500" aria-hidden="true" />
            Wind {weather.windKmh} km/h
          </span>
        )}
      </div>

      {weather.forecast?.length > 0 && (
        <div className="mt-4 grid grid-cols-5 gap-2 border-t border-slate-200 pt-3 text-center text-xs dark:border-slate-800">
          {weather.forecast.slice(0, 5).map((d) => (
            <div key={d.date}>
              <p className="font-medium text-slate-600 dark:text-slate-400">{d.date.slice(5)}</p>
              <p className="font-mono-num mt-0.5 font-semibold text-slate-900 dark:text-white">
                {d.maxC}°/{d.minC}°
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{d.condition}</p>
            </div>
          ))}
        </div>
      )}

      {weather.clothingTips?.length > 0 && (
        <p className="mt-3 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
          Tip: {weather.clothingTips[0]}.
        </p>
      )}
    </div>
  );
}
