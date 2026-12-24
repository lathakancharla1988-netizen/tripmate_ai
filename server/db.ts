import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from './config.ts';

const dbFile = path.resolve(process.cwd(), config.dbPath);

export const db = new DatabaseSync(dbFile);

export function initDatabase(): void {
  db.exec(`PRAGMA journal_mode = WAL;`);
  db.exec(`PRAGMA foreign_keys = ON;`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'traveler',
      preferred_language TEXT NOT NULL DEFAULT 'en',
      preferred_currency TEXT NOT NULL DEFAULT 'INR',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY,
      travel_style TEXT DEFAULT 'Balanced',
      hotel_tier TEXT DEFAULT 'Standard',
      food_preference TEXT DEFAULT 'Both',
      interests_json TEXT DEFAULT '[]',
      default_origin TEXT DEFAULT 'Tirupati',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS destinations (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      best_time TEXT NOT NULL,
      estimated_budget_inr INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      image_url TEXT,
      theme_palette TEXT NOT NULL,
      popular_attractions_json TEXT NOT NULL,
      culture_note TEXT NOT NULL,
      shopping_note TEXT NOT NULL,
      emergency_note TEXT NOT NULL,
      rating REAL,
      is_international INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS tourist_places (
      id TEXT PRIMARY KEY,
      destination_slug TEXT NOT NULL,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      entry_fee TEXT NOT NULL,
      opening_hours TEXT NOT NULL,
      best_season TEXT NOT NULL,
      duration TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      travel_tips TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      image_url TEXT,
      theme_palette TEXT NOT NULL,
      family_friendly INTEGER NOT NULL DEFAULT 1,
      couple_friendly INTEGER NOT NULL DEFAULT 1,
      photography_spot INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (destination_slug) REFERENCES destinations(slug) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS food_items (
      id TEXT PRIMARY KEY,
      destination_slug TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      dietary TEXT NOT NULL,
      description TEXT NOT NULL,
      ingredients_json TEXT NOT NULL,
      famous_location TEXT NOT NULL,
      approx_price_inr INTEGER,
      restaurants_json TEXT NOT NULL,
      image_url TEXT,
      theme_palette TEXT NOT NULL,
      FOREIGN KEY (destination_slug) REFERENCES destinations(slug) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      destination_slug TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      food_type TEXT NOT NULL,
      address TEXT NOT NULL,
      price_range TEXT NOT NULL,
      avg_cost_for_two_inr INTEGER,
      opening_hours TEXT NOT NULL,
      verified_rating REAL,
      popular_dishes_json TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      source_note TEXT NOT NULL,
      theme_palette TEXT NOT NULL,
      FOREIGN KEY (destination_slug) REFERENCES destinations(slug) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_date TEXT NOT NULL,
      return_date TEXT NOT NULL,
      days INTEGER NOT NULL,
      adults INTEGER NOT NULL DEFAULT 2,
      children INTEGER NOT NULL DEFAULT 0,
      budget_total REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      travel_type TEXT NOT NULL DEFAULT 'Leisure',
      transport_preference TEXT NOT NULL DEFAULT 'Train / Flight',
      hotel_preference TEXT NOT NULL DEFAULT 'Standard',
      food_preference TEXT NOT NULL DEFAULT 'Both',
      interests_json TEXT NOT NULL DEFAULT '[]',
      language TEXT NOT NULL DEFAULT 'en',
      plan_json TEXT NOT NULL,
      packing_checklist_json TEXT NOT NULL DEFAULT '[]',
      reminders_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      spent_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favourites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      item_type TEXT NOT NULL,
      item_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      destination_slug TEXT DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, item_type, item_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS planning_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      status TEXT NOT NULL,
      input_json TEXT NOT NULL,
      agents_json TEXT NOT NULL,
      result_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS discovered_restaurants (
      id TEXT PRIMARY KEY,
      search_key TEXT NOT NULL,
      name TEXT NOT NULL,
      primary_group TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategories_json TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      food_type TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL,
      price_range TEXT,
      avg_cost_for_two_inr INTEGER,
      opening_hours TEXT,
      phone TEXT,
      website TEXT,
      verified_rating REAL,
      popular_dishes_json TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      distance_km REAL,
      source TEXT NOT NULL,
      source_note TEXT NOT NULL,
      theme_palette TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurant_search_cache (
      search_key TEXT PRIMARY KEY,
      query_location TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      display_name TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL,
      source_summary TEXT NOT NULL,
      result_count INTEGER NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geo_countries (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      continent TEXT NOT NULL,
      currency_code TEXT NOT NULL,
      capital TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      states_json TEXT NOT NULL DEFAULT '[]',
      major_cities_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS geo_locations (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      country_code TEXT NOT NULL DEFAULT '',
      continent TEXT NOT NULL DEFAULT 'Global',
      category TEXT NOT NULL DEFAULT 'Destination',
      description TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      image_url TEXT,
      provider TEXT NOT NULL,
      external_id TEXT NOT NULL DEFAULT '',
      currency_code TEXT NOT NULL DEFAULT 'USD',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geo_attractions (
      id TEXT PRIMARY KEY,
      location_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      distance_km REAL,
      opening_hours TEXT,
      website TEXT,
      phone TEXT,
      rating REAL,
      image_url TEXT,
      provider TEXT NOT NULL,
      external_id TEXT NOT NULL DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geo_hotels (
      id TEXT PRIMARY KEY,
      location_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      distance_km REAL,
      stars INTEGER,
      price_per_night REAL,
      currency_code TEXT,
      amenities_json TEXT NOT NULL DEFAULT '[]',
      website TEXT,
      phone TEXT,
      rating REAL,
      image_url TEXT,
      provider TEXT NOT NULL,
      external_id TEXT NOT NULL DEFAULT '',
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geo_nearby_cache (
      cache_key TEXT PRIMARY KEY,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      radius_km INTEGER NOT NULL,
      categories_key TEXT NOT NULL,
      source_summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geo_routes (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      origin_name TEXT NOT NULL,
      origin_lat REAL NOT NULL,
      origin_lng REAL NOT NULL,
      dest_name TEXT NOT NULL,
      dest_lat REAL NOT NULL,
      dest_lng REAL NOT NULL,
      waypoints_json TEXT NOT NULL DEFAULT '[]',
      mode TEXT NOT NULL,
      road_distance_km REAL NOT NULL,
      straight_line_km REAL NOT NULL,
      duration_minutes REAL NOT NULL,
      geometry_json TEXT NOT NULL,
      alternatives_json TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_trips_user_id ON trips(user_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_trip_id ON expenses(trip_id);
    CREATE INDEX IF NOT EXISTS idx_favourites_user_id ON favourites(user_id);
    CREATE INDEX IF NOT EXISTS idx_places_dest ON tourist_places(destination_slug);
    CREATE INDEX IF NOT EXISTS idx_food_dest ON food_items(destination_slug);
    CREATE INDEX IF NOT EXISTS idx_restaurants_dest ON restaurants(destination_slug);
    CREATE INDEX IF NOT EXISTS idx_discovered_rest_key ON discovered_restaurants(search_key);
    CREATE INDEX IF NOT EXISTS idx_discovered_rest_group ON discovered_restaurants(primary_group);
    CREATE INDEX IF NOT EXISTS idx_geo_locations_coords ON geo_locations(lat, lng);
    CREATE INDEX IF NOT EXISTS idx_geo_locations_country ON geo_locations(country_code, continent);
    CREATE INDEX IF NOT EXISTS idx_geo_locations_cat ON geo_locations(category);
    CREATE INDEX IF NOT EXISTS idx_geo_locations_name ON geo_locations(name);
    CREATE INDEX IF NOT EXISTS idx_geo_attractions_loc ON geo_attractions(location_id);
    CREATE INDEX IF NOT EXISTS idx_geo_attractions_coords ON geo_attractions(lat, lng);
    CREATE INDEX IF NOT EXISTS idx_geo_hotels_loc ON geo_hotels(location_id);
    CREATE INDEX IF NOT EXISTS idx_geo_hotels_coords ON geo_hotels(lat, lng);
    CREATE INDEX IF NOT EXISTS idx_geo_routes_user ON geo_routes(user_id);
  `);
}
