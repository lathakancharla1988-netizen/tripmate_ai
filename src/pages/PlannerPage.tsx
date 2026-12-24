import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Circle,
  Download,
  Loader2,
  Printer,
  Share2,
  Sparkles,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { TravelMap, type MapMarkerItem } from '../components/TravelMap';
import type { AgentProgress, LangCode, TravelPlan } from '../types';

function defaultDateOffset(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

const INTEREST_OPTIONS = ['Beaches', 'Hills & Nature', 'Temples', 'Heritage', 'Local Food', 'Photography', 'Shopping', 'Adventure'];

export function PlannerPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { language, user, activePlan, setActivePlan, setActiveDestination, refreshTrips, toast } = useApp();

  const [naturalPrompt, setNaturalPrompt] = useState(
    searchParams.get('prompt') || ''
  );
  const [parsing, setParsing] = useState(false);

  const [origin, setOrigin] = useState('Tirupati');
  const [destination, setDestination] = useState(searchParams.get('destination') || 'Kerala');
  const [departureDate, setDepartureDate] = useState(defaultDateOffset(14));
  const [returnDate, setReturnDate] = useState(defaultDateOffset(18));
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [budget, setBudget] = useState(25000);
  const [currency, setCurrency] = useState('INR');
  const [travelType, setTravelType] = useState('Leisure');
  const [transportPreference, setTransportPreference] = useState('Train / Flight');
  const [hotelPreference, setHotelPreference] = useState('Standard');
  const [foodPreference, setFoodPreference] = useState('Both');
  const [interests, setInterests] = useState<string[]>(['Beaches', 'Local Food', 'Heritage']);
  const [planLanguage, setPlanLanguage] = useState<LangCode>(language);

  const [running, setRunning] = useState(false);
  const [agents, setAgents] = useState<AgentProgress[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [plan, setPlan] = useState<TravelPlan | null>(activePlan);
  const [savedTripId, setSavedTripId] = useState<string | null>(null);
  const sseRef = useRef<EventSource | null>(null);

  useEffect(() => {
    setPlanLanguage(language);
  }, [language]);

  useEffect(() => {
    return () => {
      sseRef.current?.close();
    };
  }, []);

  const handleParsePrompt = async () => {
    if (!naturalPrompt.trim()) return;
    setParsing(true);
    setErrorMsg(null);
    try {
      const res = await api.post('/planning/parse', { prompt: naturalPrompt.trim(), language: planLanguage });
      const d = res.data;
      if (d.origin) setOrigin(d.origin);
      if (d.destination) setDestination(d.destination);
      if (d.adults) setAdults(Math.max(1, Number(d.adults)));
      if (d.children != null) setChildren(Math.max(0, Number(d.children)));
      if (d.budget) setBudget(Number(d.budget));
      if (d.currency) setCurrency(String(d.currency).toUpperCase().slice(0, 3));
      if (d.travelType) setTravelType(d.travelType);
      if (d.transportPreference) setTransportPreference(d.transportPreference);
      if (d.hotelPreference) setHotelPreference(d.hotelPreference);
      if (d.foodPreference) setFoodPreference(d.foodPreference);
      if (Array.isArray(d.interests) && d.interests.length) setInterests(d.interests);
      if (d.days && Number(d.days) >= 1) {
        const s = new Date(departureDate);
        s.setDate(s.getDate() + Math.min(14, Number(d.days)) - 1);
        setReturnDate(s.toISOString().slice(0, 10));
      }
      toast('Trip details extracted — review and edit before generating.', 'success');
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setParsing(false);
    }
  };

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    sseRef.current?.close();
    setRunning(true);
    setErrorMsg(null);
    setSavedTripId(null);
    setPlan(null);
    setAgents([]);

    try {
      const res = await api.post<{ planningId: string }>('/planning/generate', {
        origin,
        destination,
        departureDate,
        returnDate,
        adults,
        children,
        budget,
        currency,
        travelType,
        transportPreference,
        hotelPreference,
        foodPreference,
        interests,
        language: planLanguage,
        notes: naturalPrompt.trim() || undefined,
      });

      const es = new EventSource(`/api/v1/planning/${res.data.planningId}/events`);
      sseRef.current = es;

      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            status: string;
            agents: AgentProgress[];
            result?: TravelPlan | null;
            errorMessage?: string | null;
          };
          setAgents(payload.agents || []);
          if (payload.status === 'completed' && payload.result) {
            setPlan(payload.result);
            setActivePlan(payload.result);
            setActiveDestination(destination.toLowerCase());
            setRunning(false);
            es.close();
            toast('Your multi-agent travel plan is ready.', 'success');
          } else if (payload.status === 'failed') {
            setErrorMsg(payload.errorMessage || 'Multi-agent planning failed.');
            setRunning(false);
            es.close();
          }
        } catch {
          // ignore malformed chunk
        }
      };

      es.onerror = () => {
        if (running) {
          setErrorMsg('Live progress stream disconnected. Please try again.');
          setRunning(false);
        }
        es.close();
      };
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
      setRunning(false);
    }
  };

  const handleSaveTrip = async () => {
    if (!plan) return;
    if (!user) {
      toast('Sign in to save trips to your account.', 'info');
      navigate('/auth');
      return;
    }
    try {
      const res = await api.post<{ id: string }>('/trips', {
        title: plan.title,
        origin,
        destination,
        departureDate,
        returnDate,
        days: plan.days,
        adults,
        children,
        budgetTotal: budget,
        currency,
        travelType,
        transportPreference,
        hotelPreference,
        foodPreference,
        interests,
        language: planLanguage,
        plan,
      });
      setSavedTripId(res.data.id);
      await refreshTrips();
      toast(t('planner.savedSuccess'), 'success');
    } catch (err) {
      toast(getErrorMessage(err), 'error');
    }
  };

  const handleDownloadPdf = async (kind: 'pdf' | 'budget-pdf') => {
    if (!savedTripId) {
      toast('Save this trip first to generate a PDF download.', 'info');
      return;
    }
    try {
      const res = await api.get(`/trips/${savedTripId}/${kind}`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TripMate_${destination}_${kind}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(getErrorMessage(err), 'error');
    }
  };

  const handleShare = async () => {
    if (!plan) return;
    const summary = `${plan.title}\n${origin} -> ${destination} (${plan.days} days, ${plan.travelers} travelers)\nBudget: ${plan.currency} ${plan.budget.totalEstimated.toLocaleString()} est. / ${plan.budget.totalBudget.toLocaleString()} target\n${plan.summary}`;
    try {
      await navigator.clipboard.writeText(summary);
      toast('Trip summary copied to clipboard.', 'success');
    } catch {
      toast('Could not access clipboard.', 'error');
    }
  };

  const mapMarkers: MapMarkerItem[] = [];
  if (plan?.coordinates?.origin) {
    mapMarkers.push({ id: 'orig', label: `Start: ${plan.coordinates.origin.name}`, lat: plan.coordinates.origin.lat, lng: plan.coordinates.origin.lng, kind: 'origin' });
  }
  if (plan?.coordinates?.destination) {
    mapMarkers.push({ id: 'dest', label: `Destination: ${plan.coordinates.destination.name}`, lat: plan.coordinates.destination.lat, lng: plan.coordinates.destination.lng, kind: 'destination' });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('planner.title')}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          {t('planner.subtitle')}
        </p>
      </div>

      {/* Natural Language Box */}
      <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900">
        <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          {t('planner.naturalPromptLabel')}
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <textarea
            rows={2}
            value={naturalPrompt}
            onChange={(e) => setNaturalPrompt(e.target.value)}
            placeholder={t('planner.naturalPromptPlaceholder')}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="button"
            disabled={parsing || !naturalPrompt.trim()}
            onClick={() => void handleParsePrompt()}
            className="inline-flex shrink-0 items-center justify-center gap-2 self-end rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 sm:self-stretch dark:bg-sky-700 dark:hover:bg-sky-600"
          >
            {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{parsing ? t('planner.parsing') : t('planner.parseBtn')}</span>
          </button>
        </div>
      </div>

      {/* Structured Form */}
      <form onSubmit={(e) => void handleGenerate(e)} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.origin')}
            <input
              required
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.destination')}
            <input
              required
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.departureDate')}
            <input
              required
              type="date"
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.returnDate')}
            <input
              required
              type="date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.adults')}
            <input
              type="number"
              min={1}
              max={20}
              value={adults}
              onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))}
              className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.children')}
            <input
              type="number"
              min={0}
              max={20}
              value={children}
              onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
              className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.budget')}
            <input
              type="number"
              min={500}
              value={budget}
              onChange={(e) => setBudget(Math.max(500, Number(e.target.value)))}
              className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.currency')}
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
            {t('planner.travelType')}
            <select
              value={travelType}
              onChange={(e) => setTravelType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option>Leisure</option>
              <option>Family</option>
              <option>Couple</option>
              <option>Solo</option>
              <option>Pilgrimage</option>
              <option>Adventure</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.transport')}
            <select
              value={transportPreference}
              onChange={(e) => setTransportPreference(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option>Train / Flight</option>
              <option>Flight</option>
              <option>Train</option>
              <option>Bus / Road Trip</option>
              <option>Private Car</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.hotel')}
            <select
              value={hotelPreference}
              onChange={(e) => setHotelPreference(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option>Budget</option>
              <option>Standard</option>
              <option>Premium</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('planner.foodPref')}
            <select
              value={foodPreference}
              onChange={(e) => setFoodPreference(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option>Both</option>
              <option>Vegetarian</option>
              <option>Non-Vegetarian</option>
            </select>
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-slate-600 dark:text-slate-400">{t('planner.interests')}:</span>
            {INTEREST_OPTIONS.map((item) => {
              const active = interests.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleInterest(item)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <select
              value={planLanguage}
              onChange={(e) => setPlanLanguage(e.target.value as LangCode)}
              aria-label={t('planner.language')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="en">English</option>
              <option value="te">తెలుగు (Telugu)</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              {running && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{running ? t('planner.generating') : t('planner.generateBtn')}</span>
            </button>
          </div>
        </div>
      </form>

      {errorMsg && (
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live 10-Agent Progress Stream */}
      {agents.length > 0 && (
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Multi-Agent Execution Progress
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {agents.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  {a.status === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : a.status === 'running' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-600" />
                  ) : a.status === 'failed' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate">{a.name}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">{a.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Generated Travel Plan */}
      {plan && (
        <div className="mt-10 space-y-10">
          {/* Header & Actions */}
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {plan.origin} → {plan.destination} · {plan.days} days · {plan.travelers} traveler(s)
                {plan.coordinates?.route ? ` · ~${plan.coordinates.route.distanceKm} km (${plan.coordinates.route.durationHours} hrs drive)` : ''}
              </p>
              <h2 className="font-display mt-1 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                {plan.title}
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {plan.summary}
              </p>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveTrip()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
              >
                <Bookmark className="h-3.5 w-3.5" />
                {savedTripId ? 'Saved' : t('planner.saveTrip')}
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPdf('pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" /> {t('planner.downloadPdf')}
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPdf('budget-pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" /> {t('planner.downloadBudgetPdf')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" /> {t('planner.printPlan')}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Share2 className="h-3.5 w-3.5" /> {t('planner.sharePlan')}
              </button>
            </div>
          </div>

          {/* Notices */}
          {plan.unavailableNotices?.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {plan.unavailableNotices.map((n, i) => (
                <p key={i}>• {n}</p>
              ))}
            </div>
          )}

          {/* Budget Summary */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Budget Breakdown ({plan.currency})
            </h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-slate-500">Target</p>
                <p className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">{plan.budget.totalBudget.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Estimated Total</p>
                <p className="font-mono-num text-xl font-bold text-sky-700 dark:text-sky-400">{plan.budget.totalEstimated.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Daily Avg</p>
                <p className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">{plan.budget.dailyAverage.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Per Person</p>
                <p className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">{plan.budget.perPerson.toLocaleString()}</p>
              </div>
            </div>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Category</th>
                    <th className="py-2 pr-4 font-semibold">Notes</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 text-right font-semibold">Amount ({plan.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {plan.budget.categories.map((c) => (
                    <tr key={c.name}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">{c.name}</td>
                      <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-400">{c.note}</td>
                      <td className="py-2.5 pr-4 capitalize text-slate-500">{c.status}</td>
                      <td className="font-mono-num py-2.5 text-right font-semibold text-slate-900 dark:text-white">{c.amount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Route Map */}
          {mapMarkers.length > 0 && (
            <section>
              <h3 className="font-display mb-3 text-lg font-bold text-slate-900 dark:text-white">
                Route Map (OpenStreetMap + OSRM)
              </h3>
              <TravelMap markers={mapMarkers} routeCoords={plan.coordinates.route?.coordinates} heightClass="h-80" />
            </section>
          )}

          {/* Day-by-Day Itinerary */}
          <section className="space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Day-by-Day Itinerary
            </h3>
            {plan.itinerary.map((d) => (
              <article key={d.day} className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Day {d.day}: {d.theme}
                  </h4>
                  <span className="font-mono-num text-xs font-medium text-slate-600 dark:text-slate-400">
                    Est. {plan.currency} {d.estimatedDayCost.toLocaleString()}
                  </span>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-3 text-xs">
                  <div>
                    <p className="font-semibold text-sky-700 dark:text-sky-400">Morning · {d.morning.duration}</p>
                    <p className="mt-1 font-medium text-slate-900 dark:text-white">{d.morning.activity}</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{d.morning.notes}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-teal-700 dark:text-teal-400">Afternoon · {d.afternoon.duration}</p>
                    <p className="mt-1 font-medium text-slate-900 dark:text-white">{d.afternoon.activity}</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{d.afternoon.notes}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-indigo-700 dark:text-indigo-400">Evening · {d.evening.duration}</p>
                    <p className="mt-1 font-medium text-slate-900 dark:text-white">{d.evening.activity}</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{d.evening.notes}</p>
                  </div>
                </div>
                <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <strong>Food Highlight:</strong> {d.foodHighlight}
                </p>
              </article>
            ))}
          </section>

          {/* Hotels, Foods, Restaurants */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Recommended Stays (Est.)</h3>
              <ul className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {plan.hotels.map((h) => (
                  <li key={h.name} className="py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-semibold text-slate-900 dark:text-white">{h.name} · {h.tier}</p>
                      <span className="font-mono-num text-slate-700 dark:text-slate-300">~{plan.currency} {h.estimatedPerNight.toLocaleString()}/night</span>
                    </div>
                    <p className="mt-0.5 text-slate-500">{h.area}</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{h.whyRecommended}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Local Food & Restaurants</h3>
              <ul className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {plan.restaurants.map((r) => (
                  <li key={r.name} className="py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-semibold text-slate-900 dark:text-white">{r.name}</p>
                      <span className="text-slate-500">{r.priceRange}</span>
                    </div>
                    <p className="mt-0.5 text-slate-500">{r.cuisine} · {r.area} · Try: {r.signatureDish}</p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{r.note}</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
