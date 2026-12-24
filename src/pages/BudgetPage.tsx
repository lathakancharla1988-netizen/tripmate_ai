import { useEffect, useState } from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { api } from '../lib/api';

interface BudgetCalcResult {
  currency: string;
  totalBudget: number;
  totalEstimated: number;
  remaining: number;
  dailyAverage: number;
  perPerson: number;
  overBudget: boolean;
  warning: string | null;
  categories: Array<{ key: string; name: string; amount: number }>;
}

const CHART_COLORS = ['#0284c7', '#0d9488', '#0369a1', '#0891b2', '#64748b', '#0f766e', '#f59e0b'];

export function BudgetPage() {
  const [totalBudget, setTotalBudget] = useState(25000);
  const [days, setDays] = useState(5);
  const [travelers, setTravelers] = useState(2);
  const [currency, setCurrency] = useState('INR');
  const [style, setStyle] = useState<'Budget' | 'Standard' | 'Premium'>('Standard');
  const [items, setItems] = useState({
    transportation: 5500,
    accommodation: 7500,
    food: 4500,
    sightseeing: 2500,
    localTravel: 2000,
    shopping: 1500,
    emergency: 1500,
  });
  const [result, setResult] = useState<BudgetCalcResult | null>(null);
  const [convertTo, setConvertTo] = useState('USD');
  const [conversion, setConversion] = useState<{ converted: number; rate: number; source: string } | null>(null);

  useEffect(() => {
    api
      .post<BudgetCalcResult>('/budget/calculate', { totalBudget, days, travelers, currency, style, items })
      .then((r) => setResult(r.data))
      .catch(() => {});
  }, [totalBudget, days, travelers, currency, style, items]);

  const applyPresetSplit = (nextStyle: 'Budget' | 'Standard' | 'Premium') => {
    setStyle(nextStyle);
    const ratios = nextStyle === 'Budget'
      ? { transportation: 0.2, accommodation: 0.26, food: 0.2, sightseeing: 0.1, localTravel: 0.1, shopping: 0.06, emergency: 0.08 }
      : nextStyle === 'Premium'
      ? { transportation: 0.24, accommodation: 0.36, food: 0.16, sightseeing: 0.08, localTravel: 0.06, shopping: 0.05, emergency: 0.05 }
      : { transportation: 0.22, accommodation: 0.3, food: 0.18, sightseeing: 0.1, localTravel: 0.08, shopping: 0.06, emergency: 0.06 };
    setItems({
      transportation: Math.round(totalBudget * ratios.transportation),
      accommodation: Math.round(totalBudget * ratios.accommodation),
      food: Math.round(totalBudget * ratios.food),
      sightseeing: Math.round(totalBudget * ratios.sightseeing),
      localTravel: Math.round(totalBudget * ratios.localTravel),
      shopping: Math.round(totalBudget * ratios.shopping),
      emergency: Math.round(totalBudget * ratios.emergency),
    });
  };

  const handleConvert = async () => {
    const res = await api.get<{ converted: number; rate: number; source: string }>('/currency/convert', {
      params: { from: currency, to: convertTo, amount: result?.totalEstimated ?? totalBudget },
    });
    setConversion(res.data);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Smart Budget Planner
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          Model every travel expense category, review daily and per-person totals, check live currency conversions, and spot budget overruns early.
        </p>
      </div>

      {/* Top Summary Metrics */}
      {result && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Target Budget</p>
            <p className="font-mono-num mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {currency} {result.totalBudget.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Estimated Spend</p>
            <p className="font-mono-num mt-1 text-2xl font-bold text-sky-700 dark:text-sky-400">
              {currency} {result.totalEstimated.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Balance</p>
            <p className={`font-mono-num mt-1 text-2xl font-bold ${result.overBudget ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {currency} {result.remaining.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Daily Avg / Per Person</p>
            <p className="font-mono-num mt-1 text-xl font-bold text-slate-900 dark:text-white">
              {result.dailyAverage.toLocaleString()} / {result.perPerson.toLocaleString()}
            </p>
          </div>
        </div>
      )}

      {result?.warning && (
        <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{result.warning}</span>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Total Budget
              <input
                type="number"
                min={100}
                value={totalBudget}
                onChange={(e) => setTotalBudget(Math.max(0, Number(e.target.value)))}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="JPY">JPY (¥)</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Days
              <input
                type="number"
                min={1}
                max={30}
                value={days}
                onChange={(e) => setDays(Math.max(1, Number(e.target.value)))}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Travelers
              <input
                type="number"
                min={1}
                max={40}
                value={travelers}
                onChange={(e) => setTravelers(Math.max(1, Number(e.target.value)))}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(['Budget', 'Standard', 'Premium'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => applyPresetSplit(tier)}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  style === tier
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            {(
              [
                ['transportation', 'Transportation'],
                ['accommodation', 'Accommodation'],
                ['food', 'Food & Dining'],
                ['sightseeing', 'Sightseeing'],
                ['localTravel', 'Local Travel'],
                ['shopping', 'Shopping'],
                ['emergency', 'Emergency Buffer'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
                <span>{label}</span>
                <input
                  type="number"
                  min={0}
                  value={items[key]}
                  onChange={(e) => setItems((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value)) }))}
                  className="font-mono-num w-32 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
            ))}
          </div>

          {/* Live Currency Converter */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Live Currency Conversion</p>
            <div className="mt-2 flex items-center gap-2">
              <select
                value={convertTo}
                onChange={(e) => setConvertTo(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="INR">INR</option>
                <option value="JPY">JPY</option>
              </select>
              <button
                type="button"
                onClick={() => void handleConvert()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-800"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" /> Convert Estimate
              </button>
            </div>
            {conversion && (
              <p className="font-mono-num mt-2 text-xs text-slate-600 dark:text-slate-400">
                ≈ {convertTo} {conversion.converted.toLocaleString()} (rate {conversion.rate} · {conversion.source})
              </p>
            )}
          </div>
        </div>

        {/* Charts */}
        <div className="space-y-6 lg:col-span-7">
          {result && (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Category Spend Distribution
                </h2>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={result.categories} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-15} textAnchor="end" />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                        {result.categories.map((entry, idx) => (
                          <Cell key={entry.key} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Budget Share Breakdown
                </h2>
                <div className="mt-4 grid items-center gap-4 sm:grid-cols-2">
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={result.categories} dataKey="amount" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={80}>
                          {result.categories.map((entry, idx) => (
                            <Cell key={entry.key} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {result.categories.map((c, idx) => (
                      <li key={c.key} className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                          {c.name}
                        </span>
                        <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                          {currency} {c.amount.toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
