import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link to="/" className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              TripMate AI
            </Link>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t('tagline')}
            </p>
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-500">
              Maps © OpenStreetMap contributors · Routing via OSRM · Weather via Open-Meteo / OpenWeather
            </p>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Discover</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li><Link to="/explore" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.explore')}</Link></li>
              <li><Link to="/places" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.places')}</Link></li>
              <li><Link to="/food" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.food')}</Link></li>
              <li><Link to="/restaurants" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.restaurants')}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Planning</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li><Link to="/planner" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.planner')}</Link></li>
              <li><Link to="/my-trips" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.myTrips')}</Link></li>
              <li><Link to="/budget" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.budget')}</Link></li>
              <li><Link to="/about" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.about')}</Link></li>
              <li><Link to="/contact" className="hover:text-sky-700 dark:hover:text-sky-400">{t('nav.contact')}</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-500">
          © {new Date().getFullYear()} TripMate AI. Estimates should be confirmed directly with transport and accommodation providers prior to booking.
        </div>
      </div>
    </footer>
  );
}
