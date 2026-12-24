import { useState } from 'react';
import { Compass, Landmark, Mountain, Utensils, Waves } from 'lucide-react';

const PALETTE_CLASSES: Record<string, string> = {
  'emerald-teal': 'from-emerald-800 via-teal-700 to-cyan-900',
  'emerald-sky': 'from-emerald-800 via-teal-700 to-sky-800',
  'emerald-amber': 'from-emerald-900 via-teal-800 to-amber-800',
  'emerald-rose': 'from-emerald-900 via-slate-800 to-rose-900',
  'amber-forest': 'from-amber-800 via-stone-800 to-emerald-900',
  'amber-indigo': 'from-amber-800 via-stone-800 to-indigo-900',
  'amber-slate': 'from-amber-800 via-neutral-800 to-slate-900',
  'amber-rose': 'from-amber-700 via-rose-800 to-stone-900',
  'amber-emerald': 'from-amber-800 via-emerald-800 to-teal-900',
  'amber-teal': 'from-amber-700 via-teal-800 to-slate-900',
  'indigo-amber': 'from-indigo-950 via-slate-900 to-amber-800',
  'indigo-slate': 'from-indigo-950 via-slate-900 to-sky-900',
  'indigo-sky': 'from-indigo-900 via-blue-900 to-sky-800',
  'cyan-slate': 'from-cyan-800 via-sky-900 to-slate-900',
  'cyan-forest': 'from-cyan-800 via-teal-800 to-emerald-900',
  'cyan-amber': 'from-cyan-900 via-slate-800 to-amber-800',
  'teal-indigo': 'from-teal-800 via-cyan-900 to-indigo-950',
  'teal-emerald': 'from-teal-800 via-emerald-800 to-slate-900',
  'teal-sky': 'from-teal-800 via-sky-800 to-indigo-900',
  'teal-slate': 'from-teal-900 via-slate-800 to-cyan-900',
  'teal-amber': 'from-teal-800 via-cyan-800 to-amber-700',
  'sky-amber': 'from-sky-800 via-cyan-800 to-amber-700',
  'sky-teal': 'from-sky-700 via-cyan-700 to-teal-800',
  'rose-amber': 'from-rose-900 via-amber-800 to-stone-900',
  'rose-slate': 'from-rose-900 via-slate-800 to-indigo-950',
  'slate-sky': 'from-slate-800 via-sky-900 to-indigo-950',
};

interface VisualCardMediaProps {
  imageUrl?: string | null;
  title: string;
  subtitle?: string;
  palette?: string;
  variant?: 'destination' | 'place' | 'food' | 'restaurant';
  className?: string;
}

export function VisualCardMedia({
  imageUrl,
  title,
  subtitle,
  palette = 'cyan-slate',
  variant = 'destination',
  className = 'aspect-[4/3]',
}: VisualCardMediaProps) {
  const [failed, setFailed] = useState(false);
  const grad = PALETTE_CLASSES[palette] || 'from-sky-900 via-slate-900 to-teal-900';

  if (imageUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-slate-200 dark:bg-slate-800 ${className}`}>
        <img
          src={imageUrl}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent" />
      </div>
    );
  }

  const Icon =
    variant === 'food' || variant === 'restaurant'
      ? Utensils
      : variant === 'place'
      ? Mountain
      : palette.includes('sky') || palette.includes('cyan')
      ? Waves
      : palette.includes('rose') || palette.includes('amber')
      ? Landmark
      : Compass;

  return (
    <div
      className={`relative flex flex-col justify-end overflow-hidden bg-gradient-to-br p-5 text-white ${grad} ${className}`}
      role="img"
      aria-label={title}
    >
      <svg
        viewBox="0 0 400 260"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <circle cx="320" cy="60" r="90" fill="none" stroke="white" strokeWidth="1.2" />
        <circle cx="320" cy="60" r="140" fill="none" stroke="white" strokeWidth="0.7" />
        <path d="M0 190 Q110 135 210 175 T400 150 L400 260 L0 260 Z" fill="white" fillOpacity="0.16" />
        <path d="M0 218 Q130 185 260 210 T400 195 L400 260 L0 260 Z" fill="white" fillOpacity="0.12" />
      </svg>
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="min-w-0">
          {subtitle && (
            <p className="truncate text-xs text-white/80">{subtitle}</p>
          )}
          <p className="font-display truncate text-lg font-semibold leading-snug tracking-tight text-white">
            {title}
          </p>
        </div>
        <Icon className="h-6 w-6 shrink-0 text-white/80" aria-hidden="true" />
      </div>
    </div>
  );
}
