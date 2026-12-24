import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from './server/config.ts';
import { db, initDatabase } from './server/db.ts';
import { seedDatabase } from './server/seed.ts';
import {
  clearRefreshCookie,
  createRefreshToken,
  hashPassword,
  hashToken,
  optionalAuth,
  parseCookies,
  requireAuth,
  setRefreshCookie,
  signJwt,
  verifyCookieCsrf,
  verifyPassword,
} from './server/security.ts';
import {
  createPlanningRun,
  parseNaturalLanguagePrompt,
  planningEmitter,
  type GeneratedTravelPlan,
} from './server/agents/orchestrator.ts';
import {
  fetchExchangeRate,
  fetchLiveWeather,
  fetchOsrmRoute,
  geocodeLocation,
  getIntegrationsStatus,
} from './server/integrations.ts';
import { runGeminiText } from './server/gemini.ts';
import { streamTripPdf } from './server/pdf.ts';
import {
  RESTAURANT_CATEGORY_TREE,
  autocompleteLocations,
  discoverRestaurants,
  filterAndSortRestaurants,
  getDiscoveredRestaurantById,
  runRestaurantDiscoveryAgent,
} from './server/restaurantDiscovery.ts';
import {
  WORLD_CONTINENT_CATALOG,
  autocompleteGlobalLocations,
  calculateMultiStopRoute,
  compareGlobalLocations,
  discoverNearbyPlaces,
  getOrLoadGlobalLocation,
  getSavedRouteById,
  reverseGeocodeGlobal,
  runGlobalDestinationAgent,
  searchGlobalLocations,
  seedGeoCountries,
  streamLocationGuidePdf,
  type NearbyCategory,
  type RouteMode,
} from './server/globalGeo.ts';

initDatabase();
seedDatabase();
seedGeoCountries();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Helper: parse JSON columns safely
function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatDestination(row: Record<string, unknown>) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    state: row.state,
    country: row.country,
    category: row.category,
    description: row.description,
    bestTime: row.best_time,
    estimatedBudgetInr: row.estimated_budget_inr,
    lat: row.lat,
    lng: row.lng,
    imageUrl: row.image_url || null,
    themePalette: row.theme_palette,
    popularAttractions: parseJson<string[]>(row.popular_attractions_json as string, []),
    cultureNote: row.culture_note,
    shoppingNote: row.shopping_note,
    emergencyNote: row.emergency_note,
    rating: row.rating,
    isInternational: Boolean(row.is_international),
  };
}

function formatPlace(row: Record<string, unknown>) {
  return {
    id: row.id,
    destinationSlug: row.destination_slug,
    name: row.name,
    location: row.location,
    category: row.category,
    description: row.description,
    entryFee: row.entry_fee,
    openingHours: row.opening_hours,
    bestSeason: row.best_season,
    duration: row.duration,
    lat: row.lat,
    lng: row.lng,
    travelTips: row.travel_tips,
    highlights: parseJson<string[]>(row.highlights_json as string, []),
    imageUrl: row.image_url || null,
    themePalette: row.theme_palette,
    familyFriendly: Boolean(row.family_friendly),
    coupleFriendly: Boolean(row.couple_friendly),
    photographySpot: Boolean(row.photography_spot),
  };
}

function formatFood(row: Record<string, unknown>) {
  return {
    id: row.id,
    destinationSlug: row.destination_slug,
    name: row.name,
    category: row.category,
    dietary: row.dietary,
    description: row.description,
    ingredients: parseJson<string[]>(row.ingredients_json as string, []),
    famousLocation: row.famous_location,
    approxPriceInr: row.approx_price_inr,
    restaurants: parseJson<string[]>(row.restaurants_json as string, []),
    imageUrl: row.image_url || null,
    themePalette: row.theme_palette,
  };
}

function formatRestaurant(row: Record<string, unknown>) {
  return {
    id: row.id,
    destinationSlug: row.destination_slug,
    name: row.name,
    category: row.category,
    cuisine: row.cuisine,
    foodType: row.food_type,
    address: row.address,
    priceRange: row.price_range,
    avgCostForTwoInr: row.avg_cost_for_two_inr,
    openingHours: row.opening_hours,
    verifiedRating: row.verified_rating,
    popularDishes: parseJson<string[]>(row.popular_dishes_json as string, []),
    lat: row.lat,
    lng: row.lng,
    sourceNote: row.source_note,
    themePalette: row.theme_palette,
  };
}

function formatTrip(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    origin: row.origin,
    destination: row.destination,
    departureDate: row.departure_date,
    returnDate: row.return_date,
    days: row.days,
    adults: row.adults,
    children: row.children,
    budgetTotal: row.budget_total,
    currency: row.currency,
    travelType: row.travel_type,
    transportPreference: row.transport_preference,
    hotelPreference: row.hotel_preference,
    foodPreference: row.food_preference,
    interests: parseJson<string[]>(row.interests_json as string, []),
    language: row.language,
    plan: parseJson<GeneratedTravelPlan>(row.plan_json as string, {} as GeneratedTravelPlan),
    packingChecklist: parseJson<Array<{ label: string; checked: boolean }>>(row.packing_checklist_json as string, []),
    reminders: parseJson<Array<{ id: string; text: string; date: string; done: boolean }>>(row.reminders_json as string, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ==========================================
// SYSTEM STATUS
// ==========================================
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: config.appName, timestamp: new Date().toISOString() });
});

app.get('/api/v1/system/status', (_req, res) => {
  res.json({
    appName: config.appName,
    environment: config.env,
    integrations: getIntegrationsStatus(),
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// AUTHENTICATION
// ==========================================
const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  password: z.string().min(8).max(128),
  preferredLanguage: z.enum(['en', 'te', 'hi']).optional(),
  preferredCurrency: z.string().trim().min(3).max(3).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

app.post('/api/v1/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name, email, and password (at least 8 characters).' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(parsed.data.password);
  const lang = parsed.data.preferredLanguage || 'en';
  const currency = (parsed.data.preferredCurrency || 'INR').toUpperCase();

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, preferred_language, preferred_currency, created_at, updated_at) VALUES (?, ?, ?, ?, 'traveler', ?, ?, ?, ?)`
  ).run(id, parsed.data.name, email, passwordHash, lang, currency, now, now);
  db.prepare(
    `INSERT INTO user_preferences (user_id, travel_style, hotel_tier, food_preference, interests_json, default_origin, updated_at) VALUES (?, 'Balanced', 'Standard', 'Both', '[]', 'Tirupati', ?)`
  ).run(id, now);

  const accessToken = signJwt({ sub: id, typ: 'access', role: 'traveler' }, config.accessTokenTtlSeconds);
  const refreshToken = createRefreshToken(id);
  setRefreshCookie(res, refreshToken);

  res.status(201).json({
    accessToken,
    user: { id, name: parsed.data.name, email, role: 'traveler', preferredLanguage: lang, preferredCurrency: currency },
  });
});

app.post('/api/v1/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const row = db
    .prepare(`SELECT id, name, email, password_hash, role, preferred_language, preferred_currency FROM users WHERE email = ?`)
    .get(email) as {
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: string;
      preferred_language: string;
      preferred_currency: string;
    } | undefined;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const accessToken = signJwt({ sub: row.id, typ: 'access', role: row.role }, config.accessTokenTtlSeconds);
  const refreshToken = createRefreshToken(row.id);
  setRefreshCookie(res, refreshToken);

  res.json({
    accessToken,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      preferredLanguage: row.preferred_language,
      preferredCurrency: row.preferred_currency,
    },
  });
});

app.post('/api/v1/auth/refresh', (req, res) => {
  if (!verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies.tripmate_rt;
  if (!raw) {
    res.status(401).json({ error: 'No active session.' });
    return;
  }
  const hash = hashToken(raw);
  const tokenRow = db
    .prepare(`SELECT token_hash, user_id, expires_at FROM refresh_tokens WHERE token_hash = ?`)
    .get(hash) as { token_hash: string; user_id: string; expires_at: string } | undefined;

  if (!tokenRow || new Date(tokenRow.expires_at).getTime() < Date.now()) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const user = db
    .prepare(`SELECT id, name, email, role, preferred_language, preferred_currency FROM users WHERE id = ?`)
    .get(tokenRow.user_id) as {
      id: string;
      name: string;
      email: string;
      role: string;
      preferred_language: string;
      preferred_currency: string;
    } | undefined;

  if (!user) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  // Rotate refresh token
  db.prepare(`DELETE FROM refresh_tokens WHERE token_hash = ?`).run(hash);
  const nextRefresh = createRefreshToken(user.id);
  setRefreshCookie(res, nextRefresh);
  const accessToken = signJwt({ sub: user.id, typ: 'access', role: user.role }, config.accessTokenTtlSeconds);

  res.json({
    accessToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      preferredLanguage: user.preferred_language,
      preferredCurrency: user.preferred_currency,
    },
  });
});

app.post('/api/v1/auth/logout', (req, res) => {
  if (verifyCookieCsrf(req)) {
    const cookies = parseCookies(req.headers.cookie);
    const raw = cookies.tripmate_rt;
    if (raw) {
      db.prepare(`DELETE FROM refresh_tokens WHERE token_hash = ?`).run(hashToken(raw));
    }
  }
  clearRefreshCookie(res);
  res.json({ ok: true });
});

app.post('/api/v1/auth/forgot-password', (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const user = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email) as { id: string } | undefined;
  let resetTokenPreview: string | undefined;
  if (user) {
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const now = new Date();
    const expires = new Date(now.getTime() + 30 * 60 * 1000);
    db.prepare(
      `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)`
    ).run(hashToken(rawToken), user.id, expires.toISOString(), now.toISOString());
    if (config.env !== 'production') {
      resetTokenPreview = rawToken;
    }
  }
  res.json({
    message: 'If an account matches that email, a password reset code has been generated.',
    devResetToken: resetTokenPreview,
  });
});

app.post('/api/v1/auth/reset-password', (req, res) => {
  const parsed = z.object({
    token: z.string().trim().min(10),
    newPassword: z.string().min(8).max(128),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid reset token and new password (8+ chars) are required.' });
    return;
  }
  const tokenHash = hashToken(parsed.data.token);
  const row = db
    .prepare(`SELECT token_hash, user_id, expires_at, used FROM password_reset_tokens WHERE token_hash = ?`)
    .get(tokenHash) as { token_hash: string; user_id: string; expires_at: string; used: number } | undefined;

  if (!row || row.used === 1 || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    hashPassword(parsed.data.newPassword),
    new Date().toISOString(),
    row.user_id
  );
  db.prepare(`UPDATE password_reset_tokens SET used = 1 WHERE token_hash = ?`).run(tokenHash);
  db.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?`).run(row.user_id);

  res.json({ message: 'Password updated successfully. Please sign in with your new password.' });
});

// ==========================================
// USERS
// ==========================================
app.get('/api/v1/users/me', requireAuth, (req, res) => {
  const u = req.authUser!;
  const pref = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(u.id) as Record<string, unknown> | undefined;
  res.json({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    preferredLanguage: u.preferred_language,
    preferredCurrency: u.preferred_currency,
    preferences: pref
      ? {
          travelStyle: pref.travel_style,
          hotelTier: pref.hotel_tier,
          foodPreference: pref.food_preference,
          interests: parseJson<string[]>(pref.interests_json as string, []),
          defaultOrigin: pref.default_origin,
        }
      : null,
  });
});

app.put('/api/v1/users/me', requireAuth, (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    preferredLanguage: z.enum(['en', 'te', 'hi']).optional(),
    preferredCurrency: z.string().trim().min(3).max(3).optional(),
    travelStyle: z.string().trim().max(40).optional(),
    hotelTier: z.string().trim().max(40).optional(),
    foodPreference: z.string().trim().max(40).optional(),
    defaultOrigin: z.string().trim().max(80).optional(),
    interests: z.array(z.string().trim().max(40)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.' });
    return;
  }
  const u = req.authUser!;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE users SET name = ?, preferred_language = ?, preferred_currency = ?, updated_at = ? WHERE id = ?`
  ).run(
    parsed.data.name ?? u.name,
    parsed.data.preferredLanguage ?? u.preferred_language,
    (parsed.data.preferredCurrency ?? u.preferred_currency).toUpperCase(),
    now,
    u.id
  );
  if (
    parsed.data.travelStyle ||
    parsed.data.hotelTier ||
    parsed.data.foodPreference ||
    parsed.data.defaultOrigin ||
    parsed.data.interests
  ) {
    const existing = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(u.id) as Record<string, unknown> | undefined;
    db.prepare(`
      INSERT INTO user_preferences (user_id, travel_style, hotel_tier, food_preference, interests_json, default_origin, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        travel_style = excluded.travel_style,
        hotel_tier = excluded.hotel_tier,
        food_preference = excluded.food_preference,
        interests_json = excluded.interests_json,
        default_origin = excluded.default_origin,
        updated_at = excluded.updated_at
    `).run(
      u.id,
      parsed.data.travelStyle ?? (existing?.travel_style as string) ?? 'Balanced',
      parsed.data.hotelTier ?? (existing?.hotel_tier as string) ?? 'Standard',
      parsed.data.foodPreference ?? (existing?.food_preference as string) ?? 'Both',
      JSON.stringify(parsed.data.interests ?? parseJson<string[]>(existing?.interests_json as string, [])),
      parsed.data.defaultOrigin ?? (existing?.default_origin as string) ?? 'Tirupati',
      now
    );
  }
  const updated = db.prepare(`SELECT id, name, email, role, preferred_language, preferred_currency FROM users WHERE id = ?`).get(u.id) as Record<string, unknown>;
  res.json({
    id: updated.id,
    name: updated.name,
    email: updated.email,
    role: updated.role,
    preferredLanguage: updated.preferred_language,
    preferredCurrency: updated.preferred_currency,
  });
});

// ==========================================
// DESTINATIONS, PLACES, FOOD, RESTAURANTS
// ==========================================
app.get('/api/v1/destinations', (req, res) => {
  const category = String(req.query.category || '').trim();
  const sort = String(req.query.sort || 'popular');
  let sql = `SELECT * FROM destinations`;
  const params: string[] = [];
  if (category && category.toLowerCase() !== 'all') {
    sql += ` WHERE LOWER(category) LIKE ? OR (? = 'international' AND is_international = 1)`;
    params.push(`%${category.toLowerCase()}%`, category.toLowerCase());
  }
  if (sort === 'budget_asc') sql += ` ORDER BY estimated_budget_inr ASC`;
  else if (sort === 'budget_desc') sql += ` ORDER BY estimated_budget_inr DESC`;
  else if (sort === 'name') sql += ` ORDER BY name ASC`;
  else sql += ` ORDER BY rating DESC, name ASC`;

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json(rows.map(formatDestination));
});

app.get('/api/v1/destinations/search', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    const rows = db.prepare(`SELECT * FROM destinations ORDER BY rating DESC`).all() as Array<Record<string, unknown>>;
    res.json(rows.map(formatDestination));
    return;
  }
  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT * FROM destinations WHERE LOWER(name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(state) LIKE ? OR LOWER(country) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ? ORDER BY rating DESC`
    )
    .all(like, like, like, like, like, like) as Array<Record<string, unknown>>;
  res.json(rows.map(formatDestination));
});

app.get('/api/v1/destinations/:slug', (req, res) => {
  const slug = req.params.slug.toLowerCase();
  const row = db.prepare(`SELECT * FROM destinations WHERE slug = ?`).get(slug) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Destination not found.' });
    return;
  }
  const places = db.prepare(`SELECT * FROM tourist_places WHERE destination_slug = ?`).all(slug) as Array<Record<string, unknown>>;
  const foods = db.prepare(`SELECT * FROM food_items WHERE destination_slug = ?`).all(slug) as Array<Record<string, unknown>>;
  const rests = db.prepare(`SELECT * FROM restaurants WHERE destination_slug = ?`).all(slug) as Array<Record<string, unknown>>;
  res.json({
    destination: formatDestination(row),
    places: places.map(formatPlace),
    foods: foods.map(formatFood),
    restaurants: rests.map(formatRestaurant),
  });
});

app.get('/api/v1/places', (req, res) => {
  const dest = String(req.query.destination || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim().toLowerCase();
  const q = String(req.query.q || '').trim().toLowerCase();
  const clauses: string[] = [];
  const params: string[] = [];
  if (dest && dest !== 'all') {
    clauses.push(`destination_slug = ?`);
    params.push(dest);
  }
  if (category && category !== 'all') {
    clauses.push(`LOWER(category) LIKE ?`);
    params.push(`%${category}%`);
  }
  if (q) {
    clauses.push(`(LOWER(name) LIKE ? OR LOWER(location) LIKE ? OR LOWER(description) LIKE ?)`);
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM tourist_places ${where} ORDER BY name ASC`).all(...params) as Array<Record<string, unknown>>;
  res.json(rows.map(formatPlace));
});

app.get('/api/v1/places/nearby', async (req, res) => {
  const q = String(req.query.location || '').trim().toLowerCase();
  const destRows = db.prepare(`SELECT * FROM tourist_places WHERE destination_slug LIKE ? OR LOWER(location) LIKE ?`).all(`%${q}%`, `%${q}%`) as Array<Record<string, unknown>>;
  if (destRows.length) {
    res.json(destRows.map(formatPlace));
    return;
  }
  const geo = q ? await geocodeLocation(q) : null;
  if (!geo) {
    res.json([]);
    return;
  }
  const all = db.prepare(`SELECT * FROM tourist_places`).all() as Array<Record<string, unknown>>;
  const ranked = all
    .map((p) => {
      const d = Math.hypot(Number(p.lat) - geo.lat, Number(p.lng) - geo.lng);
      return { p, d };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, 6)
    .map((x) => formatPlace(x.p));
  res.json(ranked);
});

app.get('/api/v1/food', (req, res) => {
  const dest = String(req.query.destination || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim().toLowerCase();
  const dietary = String(req.query.dietary || '').trim().toLowerCase();
  const clauses: string[] = [];
  const params: string[] = [];
  if (dest && dest !== 'all') {
    clauses.push(`destination_slug = ?`);
    params.push(dest);
  }
  if (category && category !== 'all') {
    clauses.push(`LOWER(category) LIKE ?`);
    params.push(`%${category}%`);
  }
  if (dietary && dietary !== 'all') {
    clauses.push(`LOWER(dietary) = ?`);
    params.push(dietary);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM food_items ${where} ORDER BY name ASC`).all(...params) as Array<Record<string, unknown>>;
  res.json(rows.map(formatFood));
});

app.get('/api/v1/food/search', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const like = `%${q}%`;
  const rows = q
    ? (db.prepare(`SELECT * FROM food_items WHERE LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(destination_slug) LIKE ? OR LOWER(famous_location) LIKE ?`).all(like, like, like, like) as Array<Record<string, unknown>>)
    : (db.prepare(`SELECT * FROM food_items ORDER BY name ASC`).all() as Array<Record<string, unknown>>);
  res.json(rows.map(formatFood));
});

app.get('/api/v1/restaurants', (req, res) => {
  const dest = String(req.query.destination || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim().toLowerCase();
  const foodType = String(req.query.foodType || '').trim().toLowerCase();
  const q = String(req.query.q || '').trim().toLowerCase();
  const clauses: string[] = [];
  const params: string[] = [];
  if (dest && dest !== 'all') {
    clauses.push(`destination_slug = ?`);
    params.push(dest);
  }
  if (category && category !== 'all') {
    clauses.push(`LOWER(category) LIKE ?`);
    params.push(`%${category}%`);
  }
  if (foodType && foodType !== 'all') {
    clauses.push(`(LOWER(food_type) = ? OR LOWER(food_type) = 'both')`);
    params.push(foodType);
  }
  if (q) {
    clauses.push(`(LOWER(name) LIKE ? OR LOWER(cuisine) LIKE ? OR LOWER(address) LIKE ?)`);
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM restaurants ${where} ORDER BY avg_cost_for_two_inr ASC`).all(...params) as Array<Record<string, unknown>>;
  res.json(rows.map(formatRestaurant));
});

app.get('/api/v1/restaurants/categories', (_req, res) => {
  res.json({
    groups: Object.keys(RESTAURANT_CATEGORY_TREE),
    categories: RESTAURANT_CATEGORY_TREE,
  });
});

app.get('/api/v1/restaurants/autocomplete', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const suggestions = await autocompleteLocations(q);
  res.json(suggestions);
});

app.get('/api/v1/restaurants/search', async (req, res) => {
  const location = String(req.query.location || '').trim();
  if (!location) {
    res.status(400).json({ error: 'Please provide a city or destination name.' });
    return;
  }
  const forceRefresh = req.query.refresh === 'true';
  const discovery = await discoverRestaurants(location, forceRefresh);
  const filtered = filterAndSortRestaurants(discovery.restaurants, {
    group: String(req.query.group || 'all'),
    category: String(req.query.category || 'all'),
    foodType: String(req.query.foodType || 'all'),
    cuisine: String(req.query.cuisine || ''),
    budget: String(req.query.budget || 'all'),
    minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
    q: String(req.query.q || ''),
    sort: String(req.query.sort || 'nearest'),
  });
  res.json({
    ...discovery,
    filteredCount: filtered.length,
    restaurants: filtered,
  });
});

app.get('/api/v1/restaurants/vegetarian', async (req, res) => {
  const location = String(req.query.location || 'Tirupati').trim();
  const discovery = await discoverRestaurants(location);
  const filtered = filterAndSortRestaurants(discovery.restaurants, {
    foodType: 'Vegetarian',
    category: String(req.query.category || 'all'),
    sort: String(req.query.sort || 'nearest'),
  });
  res.json({ ...discovery, filteredCount: filtered.length, restaurants: filtered });
});

app.get('/api/v1/restaurants/non-vegetarian', async (req, res) => {
  const location = String(req.query.location || 'Hyderabad').trim();
  const discovery = await discoverRestaurants(location);
  const filtered = filterAndSortRestaurants(discovery.restaurants, {
    foodType: 'Non-Vegetarian',
    category: String(req.query.category || 'all'),
    sort: String(req.query.sort || 'nearest'),
  });
  res.json({ ...discovery, filteredCount: filtered.length, restaurants: filtered });
});

app.get('/api/v1/restaurants/family', async (req, res) => {
  const location = String(req.query.location || 'Chennai').trim();
  const discovery = await discoverRestaurants(location);
  const filtered = filterAndSortRestaurants(discovery.restaurants, {
    group: 'Family Restaurants',
    category: String(req.query.category || 'all'),
    sort: String(req.query.sort || 'nearest'),
  });
  res.json({ ...discovery, filteredCount: filtered.length, restaurants: filtered });
});

app.get('/api/v1/restaurants/nearby', async (req, res) => {
  const q = String(req.query.location || '').trim();
  if (q) {
    const discovery = await discoverRestaurants(q);
    res.json(discovery.restaurants.slice(0, 30));
    return;
  }
  const direct = db.prepare(`SELECT * FROM restaurants LIMIT 12`).all() as Array<Record<string, unknown>>;
  res.json(direct.map(formatRestaurant));
});

app.post('/api/v1/restaurants/recommend', async (req, res) => {
  const schema = z.object({
    location: z.string().trim().min(2).max(120),
    foodPreference: z.string().trim().max(40).optional(),
    budget: z.string().trim().max(40).optional(),
    category: z.string().trim().max(80).optional(),
    language: z.enum(['en', 'te', 'hi']).optional(),
    userNotes: z.string().trim().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please specify a valid city or destination.' });
    return;
  }
  try {
    const result = await runRestaurantDiscoveryAgent(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Restaurant recommendation agent is temporarily unavailable.',
    });
  }
});

app.get('/api/v1/restaurants/:restaurantId', (req, res) => {
  const found = getDiscoveredRestaurantById(req.params.restaurantId);
  if (!found) {
    res.status(404).json({ error: 'Restaurant not found.' });
    return;
  }
  res.json(found);
});

// ==========================================
// WEATHER, ROUTING & CURRENCY
// ==========================================
app.get('/api/v1/weather/current', async (req, res) => {
  const location = String(req.query.location || 'Kerala').trim();
  const lat = req.query.lat ? Number(req.query.lat) : undefined;
  const lng = req.query.lng ? Number(req.query.lng) : undefined;
  const data = await fetchLiveWeather(location, Number.isFinite(lat) ? lat : undefined, Number.isFinite(lng) ? lng : undefined);
  res.json(data);
});

app.get('/api/v1/weather/forecast', async (req, res) => {
  const location = String(req.query.location || 'Kerala').trim();
  const data = await fetchLiveWeather(location);
  res.json({ location: data.location, source: data.source, forecast: data.forecast, available: data.available });
});

app.get('/api/v1/route', async (req, res) => {
  const fromStr = String(req.query.from || '').trim();
  const toStr = String(req.query.to || '').trim();
  if (!fromStr || !toStr) {
    res.status(400).json({ error: 'Both origin and destination are required.' });
    return;
  }
  const [fromGeo, toGeo] = await Promise.all([geocodeLocation(fromStr), geocodeLocation(toStr)]);
  if (!fromGeo || !toGeo) {
    res.status(404).json({ error: 'Could not resolve coordinates for the requested route.' });
    return;
  }
  const route = await fetchOsrmRoute(fromGeo, toGeo);
  res.json({ origin: fromGeo, destination: toGeo, route });
});

app.get('/api/v1/currency/convert', async (req, res) => {
  const from = String(req.query.from || 'INR');
  const to = String(req.query.to || 'USD');
  const amount = Number(req.query.amount || 1);
  if (!Number.isFinite(amount) || amount < 0) {
    res.status(400).json({ error: 'Invalid amount.' });
    return;
  }
  const { rate, source } = await fetchExchangeRate(from, to);
  res.json({ from: from.toUpperCase(), to: to.toUpperCase(), amount, rate, converted: Number((amount * rate).toFixed(2)), source });
});

// ==========================================
// AI NATURAL-LANGUAGE PARSER & MULTI-AGENT PLANNING + SSE
// ==========================================
app.post('/api/v1/planning/parse', async (req, res) => {
  const parsed = z.object({
    prompt: z.string().trim().min(5).max(1000),
    language: z.enum(['en', 'te', 'hi']).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a short travel request to analyse.' });
    return;
  }
  try {
    const extracted = await parseNaturalLanguagePrompt(parsed.data.prompt, parsed.data.language || 'en');
    res.json(extracted);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to parse travel request.' });
  }
});

const planningInputSchema = z.object({
  origin: z.string().trim().min(2).max(100),
  destination: z.string().trim().min(2).max(100),
  departureDate: z.string().trim().min(4).max(30),
  returnDate: z.string().trim().min(4).max(30),
  adults: z.number().int().min(1).max(20).default(2),
  children: z.number().int().min(0).max(20).default(0),
  budget: z.number().positive().max(100000000),
  currency: z.string().trim().min(3).max(3).default('INR'),
  travelType: z.string().trim().max(50).default('Leisure'),
  transportPreference: z.string().trim().max(60).default('Train / Flight'),
  hotelPreference: z.string().trim().max(40).default('Standard'),
  foodPreference: z.string().trim().max(40).default('Both'),
  interests: z.array(z.string().trim().max(40)).default([]),
  language: z.enum(['en', 'te', 'hi']).default('en'),
  notes: z.string().trim().max(600).optional(),
});

app.post('/api/v1/planning/generate', optionalAuth, (req, res) => {
  const parsed = planningInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please verify your trip inputs (origin, destination, dates, travelers, and budget).' });
    return;
  }
  const planningId = createPlanningRun(
    { ...parsed.data, currency: parsed.data.currency.toUpperCase() },
    req.authUser?.id
  );
  res.status(202).json({ planningId, status: 'running' });
});

app.get('/api/v1/planning/:planningId', (req, res) => {
  const row = db.prepare(`SELECT * FROM planning_runs WHERE id = ?`).get(req.params.planningId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Planning run not found.' });
    return;
  }
  res.json({
    planningId: row.id,
    status: row.status,
    agents: parseJson(row.agents_json as string, []),
    result: row.result_json ? parseJson(row.result_json as string, null) : null,
    errorMessage: row.error_message,
    updatedAt: row.updated_at,
  });
});

app.get('/api/v1/planning/:planningId/events', (req, res) => {
  const planningId = req.params.planningId;
  const row = db.prepare(`SELECT * FROM planning_runs WHERE id = ?`).get(planningId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Planning run not found.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const initialPayload = {
    planningId: row.id,
    status: row.status,
    agents: parseJson(row.agents_json as string, []),
    result: row.result_json ? parseJson(row.result_json as string, null) : null,
    errorMessage: row.error_message,
    updatedAt: row.updated_at,
  };
  res.write(`data: ${JSON.stringify(initialPayload)}\n\n`);

  if (row.status === 'completed' || row.status === 'failed') {
    res.end();
    return;
  }

  const onUpdate = (payload: { status: string }) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
    if (payload.status === 'completed' || payload.status === 'failed') {
      cleanup();
      res.end();
    }
  };

  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 15000);

  const cleanup = () => {
    clearInterval(heartbeat);
    planningEmitter.off(`run:${planningId}`, onUpdate);
  };

  planningEmitter.on(`run:${planningId}`, onUpdate);
  req.on('close', cleanup);
});

// ==========================================
// TRIPS CRUD & PDF EXPORT (PROTECTED)
// ==========================================
app.get('/api/v1/trips', requireAuth, (req, res) => {
  const rows = db
    .prepare(`SELECT * FROM trips WHERE user_id = ? ORDER BY updated_at DESC`)
    .all(req.authUser!.id) as Array<Record<string, unknown>>;
  res.json(rows.map(formatTrip));
});

app.post('/api/v1/trips', requireAuth, (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(2).max(160),
    origin: z.string().trim().min(2).max(100),
    destination: z.string().trim().min(2).max(100),
    departureDate: z.string().trim().min(4).max(30),
    returnDate: z.string().trim().min(4).max(30),
    days: z.number().int().min(1).max(30),
    adults: z.number().int().min(1).max(20).default(2),
    children: z.number().int().min(0).max(20).default(0),
    budgetTotal: z.number().nonnegative(),
    currency: z.string().trim().min(3).max(3).default('INR'),
    travelType: z.string().trim().max(50).default('Leisure'),
    transportPreference: z.string().trim().max(60).default('Train / Flight'),
    hotelPreference: z.string().trim().max(40).default('Standard'),
    foodPreference: z.string().trim().max(40).default('Both'),
    interests: z.array(z.string()).default([]),
    language: z.enum(['en', 'te', 'hi']).default('en'),
    plan: z.record(z.string(), z.unknown()),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid trip data.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const planObj = parsed.data.plan as unknown as GeneratedTravelPlan;
  const packing = (planObj.packingList || []).map((label) => ({ label, checked: false }));

  db.prepare(`
    INSERT INTO trips (
      id, user_id, title, origin, destination, departure_date, return_date, days,
      adults, children, budget_total, currency, travel_type, transport_preference,
      hotel_preference, food_preference, interests_json, language, plan_json,
      packing_checklist_json, reminders_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)
  `).run(
    id, req.authUser!.id, parsed.data.title, parsed.data.origin, parsed.data.destination,
    parsed.data.departureDate, parsed.data.returnDate, parsed.data.days,
    parsed.data.adults, parsed.data.children, parsed.data.budgetTotal,
    parsed.data.currency.toUpperCase(), parsed.data.travelType,
    parsed.data.transportPreference, parsed.data.hotelPreference,
    parsed.data.foodPreference, JSON.stringify(parsed.data.interests),
    parsed.data.language, JSON.stringify(planObj), JSON.stringify(packing),
    now, now
  );

  const created = db.prepare(`SELECT * FROM trips WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(formatTrip(created));
});

app.get('/api/v1/trips/:tripId', requireAuth, (req, res) => {
  const row = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  res.json(formatTrip(row));
});

app.put('/api/v1/trips/:tripId', requireAuth, (req, res) => {
  const row = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim() : String(row.title);
  const budgetTotal = typeof req.body.budgetTotal === 'number' && req.body.budgetTotal >= 0 ? req.body.budgetTotal : Number(row.budget_total);
  const packing = Array.isArray(req.body.packingChecklist) ? JSON.stringify(req.body.packingChecklist) : String(row.packing_checklist_json);
  const reminders = Array.isArray(req.body.reminders) ? JSON.stringify(req.body.reminders) : String(row.reminders_json);
  const planJson = req.body.plan ? JSON.stringify(req.body.plan) : String(row.plan_json);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE trips SET title = ?, budget_total = ?, packing_checklist_json = ?, reminders_json = ?, plan_json = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(title, budgetTotal, packing, reminders, planJson, now, req.params.tripId, req.authUser!.id);

  const updated = db.prepare(`SELECT * FROM trips WHERE id = ?`).get(req.params.tripId) as Record<string, unknown>;
  res.json(formatTrip(updated));
});

app.delete('/api/v1/trips/:tripId', requireAuth, (req, res) => {
  const result = db.prepare(`DELETE FROM trips WHERE id = ? AND user_id = ?`).run(req.params.tripId, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/v1/trips/:tripId/duplicate', requireAuth, (req, res) => {
  const row = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO trips (
      id, user_id, title, origin, destination, departure_date, return_date, days,
      adults, children, budget_total, currency, travel_type, transport_preference,
      hotel_preference, food_preference, interests_json, language, plan_json,
      packing_checklist_json, reminders_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, String(row.user_id), `${String(row.title)} (Copy)`, String(row.origin), String(row.destination),
    String(row.departure_date), String(row.return_date), Number(row.days), Number(row.adults), Number(row.children),
    Number(row.budget_total), String(row.currency), String(row.travel_type), String(row.transport_preference),
    String(row.hotel_preference), String(row.food_preference), String(row.interests_json), String(row.language),
    String(row.plan_json), String(row.packing_checklist_json), String(row.reminders_json), now, now
  );
  const created = db.prepare(`SELECT * FROM trips WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(formatTrip(created));
});

app.post('/api/v1/trips/:tripId/regenerate', requireAuth, (req, res) => {
  const row = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  const planningId = createPlanningRun(
    {
      origin: String(row.origin),
      destination: String(row.destination),
      departureDate: String(row.departure_date),
      returnDate: String(row.return_date),
      adults: Number(row.adults),
      children: Number(row.children),
      budget: Number(req.body.budget ?? row.budget_total),
      currency: String(row.currency),
      travelType: String(row.travel_type),
      transportPreference: String(row.transport_preference),
      hotelPreference: String(row.hotel_preference),
      foodPreference: String(row.food_preference),
      interests: parseJson<string[]>(row.interests_json as string, []),
      language: (req.body.language || row.language || 'en') as 'en' | 'te' | 'hi',
    },
    req.authUser!.id
  );
  res.status(202).json({ planningId, status: 'running' });
});

app.get('/api/v1/trips/:tripId/pdf', requireAuth, (req, res) => {
  const row = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  streamTripPdf(res, {
    title: String(row.title),
    origin: String(row.origin),
    destination: String(row.destination),
    departure_date: String(row.departure_date),
    return_date: String(row.return_date),
    days: Number(row.days),
    adults: Number(row.adults),
    children: Number(row.children),
    budget_total: Number(row.budget_total),
    currency: String(row.currency),
    plan: parseJson<GeneratedTravelPlan>(row.plan_json as string, {} as GeneratedTravelPlan),
  }, 'itinerary');
});

app.get('/api/v1/trips/:tripId/budget-pdf', requireAuth, (req, res) => {
  const row = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  streamTripPdf(res, {
    title: String(row.title),
    origin: String(row.origin),
    destination: String(row.destination),
    departure_date: String(row.departure_date),
    return_date: String(row.return_date),
    days: Number(row.days),
    adults: Number(row.adults),
    children: Number(row.children),
    budget_total: Number(row.budget_total),
    currency: String(row.currency),
    plan: parseJson<GeneratedTravelPlan>(row.plan_json as string, {} as GeneratedTravelPlan),
  }, 'budget');
});

// ==========================================
// BUDGET & EXPENSES
// ==========================================
app.post('/api/v1/budget/calculate', (req, res) => {
  const schema = z.object({
    totalBudget: z.number().positive(),
    days: z.number().int().min(1).max(30),
    travelers: z.number().int().min(1).max(40),
    currency: z.string().trim().min(3).max(3).default('INR'),
    style: z.enum(['Budget', 'Standard', 'Premium']).default('Standard'),
    items: z
      .object({
        transportation: z.number().nonnegative().optional(),
        accommodation: z.number().nonnegative().optional(),
        food: z.number().nonnegative().optional(),
        sightseeing: z.number().nonnegative().optional(),
        localTravel: z.number().nonnegative().optional(),
        shopping: z.number().nonnegative().optional(),
        emergency: z.number().nonnegative().optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid budget parameters.' });
    return;
  }
  const { totalBudget, days, travelers, currency, style, items } = parsed.data;
  const split = style === 'Budget'
    ? { transportation: 0.2, accommodation: 0.26, food: 0.2, sightseeing: 0.1, localTravel: 0.1, shopping: 0.06, emergency: 0.08 }
    : style === 'Premium'
    ? { transportation: 0.24, accommodation: 0.36, food: 0.16, sightseeing: 0.08, localTravel: 0.06, shopping: 0.05, emergency: 0.05 }
    : { transportation: 0.22, accommodation: 0.3, food: 0.18, sightseeing: 0.1, localTravel: 0.08, shopping: 0.06, emergency: 0.06 };

  const cats = [
    { key: 'transportation', name: 'Transportation', amount: Math.round(items?.transportation ?? totalBudget * split.transportation) },
    { key: 'accommodation', name: 'Accommodation', amount: Math.round(items?.accommodation ?? totalBudget * split.accommodation) },
    { key: 'food', name: 'Food & Dining', amount: Math.round(items?.food ?? totalBudget * split.food) },
    { key: 'sightseeing', name: 'Sightseeing', amount: Math.round(items?.sightseeing ?? totalBudget * split.sightseeing) },
    { key: 'localTravel', name: 'Local Travel', amount: Math.round(items?.localTravel ?? totalBudget * split.localTravel) },
    { key: 'shopping', name: 'Shopping', amount: Math.round(items?.shopping ?? totalBudget * split.shopping) },
    { key: 'emergency', name: 'Emergency Buffer', amount: Math.round(items?.emergency ?? totalBudget * split.emergency) },
  ];
  const totalEstimated = cats.reduce((s, c) => s + c.amount, 0);
  const remaining = Math.round(totalBudget - totalEstimated);
  res.json({
    currency: currency.toUpperCase(),
    totalBudget,
    totalEstimated,
    remaining,
    dailyAverage: Math.round(totalEstimated / days),
    perPerson: Math.round(totalEstimated / travelers),
    overBudget: totalEstimated > totalBudget,
    warning: totalEstimated > totalBudget
      ? `Estimated costs exceed your budget by ${currency.toUpperCase()} ${Math.abs(remaining).toLocaleString()}.`
      : null,
    categories: cats,
  });
});

app.get('/api/v1/budget/:tripId', requireAuth, (req, res) => {
  const trip = db
    .prepare(`SELECT * FROM trips WHERE id = ? AND user_id = ?`)
    .get(req.params.tripId, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!trip) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  const expenses = db
    .prepare(`SELECT * FROM expenses WHERE trip_id = ? AND user_id = ? ORDER BY spent_date DESC`)
    .all(req.params.tripId, req.authUser!.id) as Array<Record<string, unknown>>;
  const spentTotal = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  res.json({
    tripId: trip.id,
    budgetTotal: trip.budget_total,
    currency: trip.currency,
    spentTotal,
    remaining: Number(trip.budget_total) - spentTotal,
    planBudget: parseJson<GeneratedTravelPlan>(trip.plan_json as string, {} as GeneratedTravelPlan).budget || null,
    expenses,
  });
});

app.post('/api/v1/budget/:tripId/expenses', requireAuth, (req, res) => {
  const trip = db.prepare(`SELECT id, currency FROM trips WHERE id = ? AND user_id = ?`).get(req.params.tripId, req.authUser!.id) as { id: string; currency: string } | undefined;
  if (!trip) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  const schema = z.object({
    category: z.string().trim().min(2).max(50),
    title: z.string().trim().min(2).max(120),
    amount: z.number().positive(),
    spentDate: z.string().trim().min(4).max(30),
    notes: z.string().trim().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid expense details.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO expenses (id, trip_id, user_id, category, title, amount, currency, spent_date, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, trip.id, req.authUser!.id, parsed.data.category, parsed.data.title, parsed.data.amount, trip.currency, parsed.data.spentDate, parsed.data.notes || '', now);
  res.status(201).json({ id, ...parsed.data, currency: trip.currency, created_at: now });
});

// ==========================================
// FAVOURITES (PROTECTED)
// ==========================================
app.get('/api/v1/favourites', requireAuth, (req, res) => {
  const rows = db
    .prepare(`SELECT * FROM favourites WHERE user_id = ? ORDER BY created_at DESC`)
    .all(req.authUser!.id) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      itemType: r.item_type,
      itemId: r.item_id,
      title: r.title,
      subtitle: r.subtitle,
      destinationSlug: r.destination_slug,
      metadata: parseJson(r.metadata_json as string, {}),
      createdAt: r.created_at,
    }))
  );
});

app.post('/api/v1/favourites', requireAuth, (req, res) => {
  const schema = z.object({
    itemType: z.enum(['destination', 'place', 'food', 'restaurant', 'global_location', 'hotel']),
    itemId: z.string().trim().min(1).max(120),
    title: z.string().trim().min(1).max(140),
    subtitle: z.string().trim().max(200).optional(),
    destinationSlug: z.string().trim().max(80).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid favourite payload.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO favourites (id, user_id, item_type, item_id, title, subtitle, destination_slug, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, item_type, item_id) DO NOTHING
  `).run(
    id, req.authUser!.id, parsed.data.itemType, parsed.data.itemId,
    parsed.data.title, parsed.data.subtitle || '', parsed.data.destinationSlug || '',
    JSON.stringify(parsed.data.metadata || {}), now
  );
  const saved = db
    .prepare(`SELECT * FROM favourites WHERE user_id = ? AND item_type = ? AND item_id = ?`)
    .get(req.authUser!.id, parsed.data.itemType, parsed.data.itemId) as Record<string, unknown>;
  res.status(201).json({
    id: saved.id,
    itemType: saved.item_type,
    itemId: saved.item_id,
    title: saved.title,
    subtitle: saved.subtitle,
    destinationSlug: saved.destination_slug,
    createdAt: saved.created_at,
  });
});

app.delete('/api/v1/favourites/:favouriteId', requireAuth, (req, res) => {
  const result = db.prepare(`DELETE FROM favourites WHERE id = ? AND user_id = ?`).run(req.params.favouriteId, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Favourite not found.' });
    return;
  }
  res.json({ ok: true });
});

// ==========================================
// AI TRAVEL CHATBOT
// ==========================================
app.post('/api/v1/chat', async (req, res) => {
  const schema = z.object({
    message: z.string().trim().min(1).max(1200),
    language: z.enum(['en', 'te', 'hi']).default('en'),
    destination: z.string().trim().max(100).optional(),
    tripContext: z.string().trim().max(2000).optional(),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1200) })).max(10).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }
  const langName = parsed.data.language === 'te' ? 'Telugu (తెలుగు)' : parsed.data.language === 'hi' ? 'Hindi (हिन्दी)' : 'English';
  const contextLines = [
    parsed.data.destination ? `Selected destination: ${parsed.data.destination}` : '',
    parsed.data.tripContext ? `Current trip summary: ${parsed.data.tripContext}` : '',
    parsed.data.history?.length
      ? `Recent conversation:\n${parsed.data.history.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n')}`
      : '',
    `User question: ${parsed.data.message}`,
  ].filter(Boolean).join('\n\n');

  try {
    const reply = await runGeminiText({
      systemInstruction: `You are TripMate Assistant, a helpful, concise, honest AI travel advisor. Respond in ${langName}. Give practical suggestions on tourist places, authentic local food, budget savings, packing, and itinerary adjustments. Never fabricate live ticket prices, guaranteed hotel availability, or unverified star ratings. Keep replies cleanly formatted and easy to read.`,
      input: contextLines,
      thinkingLevel: 'minimal',
    });
    res.json({ reply, language: parsed.data.language });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Assistant is temporarily unavailable.' });
  }
});

// ==========================================
// CONTACT FORM
// ==========================================
app.post('/api/v1/contact', (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(150),
    subject: z.string().trim().min(3).max(160),
    message: z.string().trim().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all fields (message must be at least 10 characters).' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO contact_messages (id, name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    id, parsed.data.name, parsed.data.email, parsed.data.subject, parsed.data.message, now
  );
  res.status(201).json({ id, message: 'Thank you for reaching out. Your message has been saved.' });
});

// ==========================================
// GLOBAL DESTINATION EXPLORER & GEO MAP API
// ==========================================
app.get('/api/v1/locations/continents', (_req, res) => {
  const continents: Record<string, typeof WORLD_CONTINENT_CATALOG> = {};
  for (const country of WORLD_CONTINENT_CATALOG) {
    if (!continents[country.continent]) continents[country.continent] = [];
    continents[country.continent].push(country);
  }
  res.json({
    continents: Object.entries(continents).map(([name, countries]) => ({
      name,
      countryCount: countries.length,
      countries,
    })),
    totalCountries: WORLD_CONTINENT_CATALOG.length,
  });
});

app.get('/api/v1/locations/autocomplete', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    res.json({ suggestions: [] });
    return;
  }
  const suggestions = await autocompleteGlobalLocations(q);
  res.json({ suggestions });
});

app.get('/api/v1/locations/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const limit = Math.min(Math.max(Number(req.query.limit || 10), 1), 15);
  if (!q) {
    res.status(400).json({ error: 'Query parameter "q" is required.' });
    return;
  }
  const locations = await searchGlobalLocations(q, limit);
  res.json({ query: q, total: locations.length, locations });
});

app.get('/api/v1/locations/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.status(400).json({ error: 'Query parameter "q" is required.' });
    return;
  }
  const matches = await searchGlobalLocations(q, 3);
  if (!matches.length) {
    res.status(404).json({ error: `Could not geocode "${q}".` });
    return;
  }
  res.json({ location: matches[0], alternatives: matches.slice(1) });
});

app.get('/api/v1/locations/reverse-geocode', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid lat (-90..90) and lng (-180..180) are required.' });
    return;
  }
  const location = await reverseGeocodeGlobal(lat, lng);
  if (!location) {
    res.status(404).json({ error: 'Could not reverse-geocode these coordinates.' });
    return;
  }
  res.json({ location });
});

app.get('/api/v1/locations/nearby', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid lat and lng are required.' });
    return;
  }
  const radiusKm = Number(req.query.radiusKm || req.query.radius || 10);
  const catParam = String(req.query.categories || req.query.category || 'all').trim();
  const categories = catParam.split(',').map((c) => c.trim()).filter(Boolean) as NearbyCategory[];
  const refresh = String(req.query.refresh || '') === 'true';
  const result = await discoverNearbyPlaces({ lat, lng, radiusKm, categories, forceRefresh: refresh });
  res.json(result);
});

const routeStopSchema = z.object({
  name: z.string().trim().min(1).max(160),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

app.post('/api/v1/locations/routes/calculate', optionalAuth, async (req, res) => {
  const schema = z.object({
    origin: routeStopSchema,
    destination: routeStopSchema,
    waypoints: z.array(routeStopSchema).max(6).optional(),
    mode: z.enum(['driving', 'walking', 'cycling']).default('driving'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid origin and destination locations.' });
    return;
  }
  try {
    const route = await calculateMultiStopRoute({
      origin: parsed.data.origin,
      destination: parsed.data.destination,
      waypoints: parsed.data.waypoints,
      mode: parsed.data.mode as RouteMode,
      userId: req.authUser?.id || null,
    });
    res.json({ route });
  } catch (err) {
    res.status(422).json({ error: err instanceof Error ? err.message : 'Unable to calculate route.' });
  }
});

app.get('/api/v1/locations/routes/:routeId', (req, res) => {
  const route = getSavedRouteById(String(req.params.routeId));
  if (!route) {
    res.status(404).json({ error: 'Saved route not found.' });
    return;
  }
  res.json({ route });
});

app.post('/api/v1/locations/compare', async (req, res) => {
  const schema = z.object({
    locationA: z.string().trim().min(2).max(140),
    locationB: z.string().trim().min(2).max(140),
    preferredCurrency: z.string().trim().min(3).max(3).default('INR'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide two valid destination names to compare.' });
    return;
  }
  try {
    const comparison = await compareGlobalLocations(
      parsed.data.locationA,
      parsed.data.locationB,
      parsed.data.preferredCurrency
    );
    res.json(comparison);
  } catch (err) {
    res.status(422).json({ error: err instanceof Error ? err.message : 'Comparison failed.' });
  }
});

app.post('/api/v1/locations/recommend', async (req, res) => {
  const schema = z.object({
    locationId: z.string().trim().max(120).optional(),
    locationName: z.string().trim().max(140).optional(),
    preferredCurrency: z.string().trim().min(3).max(3).default('INR'),
    language: z.enum(['en', 'te', 'hi']).default('en'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.locationId && !parsed.data.locationName)) {
    res.status(400).json({ error: 'Provide either locationId or locationName.' });
    return;
  }
  try {
    const result = await runGlobalDestinationAgent(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Destination research agent unavailable.' });
  }
});

app.get('/api/v1/locations/:locationId/map', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  const radiusKm = Number(req.query.radiusKm || 10);
  const nearby = await discoverNearbyPlaces({ locationId: loc.id, lat: loc.lat, lng: loc.lng, radiusKm });
  res.json({
    location: loc,
    center: { lat: loc.lat, lng: loc.lng },
    radiusKm: nearby.radiusKm,
    sources: nearby.sources,
    markers: nearby.places,
    osmUrl: `https://www.openstreetmap.org/#map=14/${loc.lat}/${loc.lng}`,
  });
});

app.get('/api/v1/locations/:locationId/attractions', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  const radiusKm = Number(req.query.radiusKm || 15);
  const nearby = await discoverNearbyPlaces({
    locationId: loc.id,
    lat: loc.lat,
    lng: loc.lng,
    radiusKm,
    categories: ['attractions', 'museums', 'historical', 'natural', 'parks'],
  });
  res.json({ location: loc, radiusKm: nearby.radiusKm, sources: nearby.sources, attractions: nearby.places });
});

app.get('/api/v1/locations/:locationId/hotels', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  const radiusKm = Number(req.query.radiusKm || 10);
  const nearby = await discoverNearbyPlaces({
    locationId: loc.id,
    lat: loc.lat,
    lng: loc.lng,
    radiusKm,
    categories: ['hotels'],
  });
  res.json({ location: loc, radiusKm: nearby.radiusKm, sources: nearby.sources, hotels: nearby.places });
});

app.get('/api/v1/locations/:locationId/restaurants', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  const search = await discoverRestaurants(loc.city || loc.name);
  res.json({ ...search, location: loc });
});

app.get('/api/v1/locations/:locationId/routes', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  const originQ = String(req.query.from || '').trim();
  const mode = (['driving', 'walking', 'cycling'].includes(String(req.query.mode)) ? String(req.query.mode) : 'driving') as RouteMode;
  if (!originQ) {
    const savedRows = db
      .prepare(`SELECT * FROM geo_routes WHERE (dest_lat BETWEEN ? AND ? AND dest_lng BETWEEN ? AND ?) ORDER BY created_at DESC LIMIT 10`)
      .all(loc.lat - 0.1, loc.lat + 0.1, loc.lng - 0.1, loc.lng + 0.1) as Array<Record<string, unknown>>;
    res.json({ location: loc, routes: savedRows.map((r) => getSavedRouteById(String(r.id))).filter(Boolean) });
    return;
  }
  try {
    const route = await calculateMultiStopRoute({
      origin: { name: originQ },
      destination: { name: loc.name, lat: loc.lat, lng: loc.lng },
      mode,
    });
    res.json({ location: loc, route });
  } catch (err) {
    res.status(422).json({ error: err instanceof Error ? err.message : 'Unable to calculate route.' });
  }
});

app.get('/api/v1/locations/:locationId/guide-pdf', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  try {
    await streamLocationGuidePdf(res, loc);
  } catch {
    if (!res.headersSent) res.status(500).json({ error: 'Could not generate location guide PDF.' });
  }
});

app.get('/api/v1/locations/:locationId', async (req, res) => {
  const loc = await getOrLoadGlobalLocation(String(req.params.locationId));
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  const preferredCurrency = String(req.query.currency || 'INR').toUpperCase();
  const [weather, exchange] = await Promise.all([
    fetchLiveWeather(loc.name, loc.lat, loc.lng),
    fetchExchangeRate(loc.currencyCode, preferredCurrency),
  ]);
  res.json({
    location: loc,
    weather,
    currency: {
      localCode: loc.currencyCode,
      preferredCode: preferredCurrency,
      rate: exchange.rate,
      source: exchange.source,
    },
  });
});

// ==========================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC
// ==========================================
async function startServer() {
  if (config.env !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`TripMate AI server running at http://localhost:${config.port}`);
  });
}

void startServer();
