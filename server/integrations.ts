import { config } from './config.ts';

export interface GeoPoint {
  name: string;
  lat: number;
  lng: number;
  country?: string;
}

export interface WeatherResult {
  location: string;
  temperatureC: number;
  condition: string;
  humidity?: number;
  windKmh?: number;
  forecast: Array<{ date: string; minC: number; maxC: number; condition: string }>;
  clothingTips: string[];
  activityTips: string[];
  source: string;
  available: boolean;
}

function wmoCodeToText(code: number): string {
  if (code === 0) return 'Clear sky';
  if ([1, 2].includes(code)) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if ([45, 48].includes(code)) return 'Misty / Foggy';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Light drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain showers';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snowfall';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Variable conditions';
}

function buildAdvice(tempC: number, condition: string): { clothingTips: string[]; activityTips: string[] } {
  const lower = condition.toLowerCase();
  const clothingTips: string[] = [];
  const activityTips: string[] = [];

  if (tempC >= 30) {
    clothingTips.push('Breathable cotton or linen clothing', 'Sun hat, sunglasses, and SPF 50+ sunscreen');
    activityTips.push('Plan outdoor sightseeing before 10:30 or after 16:30', 'Visit museums, markets, or cafes during peak afternoon sun');
  } else if (tempC >= 20) {
    clothingTips.push('Light comfortable layers', 'Breathable walking shoes for day tours');
    activityTips.push('Ideal weather for walking tours, beaches, and hilltop viewpoints');
  } else if (tempC >= 12) {
    clothingTips.push('Light jacket or cardigan for mornings and evenings', 'Comfortable closed walking shoes');
    activityTips.push('Great conditions for forts, tea estates, and photography walks');
  } else {
    clothingTips.push('Warm insulated jacket, scarf, and thermal base layer', 'Moisture-resistant winter footwear');
    activityTips.push('Check daylight hours and mountain pass updates before setting out');
  }

  if (lower.includes('rain') || lower.includes('drizzle') || lower.includes('storm')) {
    clothingTips.push('Compact umbrella or packable rain shell');
    activityTips.push('Carry waterproof phone pouch and prefer indoor cultural venues during downpours');
  }

  return { clothingTips, activityTips };
}

export async function geocodeLocation(query: string): Promise<GeoPoint | null> {
  const cleaned = query.trim();
  if (!cleaned) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(cleaned)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
    if (!data.length) return null;
    return {
      name: data[0].display_name.split(',')[0] || cleaned,
      lat: Number(data[0].lat),
      lng: Number(data[0].lon),
    };
  } catch {
    return null;
  }
}

export async function fetchLiveWeather(location: string, lat?: number, lng?: number): Promise<WeatherResult> {
  // 1. Prefer OpenWeatherMap if user configured OPENWEATHER_API_KEY
  if (config.openWeatherApiKey) {
    try {
      const q = lat != null && lng != null
        ? `lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`
        : `q=${encodeURIComponent(location)}`;
      const curRes = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?${q}&units=metric&appid=${encodeURIComponent(config.openWeatherApiKey)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (curRes.ok) {
        const cur = (await curRes.json()) as {
          name?: string;
          main?: { temp?: number; humidity?: number };
          weather?: Array<{ description?: string }>;
          wind?: { speed?: number };
        };
        const tempC = Math.round(cur.main?.temp ?? 25);
        const condition = cur.weather?.[0]?.description || 'Clear';
        const { clothingTips, activityTips } = buildAdvice(tempC, condition);
        return {
          location: cur.name || location,
          temperatureC: tempC,
          condition: condition.charAt(0).toUpperCase() + condition.slice(1),
          humidity: cur.main?.humidity,
          windKmh: cur.wind?.speed ? Math.round(cur.wind.speed * 3.6) : undefined,
          forecast: [],
          clothingTips,
          activityTips,
          source: 'OpenWeatherMap (Live)',
          available: true,
        };
      }
    } catch {
      // fall through to Open-Meteo
    }
  }

  // 2. Free live Open-Meteo API (zero API key required)
  let targetLat = lat;
  let targetLng = lng;
  let resolvedName = location;
  if (targetLat == null || targetLng == null) {
    const geo = await geocodeLocation(location);
    if (geo) {
      targetLat = geo.lat;
      targetLng = geo.lng;
      resolvedName = geo.name;
    }
  }

  if (targetLat == null || targetLng == null) {
    return {
      location,
      temperatureC: 0,
      condition: 'Weather service could not resolve coordinates for this location',
      forecast: [],
      clothingTips: ['Verify destination forecast closer to departure'],
      activityTips: ['Check local weather advisories before outdoor activities'],
      source: 'Unavailable',
      available: false,
    };
  }

  try {
    const meteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${targetLat}&longitude=${targetLng}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`;
    const res = await fetch(meteoUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('Open-Meteo unavailable');
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; relative_humidity_2m?: number; weather_code?: number; wind_speed_10m?: number };
      daily?: { time?: string[]; weather_code?: number[]; temperature_2m_max?: number[]; temperature_2m_min?: number[] };
    };
    const tempC = Math.round(data.current?.temperature_2m ?? 25);
    const condition = wmoCodeToText(data.current?.weather_code ?? 0);
    const forecast = (data.daily?.time || []).map((date, i) => ({
      date,
      minC: Math.round(data.daily?.temperature_2m_min?.[i] ?? tempC - 3),
      maxC: Math.round(data.daily?.temperature_2m_max?.[i] ?? tempC + 3),
      condition: wmoCodeToText(data.daily?.weather_code?.[i] ?? 0),
    }));
    const { clothingTips, activityTips } = buildAdvice(tempC, condition);
    return {
      location: resolvedName,
      temperatureC: tempC,
      condition,
      humidity: data.current?.relative_humidity_2m,
      windKmh: data.current?.wind_speed_10m ? Math.round(data.current.wind_speed_10m) : undefined,
      forecast,
      clothingTips,
      activityTips,
      source: 'Open-Meteo (Live)',
      available: true,
    };
  } catch {
    return {
      location: resolvedName,
      temperatureC: 0,
      condition: 'Live weather feed temporarily unreachable',
      forecast: [],
      clothingTips: ['Pack versatile layers suited to seasonal averages'],
      activityTips: ['Re-check weather right before travel'],
      source: 'Unavailable',
      available: false,
    };
  }
}

export async function fetchOsrmRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<{ distanceKm: number; durationHours: number; coordinates: Array<[number, number]>; source: string } | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: Array<{ distance: number; duration: number; geometry?: { coordinates?: Array<[number, number]> } }>;
    };
    const route = data.routes?.[0];
    if (!route) return null;
    const coords = (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng] as [number, number]);
    return {
      distanceKm: Math.round(route.distance / 1000),
      durationHours: Number((route.duration / 3600).toFixed(1)),
      coordinates: coords,
      source: 'OSRM (Live)',
    };
  } catch {
    return null;
  }
}

export async function fetchFlightData(origin: string, destination: string): Promise<{
  available: boolean;
  source: string;
  flights: Array<{ airline: string; flightNumber: string; departure: string; arrival: string; status: string }>;
  note: string;
}> {
  if (!config.aviationStackApiKey) {
    return {
      available: false,
      source: 'Not configured',
      flights: [],
      note: `Live AviationStack schedule lookup requires AVIATIONSTACK_API_KEY on the server. No fabricated fares are shown — consider checking airline portals for ${origin} to ${destination}.`,
    };
  }
  try {
    const url = `http://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(config.aviationStackApiKey)}&limit=5`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('AviationStack error');
    const data = (await res.json()) as {
      data?: Array<{
        airline?: { name?: string };
        flight?: { iata?: string };
        departure?: { iata?: string; scheduled?: string };
        arrival?: { iata?: string; scheduled?: string };
        flight_status?: string;
      }>;
    };
    const flights = (data.data || []).slice(0, 5).map((f) => ({
      airline: f.airline?.name || 'Unknown airline',
      flightNumber: f.flight?.iata || 'N/A',
      departure: `${f.departure?.iata || origin} ${f.departure?.scheduled ? f.departure.scheduled.slice(11, 16) : ''}`.trim(),
      arrival: `${f.arrival?.iata || destination} ${f.arrival?.scheduled ? f.arrival.scheduled.slice(11, 16) : ''}`.trim(),
      status: f.flight_status || 'scheduled',
    }));
    return {
      available: flights.length > 0,
      source: 'AviationStack (Live)',
      flights,
      note: 'Schedule info retrieved from AviationStack. Live ticket fares require a fare-booking provider.',
    };
  } catch {
    return {
      available: false,
      source: 'AviationStack unavailable',
      flights: [],
      note: 'Could not reach AviationStack right now. No fares have been invented.',
    };
  }
}

export async function fetchExchangeRate(from: string, to: string): Promise<{ rate: number; source: string }> {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return { rate: 1, source: 'Exact' };
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(f)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> };
      const r = data.rates?.[t];
      if (typeof r === 'number' && r > 0) return { rate: r, source: 'open.er-api.com (Live)' };
    }
  } catch {
    // fallback below
  }
  const approxInrRates: Record<string, number> = { INR: 1, USD: 0.012, EUR: 0.011, GBP: 0.0094, JPY: 1.8 };
  const fromInr = approxInrRates[f] ? 1 / approxInrRates[f] : 1;
  const toRate = approxInrRates[t] ?? 1;
  return { rate: Number((fromInr * toRate).toFixed(4)), source: 'Reference estimate' };
}

export function getIntegrationsStatus() {
  return {
    aiEngine: 'Gemini Server-Side API',
    weather: config.openWeatherApiKey ? 'OpenWeatherMap (Configured)' : 'Open-Meteo (Active, keyless)',
    mapsAndGeocoding: 'OpenStreetMap + Nominatim + OSRM (Active, keyless)',
    globalGeoExplorer: 'Worldwide Nominatim + Overpass + OSRM Multi-Mode (Active, keyless)',
    destinationMedia: 'Wikipedia REST Summary API (Active, keyless)',
    restaurantDiscovery: 'OpenStreetMap Overpass (Active, keyless)',
    geoapifyPlaces: config.geoapifyApiKey ? 'Geoapify (Configured)' : 'Key not set (GEOAPIFY_API_KEY)',
    googlePlaces: config.googlePlacesApiKey ? 'Google Places (Configured)' : 'Key not set (GOOGLE_PLACES_API_KEY)',
    flights: config.aviationStackApiKey ? 'AviationStack (Configured)' : 'Key not set (AVIATIONSTACK_API_KEY)',
    tavilySearch: config.tavilyApiKey ? 'Tavily (Configured)' : 'Key not set (TAVILY_API_KEY)',
    currency: 'open.er-api.com (Active, keyless)',
    database: 'SQLite (node:sqlite WAL, PostGIS-compatible schema)',
  };
}
