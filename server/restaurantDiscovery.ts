import { config } from './config.ts';
import { db } from './db.ts';
import { runGeminiJson } from './gemini.ts';

export type RestaurantGroup =
  | 'Vegetarian Restaurants'
  | 'Non-Vegetarian Restaurants'
  | 'Family Restaurants'
  | 'Other Food Places';

export const RESTAURANT_CATEGORY_TREE: Record<RestaurantGroup, string[]> = {
  'Vegetarian Restaurants': [
    'Pure Vegetarian Hotels',
    'South Indian Vegetarian Hotels',
    'North Indian Vegetarian Restaurants',
    'Vegetarian Family Restaurants',
    'Vegetarian Tiffin Centres',
    'Vegetarian Meals Centres',
    'Jain Food Restaurants',
    'Vegetarian Buffets',
  ],
  'Non-Vegetarian Restaurants': [
    'Chicken Restaurants',
    'Mutton Restaurants',
    'Fish Restaurants',
    'Seafood Restaurants',
    'Biryani Restaurants',
    'Andhra Non-Veg Restaurants',
    'Kerala Non-Veg Restaurants',
    'Chettinad Restaurants',
    'Non-Veg Family Restaurants',
  ],
  'Family Restaurants': [
    'Family Dining Restaurants',
    'Multi-Cuisine Family Restaurants',
    'AC Family Restaurants',
    'Premium Family Restaurants',
    'Budget Family Restaurants',
    'Family-Friendly Dining',
  ],
  'Other Food Places': [
    'Street Food Shops',
    'Fast Food Restaurants',
    'Cafes',
    'Bakeries',
    'Sweet Shops',
    'Ice Cream Shops',
    'Food Courts',
    'Buffet Restaurants',
    'Fine Dining Restaurants',
    'Traditional Restaurants',
    'Breakfast and Tiffin Centres',
    'Juice and Beverage Shops',
  ],
};

export interface DiscoveredRestaurant {
  id: string;
  destinationSlug: string;
  name: string;
  primaryGroup: RestaurantGroup;
  category: string;
  subcategories: string[];
  cuisine: string;
  foodType: 'Vegetarian' | 'Non-Vegetarian' | 'Both' | 'Unspecified';
  address: string;
  city: string;
  state: string;
  country: string;
  priceRange: string | null;
  avgCostForTwoInr: number | null;
  openingHours: string | null;
  phone: string | null;
  website: string | null;
  verifiedRating: number | null;
  popularDishes: string[];
  lat: number;
  lng: number;
  distanceKm: number | null;
  source: string;
  sourceNote: string;
  themePalette: string;
  imageUrl?: string | null;
}

export interface LocationSuggestion {
  label: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
}

export interface RestaurantSearchResponse {
  location: {
    query: string;
    displayName: string;
    city: string;
    state: string;
    country: string;
    lat: number;
    lng: number;
  };
  sources: string[];
  totalFound: number;
  fromCache: boolean;
  notice?: string;
  restaurants: DiscoveredRestaurant[];
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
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

function normalizeSearchKey(location: string): string {
  return location.trim().toLowerCase().replace(/\s+/g, ' ');
}

function prettyCuisine(raw?: string): string {
  if (!raw) return 'Regional / Multi-Cuisine';
  return raw
    .split(/[;,]/)
    .map((part) => part.trim().replace(/_/g, ' '))
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(', ');
}

function choosePalette(group: RestaurantGroup, subcategory: string): string {
  const s = subcategory.toLowerCase();
  if (group === 'Vegetarian Restaurants') return s.includes('tiffin') ? 'emerald-amber' : 'emerald-teal';
  if (group === 'Non-Vegetarian Restaurants') return s.includes('biryani') ? 'rose-amber' : 'amber-slate';
  if (group === 'Family Restaurants') return 'indigo-sky';
  if (s.includes('cafe') || s.includes('juice')) return 'teal-amber';
  if (s.includes('sweet') || s.includes('bakery') || s.includes('ice cream')) return 'rose-slate';
  return 'cyan-slate';
}

function classifyEstablishment(tags: Record<string, string>, cityHint: string): {
  primaryGroup: RestaurantGroup;
  category: string;
  subcategories: string[];
  foodType: 'Vegetarian' | 'Non-Vegetarian' | 'Both' | 'Unspecified';
} {
  const name = (tags.name || '').toLowerCase();
  const cuisine = (tags.cuisine || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const dietVeg = (tags['diet:vegetarian'] || '').toLowerCase();
  const dietJain = (tags['diet:jain'] || '').toLowerCase();
  const dietNonVeg = (tags['diet:meat'] || tags['diet:non_vegetarian'] || '').toLowerCase();
  const combined = `${name} ${cuisine} ${tags.description || ''}`;
  const subcategories = new Set<string>();

  const isPureVeg =
    dietVeg === 'only' ||
    /\b(pure veg|veg hotel|vegetarian|udupi|satvik|sattvic|saravana|murugan idli|bhimas|annapurna|adarsh|arya bhavan|sangeetha|a2b|haldiram|bikanervala|kamath|vidyarthi|mtr)\b/.test(name) ||
    dietJain === 'yes';

  const isExplicitNonVeg =
    dietNonVeg === 'yes' ||
    /\b(biryani|chicken|mutton|fish|seafood|kebab|kabab|grill|tandoor|barbeque|bbq|non-veg|non veg|meat|steak|shawarma|haleem|chettinad|mandi|darbar|bawarchi|shah ghouse|paradise)\b/.test(combined);

  let foodType: 'Vegetarian' | 'Non-Vegetarian' | 'Both' | 'Unspecified' = 'Unspecified';
  if (isPureVeg && !isExplicitNonVeg) foodType = 'Vegetarian';
  else if (isExplicitNonVeg && !isPureVeg) foodType = 'Non-Vegetarian';
  else if (dietVeg === 'yes') foodType = 'Both';

  // Vegetarian subcategories
  if (foodType === 'Vegetarian' || dietVeg === 'only') {
    subcategories.add('Pure Vegetarian Hotels');
    if (/\b(south indian|udupi|tiffin|idli|dosa|meals|mess)\b/.test(combined) || /tirupati|chennai|bengaluru|kerala|vijayawada|hyderabad/.test(cityHint.toLowerCase())) {
      subcategories.add('South Indian Vegetarian Hotels');
    }
    if (/\b(north indian|punjabi|roti|dhaba|paratha|thali)\b/.test(combined)) {
      subcategories.add('North Indian Vegetarian Restaurants');
    }
    if (/\b(tiffin|idli|dosa|breakfast)\b/.test(combined)) {
      subcategories.add('Vegetarian Tiffin Centres');
      subcategories.add('Breakfast and Tiffin Centres');
    }
    if (/\b(meals|mess|bhojan|thali)\b/.test(combined)) {
      subcategories.add('Vegetarian Meals Centres');
    }
    if (dietJain === 'yes' || /\bjain\b/.test(combined)) {
      subcategories.add('Jain Food Restaurants');
    }
    if (/\bbuffet\b/.test(combined)) {
      subcategories.add('Vegetarian Buffets');
      subcategories.add('Buffet Restaurants');
    }
    if (/\bfamily\b/.test(combined)) {
      subcategories.add('Vegetarian Family Restaurants');
    }
  }

  // Non-veg subcategories
  if (foodType === 'Non-Vegetarian' || isExplicitNonVeg) {
    if (/\bchicken\b/.test(combined)) subcategories.add('Chicken Restaurants');
    if (/\bmutton\b/.test(combined)) subcategories.add('Mutton Restaurants');
    if (/\bfish\b/.test(combined)) subcategories.add('Fish Restaurants');
    if (/\b(seafood|prawn|crab|fish|coastal)\b/.test(combined)) subcategories.add('Seafood Restaurants');
    if (/\b(biryani|biriyani|pulao|dum)\b/.test(combined)) subcategories.add('Biryani Restaurants');
    if (/\b(andhra|guntur|nellore|rayalaseema)\b/.test(combined)) subcategories.add('Andhra Non-Veg Restaurants');
    if (/\b(kerala|malabar|thalassery|karimeen)\b/.test(combined)) subcategories.add('Kerala Non-Veg Restaurants');
    if (/\bchettinad\b/.test(combined)) subcategories.add('Chettinad Restaurants');
    if (/\bfamily\b/.test(combined)) subcategories.add('Non-Veg Family Restaurants');
  }

  // Family categories
  if (/\bfamily\b/.test(combined)) {
    subcategories.add('Family Dining Restaurants');
    subcategories.add('Family-Friendly Dining');
  }
  if (/\bmulti.?cuisine\b/.test(combined) || cuisine.includes(';')) {
    subcategories.add('Multi-Cuisine Family Restaurants');
  }
  if (tags.air_conditioning === 'yes' || /\bac\b/.test(name)) {
    subcategories.add('AC Family Restaurants');
  }
  if (/\b(grand|palace|royal|residency|taj|marriott|radisson|hyatt|premium|fine)\b/.test(name)) {
    subcategories.add('Premium Family Restaurants');
    subcategories.add('Fine Dining Restaurants');
  }
  if (/\b(mess|canteen|tiffins|darshini|budget)\b/.test(combined)) {
    subcategories.add('Budget Family Restaurants');
  }

  // Other food places
  if (amenity === 'cafe' || /\bcafe|coffee|chai|tea house|roastery\b/.test(combined)) {
    subcategories.add('Cafes');
  }
  if (shop === 'bakery' || shop === 'pastry' || /\bbakery|bakers|cake|patisserie\b/.test(combined)) {
    subcategories.add('Bakeries');
  }
  if (shop === 'confectionery' || /\b(sweets|mithai|sweet house|halwa|laddu)\b/.test(combined)) {
    subcategories.add('Sweet Shops');
  }
  if (amenity === 'ice_cream' || /\b(ice cream|gelato|kulfi|naturals|baskin|cream stone)\b/.test(combined)) {
    subcategories.add('Ice Cream Shops');
  }
  if (amenity === 'food_court' || /\bfood court\b/.test(combined)) {
    subcategories.add('Food Courts');
  }
  if (amenity === 'fast_food' || /\b(fast food|burger|pizza|shawarma|rolls|noodles|chat|chaat)\b/.test(combined)) {
    subcategories.add('Fast Food Restaurants');
  }
  if (/\b(street food|chaat|pani puri|bhel|bajji|mirchi|bandi|stall|corner)\b/.test(combined)) {
    subcategories.add('Street Food Shops');
  }
  if (/\b(juice|smoothie|lassi|shake|beverage|coconut water)\b/.test(combined)) {
    subcategories.add('Juice and Beverage Shops');
  }
  if (/\b(buffet|barbeque)\b/.test(combined)) {
    subcategories.add('Buffet Restaurants');
  }
  if (/\b(traditional|heritage|bhavan|vilas|sadya|dhaba|kitchen|darbar|mess)\b/.test(combined)) {
    subcategories.add('Traditional Restaurants');
  }
  if (/\b(tiffin|breakfast|idli|dosa|poha|paratha)\b/.test(combined)) {
    subcategories.add('Breakfast and Tiffin Centres');
  }

  let primaryGroup: RestaurantGroup = 'Family Restaurants';
  if (
    amenity === 'cafe' ||
    amenity === 'ice_cream' ||
    amenity === 'food_court' ||
    shop === 'bakery' ||
    shop === 'confectionery' ||
    shop === 'pastry' ||
    amenity === 'fast_food' ||
    subcategories.has('Street Food Shops') ||
    subcategories.has('Juice and Beverage Shops')
  ) {
    primaryGroup = 'Other Food Places';
  } else if (foodType === 'Vegetarian') {
    primaryGroup = 'Vegetarian Restaurants';
  } else if (foodType === 'Non-Vegetarian') {
    primaryGroup = 'Non-Vegetarian Restaurants';
  } else if (
    subcategories.has('Family Dining Restaurants') ||
    subcategories.has('Multi-Cuisine Family Restaurants') ||
    subcategories.has('Premium Family Restaurants') ||
    subcategories.has('AC Family Restaurants')
  ) {
    primaryGroup = 'Family Restaurants';
  } else {
    subcategories.add('Family-Friendly Dining');
    subcategories.add('Traditional Restaurants');
    primaryGroup = 'Family Restaurants';
  }

  const list = Array.from(subcategories);
  if (!list.length) {
    list.push(primaryGroup === 'Vegetarian Restaurants' ? 'Pure Vegetarian Hotels' : 'Family Dining Restaurants');
  }
  return {
    primaryGroup,
    category: list[0],
    subcategories: list,
    foodType,
  };
}

export async function autocompleteLocations(query: string): Promise<LocationSuggestion[]> {
  const cleaned = query.trim();
  if (cleaned.length < 2) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(cleaned)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        state_district?: string;
        state?: string;
        country?: string;
      };
    }>;
    return data.map((item) => {
      const addr = item.address || {};
      const city = addr.city || addr.town || addr.village || addr.state_district || item.display_name.split(',')[0] || cleaned;
      return {
        label: item.display_name.split(',').slice(0, 3).join(', ').trim(),
        city,
        state: addr.state || '',
        country: addr.country || '',
        lat: Number(item.lat),
        lng: Number(item.lon),
      };
    });
  } catch {
    return [];
  }
}

async function resolveLocationMeta(query: string): Promise<{
  displayName: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
} | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(query.trim())}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TripMateAI/1.0 (travel-planner)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
      address?: { city?: string; town?: string; village?: string; state?: string; state_district?: string; country?: string };
    }>;
    if (!data.length) return null;
    const first = data[0];
    const addr = first.address || {};
    return {
      displayName: first.display_name,
      city: addr.city || addr.town || addr.village || addr.state_district || query.trim(),
      state: addr.state || '',
      country: addr.country || '',
      lat: Number(first.lat),
      lng: Number(first.lon),
    };
  } catch {
    return null;
  }
}

async function fetchFromOverpass(
  lat: number,
  lng: number,
  meta: { city: string; state: string; country: string },
  radiusMeters = 5500
): Promise<DiscoveredRestaurant[]> {
  const query = `[out:json][timeout:14];
(
  node["amenity"~"restaurant|fast_food|cafe|food_court|ice_cream"]["name"](around:${radiusMeters},${lat},${lng});
  way["amenity"~"restaurant|fast_food|cafe|food_court|ice_cream"]["name"](around:${radiusMeters},${lat},${lng});
  node["shop"~"bakery|confectionery|pastry"]["name"](around:${radiusMeters},${lat},${lng});
);
out center tags 120;`;

  const mirrors = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  for (const endpoint of mirrors) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'TripMateAI/1.0 (travel-planner)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(12000),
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
      const elements = json.elements || [];
      const seen = new Set<string>();
      const results: DiscoveredRestaurant[] = [];

      for (const el of elements) {
        const tags = el.tags || {};
        const name = (tags.name || '').trim();
        if (!name || name.length < 2) continue;
        const rLat = el.lat ?? el.center?.lat;
        const rLng = el.lon ?? el.center?.lon;
        if (typeof rLat !== 'number' || typeof rLng !== 'number') continue;

        const dedupeKey = `${name.toLowerCase()}|${rLat.toFixed(3)}|${rLng.toFixed(3)}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const cls = classifyEstablishment(tags, meta.city);
        const streetParts = [
          tags['addr:housenumber'],
          tags['addr:street'] || tags['addr:suburb'] || tags['addr:neighbourhood'],
          tags['addr:city'] || meta.city,
          tags['addr:state'] || meta.state,
          tags['addr:country'] || meta.country,
        ].filter(Boolean);

        const address =
          tags['addr:full'] ||
          (streetParts.length >= 2 ? streetParts.join(', ') : `${meta.city}${meta.state ? ', ' + meta.state : ''}${meta.country ? ', ' + meta.country : ''}`);

        const website = sanitizeHttpUrl(tags.website || tags['contact:website'] || tags['website:menu']);
        const phone = (tags.phone || tags['contact:phone'] || '').trim() || null;
        const openingHours = (tags.opening_hours || '').trim() || null;
        const distanceKm = haversineKm(lat, lng, rLat, rLng);

        results.push({
          id: `osm-${el.type}-${el.id}`,
          destinationSlug: normalizeSearchKey(meta.city),
          name,
          primaryGroup: cls.primaryGroup,
          category: cls.category,
          subcategories: cls.subcategories,
          cuisine: prettyCuisine(tags.cuisine),
          foodType: cls.foodType,
          address,
          city: tags['addr:city'] || meta.city,
          state: tags['addr:state'] || meta.state,
          country: tags['addr:country'] || meta.country,
          priceRange: null,
          avgCostForTwoInr: null,
          openingHours,
          phone,
          website,
          verifiedRating: null,
          popularDishes: [],
          lat: rLat,
          lng: rLng,
          distanceKm,
          source: 'OpenStreetMap Overpass',
          sourceNote: 'Live business record from OpenStreetMap. Ratings and price levels require a live Places provider key.',
          themePalette: choosePalette(cls.primaryGroup, cls.category),
        });
      }

      if (results.length > 0) {
        return results.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999)).slice(0, 90);
      }
    } catch {
      continue;
    }
  }
  return [];
}

async function fetchFromGeoapify(
  lat: number,
  lng: number,
  meta: { city: string; state: string; country: string }
): Promise<DiscoveredRestaurant[]> {
  if (!config.geoapifyApiKey) return [];
  try {
    const url = `https://api.geoapify.com/v2/places?categories=catering.restaurant,catering.cafe,catering.fast_food,catering.food_court,catering.ice_cream&filter=circle:${lng},${lat},6000&limit=40&apiKey=${encodeURIComponent(config.geoapifyApiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      features?: Array<{
        properties?: {
          place_id?: string;
          name?: string;
          formatted?: string;
          city?: string;
          state?: string;
          country?: string;
          lat?: number;
          lon?: number;
          website?: string;
          opening_hours?: string;
          contact?: { phone?: string };
          catering?: { cuisine?: string; diet?: { vegetarian?: boolean } };
          datasource?: { raw?: Record<string, string> };
        };
      }>;
    };
    const out: DiscoveredRestaurant[] = [];
    for (const f of data.features || []) {
      const p = f.properties;
      if (!p?.name || typeof p.lat !== 'number' || typeof p.lon !== 'number') continue;
      const tags: Record<string, string> = {
        name: p.name,
        cuisine: p.catering?.cuisine || '',
        'diet:vegetarian': p.catering?.diet?.vegetarian ? 'yes' : '',
        ...(p.datasource?.raw || {}),
      };
      const cls = classifyEstablishment(tags, p.city || meta.city);
      out.push({
        id: `geo-${p.place_id || `${p.lat.toFixed(4)}-${p.lon.toFixed(4)}`}`,
        destinationSlug: normalizeSearchKey(meta.city),
        name: p.name,
        primaryGroup: cls.primaryGroup,
        category: cls.category,
        subcategories: cls.subcategories,
        cuisine: prettyCuisine(p.catering?.cuisine),
        foodType: cls.foodType,
        address: p.formatted || `${meta.city}, ${meta.country}`,
        city: p.city || meta.city,
        state: p.state || meta.state,
        country: p.country || meta.country,
        priceRange: null,
        avgCostForTwoInr: null,
        openingHours: p.opening_hours || null,
        phone: p.contact?.phone || null,
        website: sanitizeHttpUrl(p.website),
        verifiedRating: null,
        popularDishes: [],
        lat: p.lat,
        lng: p.lon,
        distanceKm: haversineKm(lat, lng, p.lat, p.lon),
        source: 'Geoapify Places API',
        sourceNote: 'Live business record retrieved via Geoapify Places API.',
        themePalette: choosePalette(cls.primaryGroup, cls.category),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchFromGooglePlaces(
  locationQuery: string,
  lat: number,
  lng: number,
  meta: { city: string; state: string; country: string }
): Promise<DiscoveredRestaurant[]> {
  if (!config.googlePlacesApiKey) return [];
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': config.googlePlacesApiKey,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.priceLevel,places.regularOpeningHours.weekdayDescriptions,places.websiteUri,places.nationalPhoneNumber,places.types,places.servesVegetarianFood',
      },
      body: JSON.stringify({
        textQuery: `restaurants cafes and food places in ${locationQuery}`,
        maxResultCount: 20,
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      places?: Array<{
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        rating?: number;
        priceLevel?: string;
        regularOpeningHours?: { weekdayDescriptions?: string[] };
        websiteUri?: string;
        nationalPhoneNumber?: string;
        types?: string[];
        servesVegetarianFood?: boolean;
      }>;
    };
    const priceMap: Record<string, string> = {
      PRICE_LEVEL_FREE: '₹',
      PRICE_LEVEL_INEXPENSIVE: '₹',
      PRICE_LEVEL_MODERATE: '₹₹',
      PRICE_LEVEL_EXPENSIVE: '₹₹₹',
      PRICE_LEVEL_VERY_EXPENSIVE: '₹₹₹₹',
    };
    const out: DiscoveredRestaurant[] = [];
    for (const p of data.places || []) {
      const name = p.displayName?.text;
      const pLat = p.location?.latitude;
      const pLng = p.location?.longitude;
      if (!name || typeof pLat !== 'number' || typeof pLng !== 'number') continue;
      const cls = classifyEstablishment(
        {
          name,
          amenity: p.types?.includes('cafe') ? 'cafe' : p.types?.includes('bakery') ? 'bakery' : 'restaurant',
          'diet:vegetarian': p.servesVegetarianFood ? 'yes' : '',
        },
        meta.city
      );
      out.push({
        id: `gp-${p.id}`,
        destinationSlug: normalizeSearchKey(meta.city),
        name,
        primaryGroup: cls.primaryGroup,
        category: cls.category,
        subcategories: cls.subcategories,
        cuisine: prettyCuisine(p.types?.filter((t) => t.endsWith('_restaurant')).map((t) => t.replace('_restaurant', '')).join(', ')),
        foodType: cls.foodType,
        address: p.formattedAddress || `${meta.city}, ${meta.country}`,
        city: meta.city,
        state: meta.state,
        country: meta.country,
        priceRange: p.priceLevel ? priceMap[p.priceLevel] || null : null,
        avgCostForTwoInr: null,
        openingHours: p.regularOpeningHours?.weekdayDescriptions?.[0] || null,
        phone: p.nationalPhoneNumber || null,
        website: sanitizeHttpUrl(p.websiteUri),
        verifiedRating: typeof p.rating === 'number' ? p.rating : null,
        popularDishes: [],
        lat: pLat,
        lng: pLng,
        distanceKm: haversineKm(lat, lng, pLat, pLng),
        source: 'Google Places API',
        sourceNote: 'Verified listing retrieved from Google Places API.',
        themePalette: choosePalette(cls.primaryGroup, cls.category),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function mapCachedRow(r: Record<string, unknown>): DiscoveredRestaurant {
  let subcats: string[] = [];
  let dishes: string[] = [];
  try { subcats = JSON.parse(String(r.subcategories_json || '[]')); } catch { subcats = []; }
  try { dishes = JSON.parse(String(r.popular_dishes_json || '[]')); } catch { dishes = []; }
  return {
    id: String(r.id),
    destinationSlug: String(r.search_key),
    name: String(r.name),
    primaryGroup: String(r.primary_group) as RestaurantGroup,
    category: String(r.category),
    subcategories: subcats,
    cuisine: String(r.cuisine),
    foodType: String(r.food_type) as DiscoveredRestaurant['foodType'],
    address: String(r.address),
    city: String(r.city),
    state: String(r.state),
    country: String(r.country),
    priceRange: r.price_range ? String(r.price_range) : null,
    avgCostForTwoInr: r.avg_cost_for_two_inr != null ? Number(r.avg_cost_for_two_inr) : null,
    openingHours: r.opening_hours ? String(r.opening_hours) : null,
    phone: r.phone ? String(r.phone) : null,
    website: r.website ? String(r.website) : null,
    verifiedRating: r.verified_rating != null ? Number(r.verified_rating) : null,
    popularDishes: dishes,
    lat: Number(r.lat),
    lng: Number(r.lng),
    distanceKm: r.distance_km != null ? Number(r.distance_km) : null,
    source: String(r.source),
    sourceNote: String(r.source_note),
    themePalette: String(r.theme_palette),
  };
}

function loadSeededRestaurantsForLocation(locationQuery: string, centerLat?: number, centerLng?: number): DiscoveredRestaurant[] {
  const q = normalizeSearchKey(locationQuery);
  const rows = db
    .prepare(`SELECT * FROM restaurants WHERE LOWER(destination_slug) LIKE ? OR LOWER(address) LIKE ?`)
    .all(`%${q}%`, `%${q}%`) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    let dishes: string[] = [];
    try { dishes = JSON.parse(String(r.popular_dishes_json || '[]')); } catch { dishes = []; }
    const cls = classifyEstablishment(
      {
        name: String(r.name),
        cuisine: String(r.cuisine),
        'diet:vegetarian': String(r.food_type).toLowerCase() === 'vegetarian' ? 'only' : String(r.food_type).toLowerCase() === 'both' ? 'yes' : '',
        'diet:meat': String(r.food_type).toLowerCase() === 'non-vegetarian' ? 'yes' : '',
      },
      String(r.destination_slug)
    );
    const rLat = Number(r.lat);
    const rLng = Number(r.lng);
    return {
      id: String(r.id),
      destinationSlug: String(r.destination_slug),
      name: String(r.name),
      primaryGroup: cls.primaryGroup,
      category: String(r.category),
      subcategories: Array.from(new Set([String(r.category), ...cls.subcategories])),
      cuisine: String(r.cuisine),
      foodType: String(r.food_type) as DiscoveredRestaurant['foodType'],
      address: String(r.address),
      city: String(r.destination_slug).charAt(0).toUpperCase() + String(r.destination_slug).slice(1),
      state: '',
      country: 'India',
      priceRange: r.price_range ? String(r.price_range) : null,
      avgCostForTwoInr: r.avg_cost_for_two_inr != null ? Number(r.avg_cost_for_two_inr) : null,
      openingHours: r.opening_hours ? String(r.opening_hours) : null,
      phone: null,
      website: null,
      verifiedRating: r.verified_rating != null ? Number(r.verified_rating) : null,
      popularDishes: dishes,
      lat: rLat,
      lng: rLng,
      distanceKm: centerLat != null && centerLng != null ? haversineKm(centerLat, centerLng, rLat, rLng) : null,
      source: 'TripMate Curated Reference',
      sourceNote: String(r.source_note),
      themePalette: String(r.theme_palette),
    };
  });
}

export async function discoverRestaurants(locationQuery: string, forceRefresh = false): Promise<RestaurantSearchResponse> {
  const key = normalizeSearchKey(locationQuery);
  const cacheRow = db
    .prepare(`SELECT * FROM restaurant_search_cache WHERE search_key = ?`)
    .get(key) as Record<string, unknown> | undefined;

  const cacheSources = String(cacheRow?.source_summary || '');
  const hasLiveProvider = /OpenStreetMap Overpass|Geoapify Places API|Google Places API/.test(cacheSources);
  const cacheTtlMs = hasLiveProvider ? 1000 * 60 * 60 * 12 : 1000 * 30;
  const isFresh =
    cacheRow &&
    !forceRefresh &&
    Date.now() - new Date(String(cacheRow.fetched_at)).getTime() < cacheTtlMs;

  if (isFresh) {
    const cached = db
      .prepare(`SELECT * FROM discovered_restaurants WHERE search_key = ? ORDER BY distance_km ASC`)
      .all(key) as Array<Record<string, unknown>>;
    if (cached.length > 0) {
      return {
        location: {
          query: locationQuery,
          displayName: String(cacheRow.display_name),
          city: String(cacheRow.city),
          state: String(cacheRow.state),
          country: String(cacheRow.country),
          lat: Number(cacheRow.center_lat),
          lng: Number(cacheRow.center_lng),
        },
        sources: String(cacheRow.source_summary).split(' · ').filter(Boolean),
        totalFound: cached.length,
        fromCache: true,
        restaurants: cached.map(mapCachedRow),
      };
    }
  }

  const meta = await resolveLocationMeta(locationQuery);
  if (!meta) {
    const fallback = loadSeededRestaurantsForLocation(locationQuery);
    return {
      location: {
        query: locationQuery,
        displayName: locationQuery,
        city: locationQuery,
        state: '',
        country: '',
        lat: fallback[0]?.lat ?? 13.6288,
        lng: fallback[0]?.lng ?? 79.4192,
      },
      sources: fallback.length ? ['TripMate Curated Reference'] : [],
      totalFound: fallback.length,
      fromCache: false,
      notice: fallback.length
        ? 'Could not reach Nominatim geocoding right now; showing curated local references.'
        : `Could not locate "${locationQuery}". Please try a more specific city or region name.`,
      restaurants: fallback,
    };
  }

  // Query live providers in parallel (never fabricate results)
  const [googleRes, geoRes, osmRes] = await Promise.all([
    fetchFromGooglePlaces(locationQuery, meta.lat, meta.lng, meta),
    fetchFromGeoapify(meta.lat, meta.lng, meta),
    fetchFromOverpass(meta.lat, meta.lng, meta),
  ]);

  const curatedSeed = loadSeededRestaurantsForLocation(meta.city, meta.lat, meta.lng);
  const combined: DiscoveredRestaurant[] = [];
  const seenNames = new Set<string>();
  const sourcesUsed = new Set<string>();

  for (const batch of [googleRes, geoRes, osmRes, curatedSeed]) {
    for (const item of batch) {
      const k = `${item.name.toLowerCase().trim()}|${item.lat.toFixed(3)}`;
      if (seenNames.has(k)) continue;
      seenNames.add(k);
      combined.push(item);
      sourcesUsed.add(item.source);
    }
  }

  const now = new Date().toISOString();
  if (combined.length > 0) {
    db.prepare(`DELETE FROM discovered_restaurants WHERE search_key = ?`).run(key);
    const insertStmt = db.prepare(`
      INSERT OR REPLACE INTO discovered_restaurants (
        id, search_key, name, primary_group, category, subcategories_json,
        cuisine, food_type, address, city, state, country, price_range,
        avg_cost_for_two_inr, opening_hours, phone, website, verified_rating,
        popular_dishes_json, lat, lng, distance_km, source, source_note,
        theme_palette, fetched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const r of combined) {
      insertStmt.run(
        r.id,
        key,
        r.name,
        r.primaryGroup,
        r.category,
        JSON.stringify(r.subcategories),
        r.cuisine,
        r.foodType,
        r.address,
        r.city,
        r.state,
        r.country,
        r.priceRange,
        r.avgCostForTwoInr,
        r.openingHours,
        r.phone,
        r.website,
        r.verifiedRating,
        JSON.stringify(r.popularDishes),
        r.lat,
        r.lng,
        r.distanceKm,
        r.source,
        r.sourceNote,
        r.themePalette,
        now
      );
    }

    db.prepare(`
      INSERT OR REPLACE INTO restaurant_search_cache (
        search_key, query_location, center_lat, center_lng, display_name,
        city, state, country, source_summary, result_count, fetched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      key,
      locationQuery,
      meta.lat,
      meta.lng,
      meta.displayName,
      meta.city,
      meta.state,
      meta.country,
      Array.from(sourcesUsed).join(' · '),
      combined.length,
      now
    );
  }

  return {
    location: { query: locationQuery, ...meta },
    sources: Array.from(sourcesUsed),
    totalFound: combined.length,
    fromCache: false,
    notice:
      combined.length === 0
        ? 'No public restaurant records were returned for this area right now. Try a broader city name or retry in a moment.'
        : !config.googlePlacesApiKey
        ? 'Live names, addresses, and map coordinates are retrieved from OpenStreetMap. Live star ratings and price tiers appear when GOOGLE_PLACES_API_KEY is configured.'
        : undefined,
    restaurants: combined,
  };
}

export function filterAndSortRestaurants(
  list: DiscoveredRestaurant[],
  opts: {
    group?: string;
    category?: string;
    foodType?: string;
    cuisine?: string;
    budget?: string;
    minRating?: number;
    q?: string;
    sort?: string;
  }
): DiscoveredRestaurant[] {
  let out = list.slice();

  if (opts.group && opts.group !== 'all' && opts.group !== 'All') {
    const g = opts.group.toLowerCase();
    out = out.filter((r) => r.primaryGroup.toLowerCase() === g || r.subcategories.some((s) => s.toLowerCase().includes(g)));
  }
  if (opts.category && opts.category !== 'all' && opts.category !== 'All') {
    const c = opts.category.toLowerCase();
    out = out.filter(
      (r) => r.category.toLowerCase().includes(c) || r.subcategories.some((s) => s.toLowerCase().includes(c))
    );
  }
  if (opts.foodType && opts.foodType !== 'all' && opts.foodType !== 'Both') {
    const ft = opts.foodType.toLowerCase();
    out = out.filter((r) => {
      if (ft === 'vegetarian' || ft === 'veg') return r.foodType === 'Vegetarian' || r.foodType === 'Both';
      if (ft === 'non-vegetarian' || ft === 'non-veg') return r.foodType === 'Non-Vegetarian' || r.foodType === 'Both';
      return r.foodType.toLowerCase() === ft;
    });
  }
  if (opts.cuisine && opts.cuisine.trim() && opts.cuisine.toLowerCase() !== 'all') {
    const cu = opts.cuisine.toLowerCase().trim();
    out = out.filter((r) => r.cuisine.toLowerCase().includes(cu) || r.name.toLowerCase().includes(cu));
  }
  if (opts.budget && opts.budget !== 'all') {
    const b = opts.budget.toLowerCase();
    out = out.filter((r) => {
      if (!r.priceRange) return true; // keep unknown prices rather than hiding real places
      if (b === 'budget') return r.priceRange === '₹' || (r.avgCostForTwoInr != null && r.avgCostForTwoInr <= 450);
      if (b === 'moderate') return r.priceRange === '₹₹' || (r.avgCostForTwoInr != null && r.avgCostForTwoInr <= 1000);
      if (b === 'premium') return r.priceRange.length >= 3 || (r.avgCostForTwoInr != null && r.avgCostForTwoInr > 1000);
      return true;
    });
  }
  if (typeof opts.minRating === 'number' && opts.minRating > 0) {
    out = out.filter((r) => r.verifiedRating != null && r.verifiedRating >= opts.minRating!);
  }
  if (opts.q && opts.q.trim()) {
    const needle = opts.q.toLowerCase().trim();
    out = out.filter(
      (r) =>
        r.name.toLowerCase().includes(needle) ||
        r.cuisine.toLowerCase().includes(needle) ||
        r.address.toLowerCase().includes(needle) ||
        r.category.toLowerCase().includes(needle) ||
        r.subcategories.some((s) => s.toLowerCase().includes(needle))
    );
  }

  switch (opts.sort) {
    case 'rating':
      out.sort((a, b) => (b.verifiedRating ?? -1) - (a.verifiedRating ?? -1) || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
      break;
    case 'price_asc':
      out.sort((a, b) => (a.avgCostForTwoInr ?? 99999) - (b.avgCostForTwoInr ?? 99999) || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
      break;
    case 'veg_first':
      out.sort((a, b) => (a.foodType === 'Vegetarian' ? 0 : a.foodType === 'Both' ? 1 : 2) - (b.foodType === 'Vegetarian' ? 0 : b.foodType === 'Both' ? 1 : 2));
      break;
    case 'non_veg_first':
      out.sort((a, b) => (a.foodType === 'Non-Vegetarian' ? 0 : a.foodType === 'Both' ? 1 : 2) - (b.foodType === 'Non-Vegetarian' ? 0 : b.foodType === 'Both' ? 1 : 2));
      break;
    case 'family_first':
      out.sort((a, b) => (a.primaryGroup === 'Family Restaurants' ? 0 : 1) - (b.primaryGroup === 'Family Restaurants' ? 0 : 1));
      break;
    case 'nearest':
    default:
      out.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
      break;
  }

  return out;
}

export function getDiscoveredRestaurantById(id: string): DiscoveredRestaurant | null {
  const row = db.prepare(`SELECT * FROM discovered_restaurants WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (row) return mapCachedRow(row);

  const seed = db.prepare(`SELECT * FROM restaurants WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!seed) return null;
  return loadSeededRestaurantsForLocation(String(seed.destination_slug)).find((r) => r.id === id) || null;
}

export async function runRestaurantDiscoveryAgent(opts: {
  location: string;
  foodPreference?: string;
  budget?: string;
  category?: string;
  language?: 'en' | 'te' | 'hi';
  userNotes?: string;
}) {
  const discovery = await discoverRestaurants(opts.location);
  const candidates = filterAndSortRestaurants(discovery.restaurants, {
    foodType: opts.foodPreference,
    category: opts.category,
    budget: opts.budget,
  }).slice(0, 22);

  if (candidates.length === 0) {
    return {
      location: discovery.location,
      summary: `No verified business records matched your filters in ${opts.location}.`,
      recommendations: [],
      unavailableNotes: ['No matching records were returned by live OpenStreetMap / Places providers for this search.'],
      sources: discovery.sources,
    };
  }

  const langName = opts.language === 'te' ? 'Telugu (తెలుగు)' : opts.language === 'hi' ? 'Hindi (हिन्दी)' : 'English';
  const compactCandidates = candidates.map((c) => ({
    id: c.id,
    name: c.name,
    group: c.primaryGroup,
    category: c.category,
    cuisine: c.cuisine,
    foodType: c.foodType,
    address: c.address,
    distanceKm: c.distanceKm,
    openingHours: c.openingHours || 'unavailable',
    verifiedRating: c.verifiedRating ?? 'unavailable',
    priceRange: c.priceRange || 'unavailable',
    source: c.source,
  }));

  const aiResult = await runGeminiJson<{
    summary: string;
    recommendations: Array<{
      id: string;
      name: string;
      reason: string;
      bestFor: string;
      dataCompletenessNote: string;
    }>;
    unavailableNotes: string[];
  }>({
    systemInstruction:
      `You are the TripMate AI Restaurant Discovery Agent. When a user enters a destination, retrieve genuine restaurants and food establishments from configured real-world data providers. Classify them into vegetarian, non-vegetarian, family restaurants, cafes, street food, traditional restaurants and other relevant categories. Retrieve actual restaurant names, addresses, coordinates and available details. Recommend suitable restaurants according to food preferences, budget, distance and customer requirements. Never invent business names, locations, ratings, prices or operating hours. Clearly identify unavailable information. Select ONLY from the provided verified candidate list using their exact id and name. Respond in ${langName}.`,
    input: JSON.stringify({
      location: opts.location,
      foodPreference: opts.foodPreference || 'Both',
      budget: opts.budget || 'Any',
      category: opts.category || 'All',
      userNotes: opts.userNotes || '',
      candidates: compactCandidates,
    }),
    schema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        recommendations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              reason: { type: 'string' },
              bestFor: { type: 'string' },
              dataCompletenessNote: { type: 'string' },
            },
            required: ['id', 'name', 'reason', 'bestFor', 'dataCompletenessNote'],
          },
        },
        unavailableNotes: { type: 'array', items: { type: 'string' } },
      },
      required: ['summary', 'recommendations', 'unavailableNotes'],
    },
    thinkingLevel: 'low',
  });

  // Strictly retain only recommendations matching real candidate IDs
  const validMap = new Map(candidates.map((c) => [c.id, c]));
  const enriched = aiResult.recommendations
    .filter((rec) => validMap.has(rec.id))
    .map((rec) => ({ ...rec, restaurant: validMap.get(rec.id)! }));

  return {
    location: discovery.location,
    summary: aiResult.summary,
    recommendations: enriched,
    unavailableNotes: aiResult.unavailableNotes,
    sources: discovery.sources,
  };
}
