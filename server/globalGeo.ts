import crypto from 'node:crypto';
import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import { config } from './config.ts';
import { db } from './db.ts';
import { runGeminiJson } from './gemini.ts';
import { fetchExchangeRate, fetchLiveWeather } from './integrations.ts';
import { discoverRestaurants } from './restaurantDiscovery.ts';

export type NearbyCategory =
  | 'all'
  | 'attractions'
  | 'hotels'
  | 'veg_restaurants'
  | 'non_veg_restaurants'
  | 'family_restaurants'
  | 'cafes'
  | 'shopping'
  | 'hospitals'
  | 'airports'
  | 'railway_stations'
  | 'bus_stations'
  | 'museums'
  | 'parks'
  | 'historical'
  | 'natural';

export type RouteMode = 'driving' | 'walking' | 'cycling';

export interface GlobalCountryEntry {
  code: string;
  name: string;
  continent: string;
  currencyCode: string;
  capital: string;
  lat: number;
  lng: number;
  states: string[];
  majorCities: Array<{ name: string; state: string; tags: string[] }>;
}

export interface GlobalLocation {
  id: string;
  slug: string;
  name: string;
  displayName: string;
  city: string;
  state: string;
  country: string;
  countryCode: string;
  continent: string;
  category: string;
  description: string;
  lat: number;
  lng: number;
  imageUrl: string | null;
  provider: string;
  externalId: string;
  currencyCode: string;
  wikipediaUrl?: string | null;
  tags?: string[];
  fetchedAt: string;
}

export interface NearbyPlace {
  id: string;
  name: string;
  category: NearbyCategory;
  categoryLabel: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number;
  openingHours: string | null;
  phone: string | null;
  website: string | null;
  rating: number | null;
  stars?: number | null;
  pricePerNight?: number | null;
  currencyCode?: string | null;
  amenities?: string[];
  imageUrl?: string | null;
  provider: string;
  externalId: string;
  foodType?: string;
}

export interface RouteStopInput {
  name: string;
  lat?: number;
  lng?: number;
}

export interface CalculatedRoute {
  id: string;
  origin: { name: string; lat: number; lng: number };
  destination: { name: string; lat: number; lng: number };
  waypoints: Array<{ name: string; lat: number; lng: number }>;
  mode: RouteMode;
  roadDistanceKm: number;
  straightLineKm: number;
  durationMinutes: number;
  coordinates: Array<[number, number]>;
  alternatives: Array<{
    roadDistanceKm: number;
    durationMinutes: number;
    coordinates: Array<[number, number]>;
  }>;
  source: string;
  createdAt: string;
}

export const COUNTRY_CURRENCY_MAP: Record<string, string> = {
  in: 'INR', jp: 'JPY', th: 'THB', sg: 'SGD', my: 'MYR', id: 'IDR', np: 'NPR',
  ae: 'AED', kr: 'KRW', cn: 'CNY', vn: 'VND', lk: 'LKR', mv: 'MVR', ph: 'PHP',
  fr: 'EUR', it: 'EUR', de: 'EUR', es: 'EUR', nl: 'EUR', gr: 'EUR', pt: 'EUR',
  at: 'EUR', be: 'EUR', fi: 'EUR', ie: 'EUR', ch: 'CHF', gb: 'GBP', se: 'SEK',
  no: 'NOK', dk: 'DKK', cz: 'CZK', is: 'ISK', tr: 'TRY',
  us: 'USD', ca: 'CAD', mx: 'MXN',
  br: 'BRL', ar: 'ARS', pe: 'PEN', cl: 'CLP', co: 'COP',
  za: 'ZAR', eg: 'EGP', ke: 'KES', ma: 'MAD', tz: 'TZS', mu: 'MUR',
  au: 'AUD', nz: 'NZD', fj: 'FJD',
};

const COUNTRY_CONTINENT_MAP: Record<string, string> = {
  in: 'Asia', jp: 'Asia', th: 'Asia', sg: 'Asia', my: 'Asia', id: 'Asia', np: 'Asia',
  ae: 'Asia', kr: 'Asia', cn: 'Asia', vn: 'Asia', lk: 'Asia', mv: 'Asia', ph: 'Asia',
  tr: 'Europe',
  fr: 'Europe', it: 'Europe', de: 'Europe', es: 'Europe', nl: 'Europe', gr: 'Europe',
  pt: 'Europe', at: 'Europe', be: 'Europe', fi: 'Europe', ie: 'Europe', ch: 'Europe',
  gb: 'Europe', se: 'Europe', no: 'Europe', dk: 'Europe', cz: 'Europe', is: 'Europe',
  us: 'North America', ca: 'North America', mx: 'North America',
  br: 'South America', ar: 'South America', pe: 'South America', cl: 'South America', co: 'South America',
  za: 'Africa', eg: 'Africa', ke: 'Africa', ma: 'Africa', tz: 'Africa', mu: 'Africa',
  au: 'Oceania', nz: 'Oceania', fj: 'Oceania',
};

export const WORLD_CONTINENT_CATALOG: GlobalCountryEntry[] = [
  // Asia
  {
    code: 'IN', name: 'India', continent: 'Asia', currencyCode: 'INR', capital: 'New Delhi',
    lat: 20.5937, lng: 78.9629,
    states: ['Andhra Pradesh', 'Telangana', 'Kerala', 'Goa', 'Maharashtra', 'Delhi', 'Tamil Nadu', 'Karnataka', 'Rajasthan', 'Himachal Pradesh'],
    majorCities: [
      { name: 'Tirupati', state: 'Andhra Pradesh', tags: ['religious', 'family', 'hill'] },
      { name: 'Hyderabad', state: 'Telangana', tags: ['historical', 'family', 'photography'] },
      { name: 'Kerala', state: 'Kerala', tags: ['beach', 'hill', 'family', 'photography', 'hidden-gem'] },
      { name: 'Goa', state: 'Goa', tags: ['beach', 'adventure', 'photography'] },
      { name: 'Mumbai', state: 'Maharashtra', tags: ['beach', 'historical', 'trending'] },
      { name: 'Delhi', state: 'Delhi', tags: ['historical', 'religious', 'family'] },
      { name: 'Chennai', state: 'Tamil Nadu', tags: ['beach', 'religious', 'family'] },
      { name: 'Bengaluru', state: 'Karnataka', tags: ['hill', 'family', 'trending'] },
    ],
  },
  {
    code: 'JP', name: 'Japan', continent: 'Asia', currencyCode: 'JPY', capital: 'Tokyo',
    lat: 36.2048, lng: 138.2529,
    states: ['Tokyo', 'Kyoto', 'Osaka', 'Hokkaido', 'Okinawa'],
    majorCities: [
      { name: 'Tokyo', state: 'Tokyo', tags: ['trending', 'photography', 'family'] },
      { name: 'Kyoto', state: 'Kyoto', tags: ['historical', 'religious', 'photography'] },
      { name: 'Osaka', state: 'Osaka', tags: ['family', 'trending'] },
    ],
  },
  {
    code: 'TH', name: 'Thailand', continent: 'Asia', currencyCode: 'THB', capital: 'Bangkok',
    lat: 15.87, lng: 100.9925,
    states: ['Bangkok', 'Phuket', 'Chonburi', 'Chiang Mai', 'Krabi'],
    majorCities: [
      { name: 'Bangkok', state: 'Bangkok', tags: ['religious', 'trending', 'family'] },
      { name: 'Phuket', state: 'Phuket', tags: ['beach', 'adventure', 'photography'] },
      { name: 'Pattaya', state: 'Chonburi', tags: ['beach', 'family'] },
    ],
  },
  {
    code: 'SG', name: 'Singapore', continent: 'Asia', currencyCode: 'SGD', capital: 'Singapore',
    lat: 1.3521, lng: 103.8198,
    states: ['Central Region', 'Sentosa'],
    majorCities: [{ name: 'Singapore', state: 'Central Region', tags: ['family', 'trending', 'photography'] }],
  },
  {
    code: 'MY', name: 'Malaysia', continent: 'Asia', currencyCode: 'MYR', capital: 'Kuala Lumpur',
    lat: 4.2105, lng: 101.9758,
    states: ['Federal Territory', 'Penang', 'Langkawi', 'Sabah'],
    majorCities: [{ name: 'Kuala Lumpur', state: 'Federal Territory', tags: ['family', 'trending', 'photography'] }],
  },
  {
    code: 'ID', name: 'Indonesia', continent: 'Asia', currencyCode: 'IDR', capital: 'Jakarta',
    lat: -0.7893, lng: 113.9213,
    states: ['Bali', 'Jakarta', 'Yogyakarta', 'Lombok'],
    majorCities: [{ name: 'Bali', state: 'Bali', tags: ['beach', 'religious', 'adventure', 'photography', 'trending'] }],
  },
  {
    code: 'NP', name: 'Nepal', continent: 'Asia', currencyCode: 'NPR', capital: 'Kathmandu',
    lat: 28.3949, lng: 84.124,
    states: ['Bagmati', 'Gandaki'],
    majorCities: [{ name: 'Kathmandu', state: 'Bagmati', tags: ['religious', 'hill', 'adventure', 'historical'] }],
  },
  {
    code: 'AE', name: 'United Arab Emirates', continent: 'Asia', currencyCode: 'AED', capital: 'Abu Dhabi',
    lat: 23.4241, lng: 53.8478,
    states: ['Dubai', 'Abu Dhabi', 'Sharjah'],
    majorCities: [
      { name: 'Dubai', state: 'Dubai', tags: ['trending', 'family', 'adventure', 'photography'] },
      { name: 'Abu Dhabi', state: 'Abu Dhabi', tags: ['religious', 'family', 'historical'] },
    ],
  },
  {
    code: 'KR', name: 'South Korea', continent: 'Asia', currencyCode: 'KRW', capital: 'Seoul',
    lat: 35.9078, lng: 127.7669,
    states: ['Seoul', 'Busan', 'Jeju'],
    majorCities: [{ name: 'Seoul', state: 'Seoul', tags: ['trending', 'historical', 'photography'] }],
  },
  // Europe
  {
    code: 'FR', name: 'France', continent: 'Europe', currencyCode: 'EUR', capital: 'Paris',
    lat: 46.2276, lng: 2.2137,
    states: ['Île-de-France', 'Provence-Alpes-Côte d’Azur', 'Auvergne-Rhône-Alpes'],
    majorCities: [{ name: 'Paris', state: 'Île-de-France', tags: ['historical', 'photography', 'trending', 'family'] }],
  },
  {
    code: 'IT', name: 'Italy', continent: 'Europe', currencyCode: 'EUR', capital: 'Rome',
    lat: 41.8719, lng: 12.5674,
    states: ['Lazio', 'Veneto', 'Tuscany', 'Lombardy'],
    majorCities: [
      { name: 'Rome', state: 'Lazio', tags: ['historical', 'religious', 'photography'] },
      { name: 'Venice', state: 'Veneto', tags: ['historical', 'photography', 'hidden-gem'] },
    ],
  },
  {
    code: 'CH', name: 'Switzerland', continent: 'Europe', currencyCode: 'CHF', capital: 'Bern',
    lat: 46.8182, lng: 8.2275,
    states: ['Zurich', 'Lucerne', 'Bern', 'Valais'],
    majorCities: [
      { name: 'Zurich', state: 'Zurich', tags: ['family', 'photography'] },
      { name: 'Lucerne', state: 'Lucerne', tags: ['hill', 'photography', 'hidden-gem'] },
      { name: 'Interlaken', state: 'Bern', tags: ['hill', 'adventure', 'photography', 'trending'] },
    ],
  },
  {
    code: 'GB', name: 'United Kingdom', continent: 'Europe', currencyCode: 'GBP', capital: 'London',
    lat: 55.3781, lng: -3.436,
    states: ['England', 'Scotland', 'Wales', 'Northern Ireland'],
    majorCities: [{ name: 'London', state: 'England', tags: ['historical', 'family', 'trending'] }],
  },
  {
    code: 'DE', name: 'Germany', continent: 'Europe', currencyCode: 'EUR', capital: 'Berlin',
    lat: 51.1657, lng: 10.4515,
    states: ['Berlin', 'Bavaria', 'Hamburg', 'Hesse'],
    majorCities: [{ name: 'Berlin', state: 'Berlin', tags: ['historical', 'trending'] }],
  },
  {
    code: 'ES', name: 'Spain', continent: 'Europe', currencyCode: 'EUR', capital: 'Madrid',
    lat: 40.4637, lng: -3.7492,
    states: ['Catalonia', 'Madrid', 'Andalusia', 'Balearic Islands'],
    majorCities: [{ name: 'Barcelona', state: 'Catalonia', tags: ['beach', 'historical', 'photography', 'trending'] }],
  },
  {
    code: 'NL', name: 'Netherlands', continent: 'Europe', currencyCode: 'EUR', capital: 'Amsterdam',
    lat: 52.1326, lng: 5.2913,
    states: ['North Holland', 'South Holland', 'Utrecht'],
    majorCities: [{ name: 'Amsterdam', state: 'North Holland', tags: ['historical', 'photography', 'hidden-gem'] }],
  },
  {
    code: 'GR', name: 'Greece', continent: 'Europe', currencyCode: 'EUR', capital: 'Athens',
    lat: 39.0742, lng: 21.8243,
    states: ['South Aegean', 'Attica', 'Crete'],
    majorCities: [{ name: 'Santorini', state: 'South Aegean', tags: ['beach', 'photography', 'trending'] }],
  },
  // North America
  {
    code: 'US', name: 'United States', continent: 'North America', currencyCode: 'USD', capital: 'Washington, D.C.',
    lat: 37.0902, lng: -95.7129,
    states: ['New York', 'California', 'Nevada', 'Florida', 'Hawaii'],
    majorCities: [
      { name: 'New York', state: 'New York', tags: ['trending', 'historical', 'family', 'photography'] },
      { name: 'Los Angeles', state: 'California', tags: ['beach', 'family', 'trending'] },
      { name: 'Las Vegas', state: 'Nevada', tags: ['adventure', 'trending'] },
      { name: 'San Francisco', state: 'California', tags: ['hill', 'photography', 'historical'] },
    ],
  },
  {
    code: 'CA', name: 'Canada', continent: 'North America', currencyCode: 'CAD', capital: 'Ottawa',
    lat: 56.1304, lng: -106.3468,
    states: ['Ontario', 'British Columbia', 'Alberta', 'Quebec'],
    majorCities: [
      { name: 'Toronto', state: 'Ontario', tags: ['family', 'trending'] },
      { name: 'Vancouver', state: 'British Columbia', tags: ['hill', 'beach', 'adventure', 'photography'] },
    ],
  },
  {
    code: 'MX', name: 'Mexico', continent: 'North America', currencyCode: 'MXN', capital: 'Mexico City',
    lat: 23.6345, lng: -102.5528,
    states: ['Mexico City', 'Quintana Roo', 'Yucatan'],
    majorCities: [
      { name: 'Mexico City', state: 'Mexico City', tags: ['historical', 'photography'] },
      { name: 'Cancun', state: 'Quintana Roo', tags: ['beach', 'adventure', 'family'] },
    ],
  },
  // South America
  {
    code: 'BR', name: 'Brazil', continent: 'South America', currencyCode: 'BRL', capital: 'Brasília',
    lat: -14.235, lng: -51.9253,
    states: ['Rio de Janeiro', 'São Paulo', 'Bahia'],
    majorCities: [{ name: 'Rio de Janeiro', state: 'Rio de Janeiro', tags: ['beach', 'adventure', 'photography', 'trending'] }],
  },
  {
    code: 'AR', name: 'Argentina', continent: 'South America', currencyCode: 'ARS', capital: 'Buenos Aires',
    lat: -38.4161, lng: -63.6167,
    states: ['Buenos Aires', 'Mendoza', 'Patagonia'],
    majorCities: [{ name: 'Buenos Aires', state: 'Buenos Aires', tags: ['historical', 'photography'] }],
  },
  {
    code: 'PE', name: 'Peru', continent: 'South America', currencyCode: 'PEN', capital: 'Lima',
    lat: -9.19, lng: -75.0152,
    states: ['Cusco', 'Lima', 'Arequipa'],
    majorCities: [{ name: 'Cusco', state: 'Cusco', tags: ['historical', 'hill', 'adventure', 'hidden-gem', 'photography'] }],
  },
  // Africa
  {
    code: 'ZA', name: 'South Africa', continent: 'Africa', currencyCode: 'ZAR', capital: 'Pretoria',
    lat: -30.5595, lng: 22.9375,
    states: ['Western Cape', 'Gauteng', 'KwaZulu-Natal'],
    majorCities: [{ name: 'Cape Town', state: 'Western Cape', tags: ['beach', 'hill', 'adventure', 'photography'] }],
  },
  {
    code: 'EG', name: 'Egypt', continent: 'Africa', currencyCode: 'EGP', capital: 'Cairo',
    lat: 26.8206, lng: 30.8025,
    states: ['Cairo', 'Luxor', 'Red Sea'],
    majorCities: [{ name: 'Cairo', state: 'Cairo', tags: ['historical', 'religious', 'photography'] }],
  },
  {
    code: 'KE', name: 'Kenya', continent: 'Africa', currencyCode: 'KES', capital: 'Nairobi',
    lat: -0.0236, lng: 37.9062,
    states: ['Nairobi', 'Rift Valley', 'Coast'],
    majorCities: [{ name: 'Nairobi', state: 'Nairobi', tags: ['adventure', 'hidden-gem', 'family'] }],
  },
  {
    code: 'MA', name: 'Morocco', continent: 'Africa', currencyCode: 'MAD', capital: 'Rabat',
    lat: 31.7917, lng: -7.0926,
    states: ['Marrakesh-Safi', 'Fes-Meknes', 'Casablanca-Settat'],
    majorCities: [{ name: 'Marrakech', state: 'Marrakesh-Safi', tags: ['historical', 'hidden-gem', 'photography'] }],
  },
  // Oceania
  {
    code: 'AU', name: 'Australia', continent: 'Oceania', currencyCode: 'AUD', capital: 'Canberra',
    lat: -25.2744, lng: 133.7751,
    states: ['New South Wales', 'Victoria', 'Queensland'],
    majorCities: [
      { name: 'Sydney', state: 'New South Wales', tags: ['beach', 'family', 'trending', 'photography'] },
      { name: 'Melbourne', state: 'Victoria', tags: ['family', 'photography'] },
    ],
  },
  {
    code: 'NZ', name: 'New Zealand', continent: 'Oceania', currencyCode: 'NZD', capital: 'Wellington',
    lat: -40.9006, lng: 174.886,
    states: ['Auckland', 'Otago', 'Canterbury'],
    majorCities: [
      { name: 'Auckland', state: 'Auckland', tags: ['beach', 'family'] },
      { name: 'Queenstown', state: 'Otago', tags: ['hill', 'adventure', 'photography', 'hidden-gem'] },
    ],
  },
  {
    code: 'FJ', name: 'Fiji', continent: 'Oceania', currencyCode: 'FJD', capital: 'Suva',
    lat: -17.7134, lng: 178.065,
    states: ['Viti Levu', 'Mamanuca Islands'],
    majorCities: [{ name: 'Fiji', state: 'Viti Levu', tags: ['beach', 'hidden-gem', 'family'] }],
  },
];

export function seedGeoCountries(): void {
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO geo_countries (
      code, name, continent, currency_code, capital, lat, lng, states_json, major_cities_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of WORLD_CONTINENT_CATALOG) {
    stmt.run(
      c.code, c.name, c.continent, c.currencyCode, c.capital,
      c.lat, c.lng, JSON.stringify(c.states), JSON.stringify(c.majorCities)
    );
  }
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'location';
}

function getCurrencyForCountryCode(cc?: string): string {
  if (!cc) return 'USD';
  return COUNTRY_CURRENCY_MAP[cc.toLowerCase()] || 'USD';
}

function getContinentForCountryCode(cc?: string): string {
  if (!cc) return 'Global';
  return COUNTRY_CONTINENT_MAP[cc.toLowerCase()] || 'Global';
}

function prettifyCategory(osmClass?: string, osmType?: string): string {
  const t = (osmType || '').replace(/_/g, ' ').trim();
  const c = (osmClass || '').replace(/_/g, ' ').trim();
  const raw = t && t !== 'administrative' ? t : c || 'Destination';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function parseCoordinatesQuery(q: string): { lat: number; lng: number } | null {
  const match = q.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

interface NominatimItem {
  place_id: number;
  osm_type?: string;
  osm_id?: number;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  class?: string;
  type?: string;
  address?: Record<string, string | undefined>;
}

async function fetchWikipediaSummary(title: string): Promise<{ description: string; imageUrl: string | null; wikipediaUrl: string | null }> {
  const clean = title.split(',')[0].trim();
  if (!clean || clean.length < 2) return { description: '', imageUrl: null, wikipediaUrl: null };
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean.replace(/\s+/g, '_'))}`,
      {
        headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return { description: '', imageUrl: null, wikipediaUrl: null };
    const json = (await res.json()) as {
      type?: string;
      extract?: string;
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };
    if (json.type === 'disambiguation') return { description: '', imageUrl: null, wikipediaUrl: null };
    return {
      description: json.extract ? json.extract.slice(0, 620) : '',
      imageUrl: sanitizeHttpUrl(json.originalimage?.source || json.thumbnail?.source),
      wikipediaUrl: sanitizeHttpUrl(json.content_urls?.desktop?.page),
    };
  } catch {
    return { description: '', imageUrl: null, wikipediaUrl: null };
  }
}

function mapNominatimToLocation(item: NominatimItem): GlobalLocation {
  const addr = item.address || {};
  const countryCode = (addr.country_code || '').toUpperCase();
  const name =
    (item.name || '').trim() ||
    item.display_name.split(',')[0]?.trim() ||
    'Unknown location';
  const city =
    addr.city || addr.town || addr.village || addr.municipality || addr.county || addr.state_district || name;
  const state = addr.state || addr.region || addr.province || '';
  const country = addr.country || '';
  const extType = item.osm_type ? item.osm_type.slice(0, 1) : 'p';
  const extId = item.osm_id ? `${extType}-${item.osm_id}` : `p-${item.place_id}`;
  const id = `loc-${extId}`;

  return {
    id,
    slug: slugify(`${name}-${countryCode || country}`),
    name,
    displayName: item.display_name,
    city,
    state,
    country,
    countryCode,
    continent: getContinentForCountryCode(countryCode),
    category: prettifyCategory(item.class, item.type),
    description: '',
    lat: Number(item.lat),
    lng: Number(item.lon),
    imageUrl: null,
    provider: 'OpenStreetMap Nominatim',
    externalId: String(item.osm_id || item.place_id),
    currencyCode: getCurrencyForCountryCode(countryCode),
    wikipediaUrl: null,
    fetchedAt: new Date().toISOString(),
  };
}

function upsertGeoLocation(loc: GlobalLocation): void {
  db.prepare(`
    INSERT OR REPLACE INTO geo_locations (
      id, slug, name, display_name, city, state, country, country_code,
      continent, category, description, lat, lng, image_url, provider,
      external_id, currency_code, metadata_json, fetched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    loc.id, loc.slug, loc.name, loc.displayName, loc.city, loc.state,
    loc.country, loc.countryCode, loc.continent, loc.category, loc.description,
    loc.lat, loc.lng, loc.imageUrl, loc.provider, loc.externalId,
    loc.currencyCode, JSON.stringify({ wikipediaUrl: loc.wikipediaUrl || null }), loc.fetchedAt
  );
}

function rowToGlobalLocation(r: Record<string, unknown>): GlobalLocation {
  let meta: { wikipediaUrl?: string | null } = {};
  try { meta = JSON.parse(String(r.metadata_json || '{}')); } catch { meta = {}; }
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    displayName: String(r.display_name),
    city: String(r.city || ''),
    state: String(r.state || ''),
    country: String(r.country || ''),
    countryCode: String(r.country_code || ''),
    continent: String(r.continent || 'Global'),
    category: String(r.category || 'Destination'),
    description: String(r.description || ''),
    lat: Number(r.lat),
    lng: Number(r.lng),
    imageUrl: r.image_url ? String(r.image_url) : null,
    provider: String(r.provider || 'OpenStreetMap Nominatim'),
    externalId: String(r.external_id || ''),
    currencyCode: String(r.currency_code || 'USD'),
    wikipediaUrl: meta.wikipediaUrl || null,
    fetchedAt: String(r.fetched_at),
  };
}

export async function reverseGeocodeGlobal(lat: number, lng: number): Promise<GlobalLocation | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const item = (await res.json()) as NominatimItem;
    if (!item || !item.lat || !item.lon) return null;
    const loc = mapNominatimToLocation({ ...item, class: item.class || 'place', type: item.type || 'location' });
    upsertGeoLocation(loc);
    return loc;
  } catch {
    return null;
  }
}

export async function searchGlobalLocations(query: string, limit = 10): Promise<GlobalLocation[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  // Direct coordinate input support (e.g. "48.8584, 2.2945")
  const coords = parseCoordinatesQuery(cleaned);
  if (coords) {
    const rev = await reverseGeocodeGlobal(coords.lat, coords.lng);
    if (rev) return [rev];
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${Math.min(Math.max(limit, 1), 15)}&q=${encodeURIComponent(cleaned)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as NominatimItem[];
    const seen = new Set<string>();
    const results: GlobalLocation[] = [];

    for (const item of data) {
      const loc = mapNominatimToLocation(item);
      const dedupeKey = `${loc.name.toLowerCase()}|${loc.countryCode}|${loc.lat.toFixed(2)}|${loc.lng.toFixed(2)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      upsertGeoLocation(loc);
      results.push(loc);
    }

    return results;
  } catch {
    return [];
  }
}

export async function autocompleteGlobalLocations(query: string): Promise<Array<{
  id: string;
  name: string;
  city: string;
  state: string;
  country: string;
  countryCode: string;
  category: string;
  lat: number;
  lng: number;
  displayLabel: string;
}>> {
  const cleaned = query.trim();
  if (cleaned.length < 2) return [];
  const results = await searchGlobalLocations(cleaned, 7);
  return results.map((l) => ({
    id: l.id,
    name: l.name,
    city: l.city,
    state: l.state,
    country: l.country,
    countryCode: l.countryCode,
    category: l.category,
    lat: l.lat,
    lng: l.lng,
    displayLabel: [l.name, l.state && l.state !== l.name ? l.state : '', l.country].filter(Boolean).join(', '),
  }));
}

export async function getOrLoadGlobalLocation(locationId: string): Promise<GlobalLocation | null> {
  const existing = db.prepare(`SELECT * FROM geo_locations WHERE id = ?`).get(locationId) as Record<string, unknown> | undefined;
  let loc: GlobalLocation | null = existing ? rowToGlobalLocation(existing) : null;

  // Allow resolving by slug or query if someone links directly (e.g. /location/tokyo-jp or /location/kyoto)
  if (!loc) {
    const bySlug = db.prepare(`SELECT * FROM geo_locations WHERE slug = ? LIMIT 1`).get(locationId) as Record<string, unknown> | undefined;
    if (bySlug) loc = rowToGlobalLocation(bySlug);
  }

  if (!loc && locationId.startsWith('loc-')) {
    const raw = locationId.replace('loc-', '');
    const m = raw.match(/^([nwr])-(\d+)$/);
    if (m) {
      const osmType = m[1] === 'n' ? 'N' : m[1] === 'w' ? 'W' : 'R';
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/lookup?osm_ids=${osmType}${m[2]}&format=jsonv2&addressdetails=1`,
          {
            headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
            signal: AbortSignal.timeout(5500),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as NominatimItem[];
          if (data[0]) {
            loc = mapNominatimToLocation(data[0]);
            upsertGeoLocation(loc);
          }
        }
      } catch {
        // fall through
      }
    }
  }

  if (!loc) {
    const searched = await searchGlobalLocations(locationId.replace(/-/g, ' '), 1);
    loc = searched[0] || null;
  }

  if (!loc) return null;

  // Enrich with real Wikipedia lead photo + description if missing
  if (!loc.imageUrl || !loc.description) {
    const wiki = await fetchWikipediaSummary(loc.name);
    if (!wiki.description && loc.city && loc.city !== loc.name) {
      const wikiCity = await fetchWikipediaSummary(loc.city);
      if (wikiCity.description || wikiCity.imageUrl) {
        loc.description = loc.description || wikiCity.description;
        loc.imageUrl = loc.imageUrl || wikiCity.imageUrl;
        loc.wikipediaUrl = loc.wikipediaUrl || wikiCity.wikipediaUrl;
      }
    } else {
      loc.description = loc.description || wiki.description;
      loc.imageUrl = loc.imageUrl || wiki.imageUrl;
      loc.wikipediaUrl = loc.wikipediaUrl || wiki.wikipediaUrl;
    }
    upsertGeoLocation(loc);
  }

  return loc;
}

const NEARBY_CATEGORY_LABELS: Record<NearbyCategory, string> = {
  all: 'All Places',
  attractions: 'Tourist Attraction',
  hotels: 'Hotel & Stay',
  veg_restaurants: 'Vegetarian Restaurant',
  non_veg_restaurants: 'Non-Vegetarian Restaurant',
  family_restaurants: 'Family Restaurant',
  cafes: 'Cafe & Bakery',
  shopping: 'Shopping Centre',
  hospitals: 'Hospital / Clinic',
  airports: 'Airport',
  railway_stations: 'Railway Station',
  bus_stations: 'Bus Station',
  museums: 'Museum',
  parks: 'Park & Nature',
  historical: 'Historical Place',
  natural: 'Natural Attraction',
};

function classifyOverpassElement(tags: Record<string, string>): {
  category: NearbyCategory;
  foodType?: string;
  stars?: number | null;
  amenities?: string[];
} {
  const name = (tags.name || '').toLowerCase();
  const tourism = (tags.tourism || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const historic = (tags.historic || '').toLowerCase();
  const leisure = (tags.leisure || '').toLowerCase();
  const aeroway = (tags.aeroway || '').toLowerCase();
  const railway = (tags.railway || '').toLowerCase();
  const natural = (tags.natural || '').toLowerCase();
  const cuisine = (tags.cuisine || '').toLowerCase();
  const dietVeg = (tags['diet:vegetarian'] || '').toLowerCase();
  const combined = `${name} ${cuisine} ${tags.description || ''}`;

  if (aeroway === 'aerodrome' || aeroway === 'airport') return { category: 'airports' };
  if (railway === 'station' || railway === 'halt') return { category: 'railway_stations' };
  if (amenity === 'bus_station' || tags.public_transport === 'station') return { category: 'bus_stations' };
  if (amenity === 'hospital' || amenity === 'clinic') return { category: 'hospitals' };
  if (tourism === 'museum') return { category: 'museums' };
  if (tourism === 'hotel' || tourism === 'guest_house' || tourism === 'resort' || tourism === 'hostel' || tourism === 'motel') {
    const amenities: string[] = [];
    if (tags.internet_access === 'wlan' || tags.internet_access === 'yes') amenities.push('Wi-Fi');
    if (tags.air_conditioning === 'yes') amenities.push('AC');
    if (tags.swimming_pool === 'yes') amenities.push('Pool');
    if (tags.restaurant === 'yes') amenities.push('Restaurant');
    if (tags.parking === 'yes') amenities.push('Parking');
    if (tags.wheelchair === 'yes') amenities.push('Accessible');
    const stars = tags.stars && /^\d/.test(tags.stars) ? Number(tags.stars) : null;
    return { category: 'hotels', stars, amenities };
  }
  if (amenity === 'cafe' || shop === 'bakery' || shop === 'confectionery' || amenity === 'ice_cream') {
    return { category: 'cafes' };
  }
  if (amenity === 'restaurant' || amenity === 'fast_food' || amenity === 'food_court') {
    const isVeg = dietVeg === 'only' || /\b(pure veg|vegetarian|udupi|saravana|satvik|jain|annapurna)\b/.test(combined);
    const isNonVeg = /\b(biryani|chicken|mutton|fish|seafood|kebab|grill|steak|bbq|non-veg|mandi|shawarma)\b/.test(combined);
    if (isVeg && !isNonVeg) return { category: 'veg_restaurants', foodType: 'Vegetarian' };
    if (isNonVeg && !isVeg) return { category: 'non_veg_restaurants', foodType: 'Non-Vegetarian' };
    return { category: 'family_restaurants', foodType: dietVeg === 'yes' ? 'Both' : 'Unspecified' };
  }
  if (shop === 'mall' || shop === 'department_store' || shop === 'supermarket' || amenity === 'marketplace') {
    return { category: 'shopping' };
  }
  if (natural === 'waterfall' || natural === 'beach' || natural === 'peak' || natural === 'bay' || natural === 'volcano' || natural === 'island') {
    return { category: 'natural' };
  }
  if (historic) return { category: 'historical' };
  if (leisure === 'park' || leisure === 'garden' || leisure === 'nature_reserve') return { category: 'parks' };
  return { category: 'attractions' };
}

function buildOverpassQueryForCategories(lat: number, lng: number, radiusMeters: number, cats: NearbyCategory[]): string {
  const wantAll = cats.includes('all') || cats.length === 0;
  const has = (c: NearbyCategory) => wantAll || cats.includes(c);
  const parts: string[] = [];

  if (has('attractions')) {
    parts.push(`nwr["tourism"~"attraction|viewpoint|theme_park|zoo"]["name"](around:${radiusMeters},${lat},${lng});`);
  }
  if (has('museums')) {
    parts.push(`nwr["tourism"="museum"]["name"](around:${radiusMeters},${lat},${lng});`);
  }
  if (has('historical')) {
    parts.push(`nwr["historic"~"monument|castle|fort|palace|ruins|memorial|temple"]["name"](around:${radiusMeters},${lat},${lng});`);
  }
  if (has('natural')) {
    parts.push(`nwr["natural"~"waterfall|beach|peak|bay"]["name"](around:${radiusMeters},${lat},${lng});`);
  }
  if (has('parks')) {
    parts.push(`nwr["leisure"~"park|garden|nature_reserve"]["name"](around:${radiusMeters},${lat},${lng});`);
  }
  if (has('hotels')) {
    parts.push(`nwr["tourism"~"hotel|resort|guest_house|hostel"]["name"](around:${radiusMeters},${lat},${lng});`);
  }
  if (has('veg_restaurants') || has('non_veg_restaurants') || has('family_restaurants')) {
    parts.push(`node["amenity"~"restaurant|food_court"]["name"](around:${Math.min(radiusMeters, 15000)},${lat},${lng});`);
  }
  if (has('cafes')) {
    parts.push(`node["amenity"~"cafe|ice_cream"]["name"](around:${Math.min(radiusMeters, 10000)},${lat},${lng});`);
  }
  if (has('shopping')) {
    parts.push(`nwr["shop"~"mall|department_store"]["name"](around:${Math.min(radiusMeters, 15000)},${lat},${lng});`);
  }
  if (has('hospitals')) {
    parts.push(`nwr["amenity"="hospital"]["name"](around:${Math.min(radiusMeters, 20000)},${lat},${lng});`);
  }
  if (has('airports')) {
    parts.push(`nwr["aeroway"="aerodrome"]["name"](around:${Math.max(radiusMeters, 35000)},${lat},${lng});`);
  }
  if (has('railway_stations')) {
    parts.push(`node["railway"="station"]["name"](around:${Math.min(radiusMeters, 25000)},${lat},${lng});`);
  }
  if (has('bus_stations')) {
    parts.push(`node["amenity"="bus_station"]["name"](around:${Math.min(radiusMeters, 20000)},${lat},${lng});`);
  }

  return `[out:json][timeout:16];\n(\n${parts.join('\n')}\n);\nout center tags 140;`;
}

export async function discoverNearbyPlaces(opts: {
  locationId?: string;
  lat: number;
  lng: number;
  radiusKm?: number;
  categories?: NearbyCategory[];
  forceRefresh?: boolean;
}): Promise<{
  center: { lat: number; lng: number };
  radiusKm: number;
  sources: string[];
  fromCache: boolean;
  places: NearbyPlace[];
}> {
  const radiusKm = [1, 5, 10, 25, 50, 100].includes(opts.radiusKm || 10) ? (opts.radiusKm || 10) : 10;
  const cats: NearbyCategory[] = opts.categories?.length ? opts.categories : ['all'];
  const catsKey = cats.slice().sort().join(',');
  const cacheKey = `${opts.lat.toFixed(2)}|${opts.lng.toFixed(2)}|${radiusKm}|${catsKey}`;

  const cacheRow = db
    .prepare(`SELECT * FROM geo_nearby_cache WHERE cache_key = ?`)
    .get(cacheKey) as Record<string, unknown> | undefined;

  if (cacheRow && !opts.forceRefresh) {
    const src = String(cacheRow.source_summary || '');
    const ttlMs = src.includes('Overpass') || src.includes('Google') || src.includes('Geoapify')
      ? 1000 * 60 * 60 * 12
      : 1000 * 30;
    if (Date.now() - new Date(String(cacheRow.fetched_at)).getTime() < ttlMs) {
      try {
        const parsed = JSON.parse(String(cacheRow.payload_json || '[]')) as NearbyPlace[];
        if (parsed.length > 0) {
          return {
            center: { lat: opts.lat, lng: opts.lng },
            radiusKm,
            sources: src.split(' · ').filter(Boolean),
            fromCache: true,
            places: parsed,
          };
        }
      } catch {
        // re-fetch
      }
    }
  }

  const radiusMeters = Math.min(radiusKm * 1000, 100000);
  const query = buildOverpassQueryForCategories(opts.lat, opts.lng, radiusMeters, cats);
  const mirrors = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  const places: NearbyPlace[] = [];
  const seen = new Set<string>();
  const sources = new Set<string>();

  for (const endpoint of mirrors) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'TripMateAI/1.0 (travel-planner)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(13000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        elements?: Array<{
          type: string;
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      for (const el of json.elements || []) {
        const tags = el.tags || {};
        const name = (tags.name || '').trim();
        if (!name || name.length < 2) continue;
        const pLat = el.lat ?? el.center?.lat;
        const pLng = el.lon ?? el.center?.lon;
        if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;

        const cls = classifyOverpassElement(tags);
        if (!cats.includes('all') && !cats.includes(cls.category)) continue;

        const dedupeKey = `${name.toLowerCase()}|${cls.category}|${pLat.toFixed(3)}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const addrParts = [
          tags['addr:housenumber'],
          tags['addr:street'] || tags['addr:suburb'] || tags['addr:neighbourhood'],
          tags['addr:city'],
          tags['addr:state'],
        ].filter(Boolean);

        const distanceKm = haversineKm(opts.lat, opts.lng, pLat, pLng);
        places.push({
          id: `osm-${el.type}-${el.id}`,
          name,
          category: cls.category,
          categoryLabel: NEARBY_CATEGORY_LABELS[cls.category],
          address: tags['addr:full'] || addrParts.join(', ') || `${pLat.toFixed(4)}, ${pLng.toFixed(4)}`,
          lat: pLat,
          lng: pLng,
          distanceKm,
          openingHours: tags.opening_hours || null,
          phone: tags.phone || tags['contact:phone'] || null,
          website: sanitizeHttpUrl(tags.website || tags['contact:website']),
          rating: null,
          stars: cls.stars ?? null,
          pricePerNight: null,
          currencyCode: null,
          amenities: cls.amenities,
          provider: 'OpenStreetMap Overpass',
          externalId: `${el.type}/${el.id}`,
          foodType: cls.foodType,
        });
      }
      if (places.length > 0) {
        sources.add('OpenStreetMap Overpass');
        break;
      }
    } catch {
      continue;
    }
  }

  // Optional Geoapify Hotels enrichment when keyed
  if (config.geoapifyApiKey && (cats.includes('all') || cats.includes('hotels'))) {
    try {
      const geoUrl = `https://api.geoapify.com/v2/places?categories=accommodation.hotel,accommodation.guest_house&filter=circle:${opts.lng},${opts.lat},${Math.min(radiusMeters, 15000)}&limit=20&apiKey=${encodeURIComponent(config.geoapifyApiKey)}`;
      const res = await fetch(geoUrl, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const data = (await res.json()) as {
          features?: Array<{
            properties?: {
              place_id?: string;
              name?: string;
              formatted?: string;
              lat?: number;
              lon?: number;
              website?: string;
              contact?: { phone?: string };
            };
          }>;
        };
        for (const f of data.features || []) {
          const p = f.properties;
          if (!p?.name || typeof p.lat !== 'number' || typeof p.lon !== 'number') continue;
          const key = `${p.name.toLowerCase()}|hotels|${p.lat.toFixed(3)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          places.push({
            id: `geo-hotel-${p.place_id || `${p.lat.toFixed(4)}-${p.lon.toFixed(4)}`}`,
            name: p.name,
            category: 'hotels',
            categoryLabel: 'Hotel & Stay',
            address: p.formatted || `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`,
            lat: p.lat,
            lng: p.lon,
            distanceKm: haversineKm(opts.lat, opts.lng, p.lat, p.lon),
            openingHours: null,
            phone: p.contact?.phone || null,
            website: sanitizeHttpUrl(p.website),
            rating: null,
            provider: 'Geoapify Places API',
            externalId: p.place_id || '',
          });
        }
        sources.add('Geoapify Places API');
      }
    } catch {
      // continue cleanly
    }
  }

  places.sort((a, b) => a.distanceKm - b.distanceKm);
  const now = new Date().toISOString();

  // Persist attractions and hotels into normalized relational tables
  if (opts.locationId && places.length > 0) {
    const attrStmt = db.prepare(`
      INSERT OR REPLACE INTO geo_attractions (
        id, location_id, name, category, address, lat, lng, distance_km,
        opening_hours, website, phone, rating, image_url, provider, external_id, metadata_json, fetched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const hotelStmt = db.prepare(`
      INSERT OR REPLACE INTO geo_hotels (
        id, location_id, name, category, address, lat, lng, distance_km,
        stars, price_per_night, currency_code, amenities_json, website, phone, rating, image_url, provider, external_id, fetched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of places) {
      if (p.category === 'hotels') {
        hotelStmt.run(
          p.id, opts.locationId, p.name, p.categoryLabel, p.address, p.lat, p.lng,
          p.distanceKm, p.stars ?? null, p.pricePerNight ?? null, p.currencyCode ?? null,
          JSON.stringify(p.amenities || []), p.website, p.phone, p.rating, null,
          p.provider, p.externalId, now
        );
      } else if (['attractions', 'museums', 'historical', 'natural', 'parks'].includes(p.category)) {
        attrStmt.run(
          p.id, opts.locationId, p.name, p.categoryLabel, p.address, p.lat, p.lng,
          p.distanceKm, p.openingHours, p.website, p.phone, p.rating, null,
          p.provider, p.externalId, JSON.stringify({ rawCategory: p.category }), now
        );
      }
    }
  }

  db.prepare(`
    INSERT OR REPLACE INTO geo_nearby_cache (
      cache_key, center_lat, center_lng, radius_km, categories_key, source_summary, payload_json, fetched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cacheKey, opts.lat, opts.lng, radiusKm, catsKey,
    Array.from(sources).join(' · ') || 'None', JSON.stringify(places.slice(0, 140)), now
  );

  return {
    center: { lat: opts.lat, lng: opts.lng },
    radiusKm,
    sources: Array.from(sources),
    fromCache: false,
    places: places.slice(0, 140),
  };
}

async function resolvePoint(input: RouteStopInput): Promise<{ name: string; lat: number; lng: number } | null> {
  if (typeof input.lat === 'number' && typeof input.lng === 'number' && Number.isFinite(input.lat) && Number.isFinite(input.lng)) {
    return { name: input.name || `${input.lat.toFixed(4)}, ${input.lng.toFixed(4)}`, lat: input.lat, lng: input.lng };
  }
  const found = await searchGlobalLocations(input.name, 1);
  if (!found[0]) return null;
  return { name: found[0].name, lat: found[0].lat, lng: found[0].lng };
}

export async function calculateMultiStopRoute(opts: {
  origin: RouteStopInput;
  destination: RouteStopInput;
  waypoints?: RouteStopInput[];
  mode?: RouteMode;
  userId?: string | null;
}): Promise<CalculatedRoute> {
  const mode: RouteMode = opts.mode && ['driving', 'walking', 'cycling'].includes(opts.mode) ? opts.mode : 'driving';
  const origin = await resolvePoint(opts.origin);
  if (!origin) throw new Error(`Could not geocode starting location: "${opts.origin.name}".`);
  const destination = await resolvePoint(opts.destination);
  if (!destination) throw new Error(`Could not geocode destination: "${opts.destination.name}".`);

  const waypoints: Array<{ name: string; lat: number; lng: number }> = [];
  for (const wp of opts.waypoints || []) {
    if (!wp.name.trim() && wp.lat == null) continue;
    const resolved = await resolvePoint(wp);
    if (resolved) waypoints.push(resolved);
  }

  const allStops = [origin, ...waypoints, destination];
  let straightLineKm = 0;
  for (let i = 0; i < allStops.length - 1; i++) {
    straightLineKm += haversineKm(allStops[i].lat, allStops[i].lng, allStops[i + 1].lat, allStops[i + 1].lng);
  }
  straightLineKm = Number(straightLineKm.toFixed(2));

  const profileMap: Record<RouteMode, string> = {
    driving: 'driving',
    walking: 'foot',
    cycling: 'bike',
  };
  const coordsParam = allStops.map((s) => `${s.lng},${s.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/${profileMap[mode]}/${coordsParam}?overview=full&geometries=geojson&alternatives=${waypoints.length === 0 ? 'true' : 'false'}`;

  let roadDistanceKm = 0;
  let durationMinutes = 0;
  let coordinates: Array<[number, number]> = [];
  const alternatives: CalculatedRoute['alternatives'] = [];
  let source = 'OSRM (Live)';

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error('OSRM returned an error status');
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const list = data.routes || [];
    if (!list.length) throw new Error('No road route found between these coordinates.');

    const primary = list[0];
    roadDistanceKm = Number((primary.distance / 1000).toFixed(2));
    durationMinutes = Math.round(primary.duration / 60);
    coordinates = (primary.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng] as [number, number]);

    for (const alt of list.slice(1, 3)) {
      alternatives.push({
        roadDistanceKm: Number((alt.distance / 1000).toFixed(2)),
        durationMinutes: Math.round(alt.duration / 60),
        coordinates: (alt.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng] as [number, number]),
      });
    }
  } catch (err) {
    throw new Error(
      `OSRM could not compute a ${mode} road route between ${origin.name} and ${destination.name} (straight-line distance is ${straightLineKm} km — places may be separated by ocean or unsupported road network). ${err instanceof Error ? err.message : ''}`
    );
  }

  const id = `route-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO geo_routes (
      id, user_id, origin_name, origin_lat, origin_lng, dest_name, dest_lat, dest_lng,
      waypoints_json, mode, road_distance_km, straight_line_km, duration_minutes,
      geometry_json, alternatives_json, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, opts.userId || null, origin.name, origin.lat, origin.lng,
    destination.name, destination.lat, destination.lng, JSON.stringify(waypoints),
    mode, roadDistanceKm, straightLineKm, durationMinutes,
    JSON.stringify(coordinates), JSON.stringify(alternatives), source, now
  );

  return {
    id,
    origin,
    destination,
    waypoints,
    mode,
    roadDistanceKm,
    straightLineKm,
    durationMinutes,
    coordinates,
    alternatives,
    source,
    createdAt: now,
  };
}

export function getSavedRouteById(routeId: string): CalculatedRoute | null {
  const r = db.prepare(`SELECT * FROM geo_routes WHERE id = ?`).get(routeId) as Record<string, unknown> | undefined;
  if (!r) return null;
  const safeParse = <T>(raw: unknown, fb: T): T => {
    try { return JSON.parse(String(raw || '')) as T; } catch { return fb; }
  };
  return {
    id: String(r.id),
    origin: { name: String(r.origin_name), lat: Number(r.origin_lat), lng: Number(r.origin_lng) },
    destination: { name: String(r.dest_name), lat: Number(r.dest_lat), lng: Number(r.dest_lng) },
    waypoints: safeParse(r.waypoints_json, []),
    mode: String(r.mode) as RouteMode,
    roadDistanceKm: Number(r.road_distance_km),
    straightLineKm: Number(r.straight_line_km),
    durationMinutes: Number(r.duration_minutes),
    coordinates: safeParse(r.geometry_json, []),
    alternatives: safeParse(r.alternatives_json, []),
    source: String(r.source),
    createdAt: String(r.created_at),
  };
}

export async function compareGlobalLocations(locAQuery: string, locBQuery: string, preferredCurrency = 'INR') {
  const [resA, resB] = await Promise.all([
    searchGlobalLocations(locAQuery, 1),
    searchGlobalLocations(locBQuery, 1),
  ]);
  const a = resA[0];
  const b = resB[0];
  if (!a || !b) {
    throw new Error('Could not locate one or both destinations. Please try more specific names.');
  }

  const [enrichA, enrichB, weatherA, weatherB, rateA, rateB] = await Promise.all([
    getOrLoadGlobalLocation(a.id),
    getOrLoadGlobalLocation(b.id),
    fetchLiveWeather(a.name, a.lat, a.lng),
    fetchLiveWeather(b.name, b.lat, b.lng),
    fetchExchangeRate(a.currencyCode, preferredCurrency),
    fetchExchangeRate(b.currencyCode, preferredCurrency),
  ]);

  const straightLineKm = haversineKm(a.lat, a.lng, b.lat, b.lng);

  return {
    straightLineKm,
    preferredCurrency: preferredCurrency.toUpperCase(),
    a: {
      location: enrichA || a,
      weather: weatherA,
      currency: { code: a.currencyCode, rateToPreferred: rateA.rate, source: rateA.source },
    },
    b: {
      location: enrichB || b,
      weather: weatherB,
      currency: { code: b.currencyCode, rateToPreferred: rateB.rate, source: rateB.source },
    },
  };
}

export async function runGlobalDestinationAgent(opts: {
  locationId?: string;
  locationName?: string;
  preferredCurrency?: string;
  language?: 'en' | 'te' | 'hi';
}) {
  const loc = opts.locationId
    ? await getOrLoadGlobalLocation(opts.locationId)
    : opts.locationName
    ? (await searchGlobalLocations(opts.locationName, 1))[0] || null
    : null;

  if (!loc) throw new Error('Destination could not be resolved from geocoding providers.');

  const [weather, rate, nearby, restSearch] = await Promise.all([
    fetchLiveWeather(loc.name, loc.lat, loc.lng),
    fetchExchangeRate(loc.currencyCode, opts.preferredCurrency || 'INR'),
    discoverNearbyPlaces({ locationId: loc.id, lat: loc.lat, lng: loc.lng, radiusKm: 10 }),
    discoverRestaurants(loc.city || loc.name),
  ]);

  const langName = opts.language === 'te' ? 'Telugu (తెలుగు)' : opts.language === 'hi' ? 'Hindi (हिन्दी)' : 'English';

  const aiResult = await runGeminiJson<{
    overview: string;
    bestTimeToVisit: string;
    localCultureAndFestivals: string;
    famousLocalFood: string[];
    shoppingHighlights: string[];
    transportSummary: string;
    safetyTips: string[];
    estimatedDailyBudgetLocal: string;
    budgetNote: string;
    coordinatedHighlights: string[];
    unavailableNotes: string[];
  }>({
    systemInstruction:
      `You are the TripMate AI Global Destination Research Agent. Discover genuine destinations worldwide using configured geographical and travel information providers. Identify countries, cities, towns, tourist attractions and nearby locations. Retrieve actual geographical coordinates, descriptions, attractions and available travel information. Coordinate with the hotel, restaurant, food, weather and itinerary agents. Never fabricate geographical coordinates, place names, distances or business details. Only name specific hotels, restaurants, or attractions if they appear in the supplied provider payload; otherwise speak generally about categories/traditions. Respond in ${langName}.`,
    input: JSON.stringify({
      location: {
        name: loc.name,
        city: loc.city,
        state: loc.state,
        country: loc.country,
        continent: loc.continent,
        lat: loc.lat,
        lng: loc.lng,
        currency: loc.currencyCode,
        wikiSummary: loc.description.slice(0, 400),
      },
      liveWeather: weather.available ? { tempC: weather.temperatureC, condition: weather.condition, source: weather.source } : 'unavailable',
      currencyConversion: `1 ${loc.currencyCode} = ${rate.rate} ${(opts.preferredCurrency || 'INR').toUpperCase()} (${rate.source})`,
      verifiedNearbyAttractions: nearby.places
        .filter((p) => ['attractions', 'museums', 'historical', 'natural', 'parks'].includes(p.category))
        .slice(0, 12)
        .map((p) => ({ name: p.name, category: p.categoryLabel, distanceKm: p.distanceKm })),
      verifiedNearbyHotels: nearby.places
        .filter((p) => p.category === 'hotels')
        .slice(0, 8)
        .map((p) => ({ name: p.name, distanceKm: p.distanceKm, stars: p.stars })),
      verifiedRestaurants: restSearch.restaurants
        .slice(0, 10)
        .map((r) => ({ name: r.name, foodType: r.foodType, group: r.primaryGroup, distanceKm: r.distanceKm })),
    }),
    schema: {
      type: 'object',
      properties: {
        overview: { type: 'string' },
        bestTimeToVisit: { type: 'string' },
        localCultureAndFestivals: { type: 'string' },
        famousLocalFood: { type: 'array', items: { type: 'string' } },
        shoppingHighlights: { type: 'array', items: { type: 'string' } },
        transportSummary: { type: 'string' },
        safetyTips: { type: 'array', items: { type: 'string' } },
        estimatedDailyBudgetLocal: { type: 'string' },
        budgetNote: { type: 'string' },
        coordinatedHighlights: { type: 'array', items: { type: 'string' } },
        unavailableNotes: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'overview', 'bestTimeToVisit', 'localCultureAndFestivals', 'famousLocalFood',
        'shoppingHighlights', 'transportSummary', 'safetyTips', 'estimatedDailyBudgetLocal',
        'budgetNote', 'coordinatedHighlights', 'unavailableNotes',
      ],
    },
    thinkingLevel: 'low',
  });

  return {
    location: loc,
    weather,
    currency: { code: loc.currencyCode, target: (opts.preferredCurrency || 'INR').toUpperCase(), rate: rate.rate, source: rate.source },
    agentReport: aiResult,
  };
}

export async function streamLocationGuidePdf(res: Response, loc: GlobalLocation): Promise<void> {
  const [weather, nearby] = await Promise.all([
    fetchLiveWeather(loc.name, loc.lat, loc.lng),
    discoverNearbyPlaces({ locationId: loc.id, lat: loc.lat, lng: loc.lng, radiusKm: 10 }),
  ]);

  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  const safeFile = slugify(loc.name) || 'destination';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="tripmate-guide-${safeFile}.pdf"`);
  doc.pipe(res);

  doc.fontSize(22).fillColor('#0369a1').text('TripMate AI — Location Guide');
  doc.moveDown(0.3);
  doc.fontSize(18).fillColor('#0f172a').text(loc.name);
  doc.fontSize(11).fillColor('#475569').text([loc.city, loc.state, loc.country, loc.continent].filter(Boolean).join(' · '));
  doc.moveDown(0.4);
  doc.fontSize(10).fillColor('#334155').text(`Coordinates: ${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}  |  Currency: ${loc.currencyCode}`);
  doc.fillColor('#0284c7').text(`Interactive Map: https://www.openstreetmap.org/#map=14/${loc.lat}/${loc.lng}`, {
    link: `https://www.openstreetmap.org/#map=14/${loc.lat}/${loc.lng}`,
  });

  if (loc.description) {
    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#0f172a').text('Overview');
    doc.fontSize(10).fillColor('#334155').text(loc.description, { lineGap: 2 });
  }

  doc.moveDown(0.8);
  doc.fontSize(13).fillColor('#0f172a').text('Live Weather');
  if (weather.available) {
    doc.fontSize(10).fillColor('#334155').text(`${weather.temperatureC}°C · ${weather.condition} (${weather.source})`);
    doc.text(`Clothing: ${weather.clothingTips.join('; ')}`);
  } else {
    doc.fontSize(10).fillColor('#64748b').text('Live weather temporarily unavailable.');
  }

  const sections: Array<{ title: string; items: NearbyPlace[] }> = [
    { title: 'Nearby Tourist Attractions & Landmarks', items: nearby.places.filter((p) => ['attractions', 'museums', 'historical', 'natural', 'parks'].includes(p.category)).slice(0, 12) },
    { title: 'Nearby Hotels & Stays', items: nearby.places.filter((p) => p.category === 'hotels').slice(0, 10) },
    { title: 'Nearby Restaurants & Cafes', items: nearby.places.filter((p) => ['veg_restaurants', 'non_veg_restaurants', 'family_restaurants', 'cafes'].includes(p.category)).slice(0, 12) },
    { title: 'Transport Hubs & Hospitals', items: nearby.places.filter((p) => ['airports', 'railway_stations', 'bus_stations', 'hospitals'].includes(p.category)).slice(0, 8) },
  ];

  for (const sec of sections) {
    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#0f172a').text(sec.title);
    if (!sec.items.length) {
      doc.fontSize(9.5).fillColor('#64748b').text('No listings returned for this category within 10 km.');
      continue;
    }
    for (const item of sec.items) {
      doc.fontSize(10).fillColor('#0f172a').text(`• ${item.name} (${item.categoryLabel}, ${item.distanceKm} km)`);
      doc.fontSize(9).fillColor('#475569').text(`  ${item.address}${item.openingHours ? ` | Hours: ${item.openingHours}` : ''}`);
    }
  }

  doc.moveDown(1.2);
  doc.fontSize(8.5).fillColor('#64748b').text(
    'Data sourced live from OpenStreetMap (Nominatim / Overpass) and Open-Meteo. No ratings, fares, or business names have been invented.',
    { align: 'center' }
  );

  doc.end();
}
