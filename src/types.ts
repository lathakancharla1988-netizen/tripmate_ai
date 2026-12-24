export type LangCode = 'en' | 'te' | 'hi';

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  preferredLanguage: LangCode;
  preferredCurrency: string;
}

export interface Destination {
  id: string;
  slug: string;
  name: string;
  city: string;
  state: string;
  country: string;
  category: string;
  description: string;
  bestTime: string;
  estimatedBudgetInr: number;
  lat: number;
  lng: number;
  imageUrl: string | null;
  themePalette: string;
  popularAttractions: string[];
  cultureNote: string;
  shoppingNote: string;
  emergencyNote: string;
  rating: number | null;
  isInternational: boolean;
}

export interface TouristPlace {
  id: string;
  destinationSlug: string;
  name: string;
  location: string;
  category: string;
  description: string;
  entryFee: string;
  openingHours: string;
  bestSeason: string;
  duration: string;
  lat: number;
  lng: number;
  travelTips: string;
  highlights: string[];
  imageUrl: string | null;
  themePalette: string;
  familyFriendly: boolean;
  coupleFriendly: boolean;
  photographySpot: boolean;
}

export interface FoodItem {
  id: string;
  destinationSlug: string;
  name: string;
  category: string;
  dietary: string;
  description: string;
  ingredients: string[];
  famousLocation: string;
  approxPriceInr: number | null;
  restaurants: string[];
  imageUrl: string | null;
  themePalette: string;
}

export interface Restaurant {
  id: string;
  destinationSlug: string;
  name: string;
  primaryGroup?: string;
  category: string;
  subcategories?: string[];
  cuisine: string;
  foodType: string;
  address: string;
  city?: string;
  state?: string;
  country?: string;
  priceRange: string | null;
  avgCostForTwoInr: number | null;
  openingHours: string | null;
  phone?: string | null;
  website?: string | null;
  verifiedRating: number | null;
  popularDishes: string[];
  lat: number;
  lng: number;
  distanceKm?: number | null;
  source?: string;
  sourceNote: string;
  themePalette: string;
  imageUrl?: string | null;
}

export interface WeatherData {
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

export interface AgentProgress {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  detail: string;
}

export interface TravelPlan {
  title: string;
  summary: string;
  origin: string;
  destination: string;
  days: number;
  travelers: number;
  currency: string;
  language: string;
  highlights: string[];
  coordinatorValidation: { feasible: boolean; notes: string[]; recommendations: string[] };
  coordinates: {
    origin: { name: string; lat: number; lng: number } | null;
    destination: { name: string; lat: number; lng: number } | null;
    route: { distanceKm: number; durationHours: number; coordinates: Array<[number, number]>; source: string } | null;
  };
  flights: {
    available: boolean;
    source: string;
    flights: Array<{ airline: string; flightNumber: string; departure: string; arrival: string; status: string }>;
    note: string;
  };
  weather: WeatherData;
  hotels: Array<{
    name: string;
    tier: 'Budget' | 'Standard' | 'Premium';
    area: string;
    estimatedPerNight: number;
    priceStatus: 'estimated' | 'verified';
    whyRecommended: string;
  }>;
  attractions: Array<{
    name: string;
    category: string;
    description: string;
    bestTime: string;
    duration: string;
    hiddenGem: boolean;
  }>;
  foods: Array<{ name: string; type: string; description: string; whereToTry: string; approxCost: number }>;
  restaurants: Array<{ name: string; cuisine: string; area: string; priceRange: string; signatureDish: string; note: string }>;
  itinerary: Array<{
    day: number;
    theme: string;
    morning: { activity: string; duration: string; notes: string };
    afternoon: { activity: string; duration: string; notes: string };
    evening: { activity: string; duration: string; notes: string };
    foodHighlight: string;
    estimatedDayCost: number;
  }>;
  budget: {
    totalBudget: number;
    totalEstimated: number;
    remaining: number;
    dailyAverage: number;
    perPerson: number;
    withinBudget: boolean;
    categories: Array<{ name: string; amount: number; status: 'estimated' | 'verified'; note: string }>;
  };
  travelTips: string[];
  packingList: string[];
  unavailableNotices: string[];
}

export interface SavedTrip {
  id: string;
  title: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  days: number;
  adults: number;
  children: number;
  budgetTotal: number;
  currency: string;
  travelType: string;
  transportPreference: string;
  hotelPreference: string;
  foodPreference: string;
  interests: string[];
  language: LangCode;
  plan: TravelPlan;
  packingChecklist: Array<{ label: string; checked: boolean }>;
  reminders: Array<{ id: string; text: string; date: string; done: boolean }>;
  createdAt: string;
  updatedAt: string;
}

export interface FavouriteItem {
  id: string;
  itemType: 'destination' | 'place' | 'food' | 'restaurant' | 'global_location' | 'hotel';
  itemId: string;
  title: string;
  subtitle: string;
  destinationSlug: string;
  createdAt: string;
}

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
  fetchedAt: string;
}

export interface GlobalAutocompleteSuggestion {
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
