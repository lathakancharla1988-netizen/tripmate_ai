import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { db } from '../db.ts';
import { runGeminiJson } from '../gemini.ts';
import {
  fetchFlightData,
  fetchLiveWeather,
  fetchOsrmRoute,
  geocodeLocation,
  type WeatherResult,
} from '../integrations.ts';

export type AgentStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface AgentProgressItem {
  id: string;
  name: string;
  status: AgentStatus;
  detail: string;
  startedAt?: string;
  completedAt?: string;
}

export interface TripInput {
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  adults: number;
  children: number;
  budget: number;
  currency: string;
  travelType: string;
  transportPreference: string;
  hotelPreference: string;
  foodPreference: string;
  interests: string[];
  language: 'en' | 'te' | 'hi';
  notes?: string;
}

export interface GeneratedTravelPlan {
  title: string;
  summary: string;
  origin: string;
  destination: string;
  days: number;
  travelers: number;
  currency: string;
  language: string;
  highlights: string[];
  coordinatorValidation: {
    feasible: boolean;
    notes: string[];
    recommendations: string[];
  };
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
  weather: WeatherResult;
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
  foods: Array<{
    name: string;
    type: string;
    description: string;
    whereToTry: string;
    approxCost: number;
  }>;
  restaurants: Array<{
    name: string;
    cuisine: string;
    area: string;
    priceRange: string;
    signatureDish: string;
    note: string;
  }>;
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
    categories: Array<{
      name: string;
      amount: number;
      status: 'estimated' | 'verified';
      note: string;
    }>;
  };
  travelTips: string[];
  packingList: string[];
  unavailableNotices: string[];
}

export const planningEmitter = new EventEmitter();
planningEmitter.setMaxListeners(100);

const INITIAL_AGENTS: AgentProgressItem[] = [
  { id: 'coordinator', name: 'Travel Coordinator', status: 'pending', detail: 'Waiting to analyse trip request' },
  { id: 'flight_agent', name: 'Flight Research Agent', status: 'pending', detail: 'Waiting to check flight routes' },
  { id: 'hotel_agent', name: 'Hotel Recommendation Agent', status: 'pending', detail: 'Waiting to research stays' },
  { id: 'weather_agent', name: 'Weather Agent', status: 'pending', detail: 'Waiting to fetch live weather' },
  { id: 'destination_agent', name: 'Destination Recommendation Agent', status: 'pending', detail: 'Waiting to curate attractions' },
  { id: 'food_agent', name: 'Food Recommendation Agent', status: 'pending', detail: 'Waiting to discover local dishes' },
  { id: 'location_agent', name: 'Location Research Agent', status: 'pending', detail: 'Waiting to geocode & calculate route' },
  { id: 'itinerary_agent', name: 'Itinerary Planning Agent', status: 'pending', detail: 'Waiting to build day-by-day plan' },
  { id: 'budget_agent', name: 'Budget Estimation Agent', status: 'pending', detail: 'Waiting to calculate cost breakdown' },
  { id: 'final_agent', name: 'Final Recommendation Agent', status: 'pending', detail: 'Waiting to assemble final plan' },
];

function langLabel(code: string): string {
  if (code === 'te') return 'Telugu (తెలుగు)';
  if (code === 'hi') return 'Hindi (हिन्दी)';
  return 'English';
}

function calcDays(departureDate: string, returnDate: string): number {
  const s = new Date(departureDate);
  const e = new Date(returnDate);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 4;
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(diff, 14));
}

function persistAndEmit(
  planningId: string,
  agents: AgentProgressItem[],
  status: string,
  result?: GeneratedTravelPlan,
  errorMessage?: string
): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE planning_runs SET status = ?, agents_json = ?, result_json = COALESCE(?, result_json), error_message = ?, updated_at = ? WHERE id = ?`
  ).run(
    status,
    JSON.stringify(agents),
    result ? JSON.stringify(result) : null,
    errorMessage ?? null,
    now,
    planningId
  );
  planningEmitter.emit(`run:${planningId}`, {
    planningId,
    status,
    agents,
    result: result ?? null,
    errorMessage: errorMessage ?? null,
    updatedAt: now,
  });
}

function updateAgent(
  planningId: string,
  agents: AgentProgressItem[],
  id: string,
  status: AgentStatus,
  detail: string
): void {
  const item = agents.find((a) => a.id === id);
  if (!item) return;
  item.status = status;
  item.detail = detail;
  if (status === 'running') item.startedAt = new Date().toISOString();
  if (status === 'completed' || status === 'failed') item.completedAt = new Date().toISOString();
  persistAndEmit(planningId, agents, 'running');
}

export async function parseNaturalLanguagePrompt(prompt: string, language: string) {
  return runGeminiJson<{
    origin: string;
    destination: string;
    days: number;
    adults: number;
    children: number;
    budget: number;
    currency: string;
    travelType: string;
    transportPreference: string;
    hotelPreference: string;
    foodPreference: string;
    interests: string[];
    summary: string;
  }>({
    systemInstruction:
      'You are the TripMate AI Travel Coordinator. Understand the user’s travel request and extract origin, destination, days, adults, children, budget, currency, transportPreference, hotelPreference, foodPreference, travelType, and interests. Return structured JSON. Never invent unreasonable budgets; use sensible defaults only when unspecified.',
    input: `User travel request (preferred response language: ${langLabel(language)}): "${prompt}"`,
    schema: {
      type: 'object',
      properties: {
        origin: { type: 'string' },
        destination: { type: 'string' },
        days: { type: 'integer' },
        adults: { type: 'integer' },
        children: { type: 'integer' },
        budget: { type: 'number' },
        currency: { type: 'string' },
        travelType: { type: 'string' },
        transportPreference: { type: 'string' },
        hotelPreference: { type: 'string' },
        foodPreference: { type: 'string' },
        interests: { type: 'array', items: { type: 'string' } },
        summary: { type: 'string' },
      },
      required: ['origin', 'destination', 'days', 'adults', 'children', 'budget', 'currency', 'travelType', 'transportPreference', 'hotelPreference', 'foodPreference', 'interests', 'summary'],
    },
    thinkingLevel: 'minimal',
  });
}

export function createPlanningRun(input: TripInput, userId?: string): string {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const agents = INITIAL_AGENTS.map((a) => ({ ...a }));
  db.prepare(
    `INSERT INTO planning_runs (id, user_id, status, input_json, agents_json, result_json, error_message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
  ).run(id, userId ?? null, 'running', JSON.stringify(input), JSON.stringify(agents), now, now);

  // Run multi-agent DAG asynchronously so SSE streams real live node progress
  void executeMultiAgentWorkflow(id, input, agents);
  return id;
}

async function executeMultiAgentWorkflow(
  planningId: string,
  input: TripInput,
  agents: AgentProgressItem[]
): Promise<void> {
  const days = calcDays(input.departureDate, input.returnDate);
  const travelers = Math.max(1, input.adults + input.children);
  const languageName = langLabel(input.language);

  try {
    // Node 1: Travel Coordinator
    updateAgent(planningId, agents, 'coordinator', 'running', 'Validating trip requirements and constraints');
    const coordinator = await runGeminiJson<{
      feasible: boolean;
      notes: string[];
      recommendations: string[];
      tripTitle: string;
    }>({
      systemInstruction: `You are the TripMate AI Travel Coordinator. Validate the user's travel request (origin, destination, dates, travelers, budget, currency, preferences). Respond strictly in ${languageName} for text values. Never invent confirmed ticket fares or hotel bookings.`,
      input: JSON.stringify({ ...input, days, travelers }),
      schema: {
        type: 'object',
        properties: {
          feasible: { type: 'boolean' },
          notes: { type: 'array', items: { type: 'string' } },
          recommendations: { type: 'array', items: { type: 'string' } },
          tripTitle: { type: 'string' },
        },
        required: ['feasible', 'notes', 'recommendations', 'tripTitle'],
      },
      thinkingLevel: 'minimal',
    });
    updateAgent(planningId, agents, 'coordinator', 'completed', `Validated ${days}-day trip for ${travelers} traveler(s)`);

    // Parallel Research Wave (Nodes 2, 3, 4, 5, 6, 7)
    updateAgent(planningId, agents, 'flight_agent', 'running', `Checking routes from ${input.origin} to ${input.destination}`);
    updateAgent(planningId, agents, 'hotel_agent', 'running', `Researching ${input.hotelPreference} stays in ${input.destination}`);
    updateAgent(planningId, agents, 'weather_agent', 'running', `Fetching live weather for ${input.destination}`);
    updateAgent(planningId, agents, 'destination_agent', 'running', `Finding top attractions & hidden gems in ${input.destination}`);
    updateAgent(planningId, agents, 'food_agent', 'running', `Discovering local dishes & restaurants in ${input.destination}`);
    updateAgent(planningId, agents, 'location_agent', 'running', `Geocoding locations and estimating road distance`);

    const flightPromise = fetchFlightData(input.origin, input.destination).then((res) => {
      updateAgent(
        planningId,
        agents,
        'flight_agent',
        'completed',
        res.available ? `Found ${res.flights.length} schedule entries` : 'No verified live flight API key; flagged honestly'
      );
      return res;
    });

    const locationPromise = (async () => {
      const [originGeo, destGeo] = await Promise.all([
        geocodeLocation(input.origin),
        geocodeLocation(input.destination),
      ]);
      const route = originGeo && destGeo ? await fetchOsrmRoute(originGeo, destGeo) : null;
      updateAgent(
        planningId,
        agents,
        'location_agent',
        'completed',
        route
          ? `Route mapped: ~${route.distanceKm} km (${route.durationHours} hrs)`
          : destGeo
          ? `Geocoded ${destGeo.name} (${destGeo.lat.toFixed(2)}, ${destGeo.lng.toFixed(2)})`
          : 'Coordinates pending; general region retained'
      );
      return { origin: originGeo, destination: destGeo, route };
    })();

    const weatherPromise = locationPromise.then(async (loc) => {
      const w = await fetchLiveWeather(input.destination, loc.destination?.lat, loc.destination?.lng);
      updateAgent(
        planningId,
        agents,
        'weather_agent',
        'completed',
        w.available ? `${w.temperatureC}°C · ${w.condition} (${w.source})` : 'Live weather temporarily unavailable'
      );
      return w;
    });

    const hotelPromise = runGeminiJson<{
      hotels: Array<{
        name: string;
        tier: 'Budget' | 'Standard' | 'Premium';
        area: string;
        estimatedPerNight: number;
        whyRecommended: string;
      }>;
    }>({
      systemInstruction: `You are the TripMate AI Hotel Recommendation Agent. Recommend 3–5 real, well-known hotels or stays in ${input.destination} spanning Budget, Standard, and Premium tiers suited to a total budget of ${input.budget} ${input.currency} for ${days} days and ${travelers} travelers. All prices MUST be treated as estimates (never claim live booking availability). Write descriptions in ${languageName}.`,
      input: JSON.stringify({ destination: input.destination, hotelPreference: input.hotelPreference, budget: input.budget, currency: input.currency, days, travelers }),
      schema: {
        type: 'object',
        properties: {
          hotels: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                tier: { type: 'string', enum: ['Budget', 'Standard', 'Premium'] },
                area: { type: 'string' },
                estimatedPerNight: { type: 'number' },
                whyRecommended: { type: 'string' },
              },
              required: ['name', 'tier', 'area', 'estimatedPerNight', 'whyRecommended'],
            },
          },
        },
        required: ['hotels'],
      },
      thinkingLevel: 'low',
    }).then((res) => {
      updateAgent(planningId, agents, 'hotel_agent', 'completed', `Suggested ${res.hotels.length} accommodation options (estimated rates)`);
      return res.hotels.map((h) => ({ ...h, priceStatus: 'estimated' as const }));
    });

    const destinationPromise = runGeminiJson<{
      attractions: Array<{
        name: string;
        category: string;
        description: string;
        bestTime: string;
        duration: string;
        hiddenGem: boolean;
      }>;
    }>({
      systemInstruction: `You are the TripMate AI Destination Recommendation Agent. Recommend 6–8 genuine tourist attractions, cultural experiences, and 1–2 hidden gems for ${input.destination}, aligned with interests: ${input.interests.join(', ') || 'sightseeing, nature, local culture'}. Write descriptions in ${languageName}.`,
      input: JSON.stringify({ destination: input.destination, travelType: input.travelType, interests: input.interests }),
      schema: {
        type: 'object',
        properties: {
          attractions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                category: { type: 'string' },
                description: { type: 'string' },
                bestTime: { type: 'string' },
                duration: { type: 'string' },
                hiddenGem: { type: 'boolean' },
              },
              required: ['name', 'category', 'description', 'bestTime', 'duration', 'hiddenGem'],
            },
          },
        },
        required: ['attractions'],
      },
      thinkingLevel: 'low',
    }).then((res) => {
      updateAgent(planningId, agents, 'destination_agent', 'completed', `Curated ${res.attractions.length} attractions & hidden spots`);
      return res.attractions;
    });

    const foodPromise = runGeminiJson<{
      foods: Array<{
        name: string;
        type: string;
        description: string;
        whereToTry: string;
        approxCost: number;
      }>;
      restaurants: Array<{
        name: string;
        cuisine: string;
        area: string;
        priceRange: string;
        signatureDish: string;
        note: string;
      }>;
    }>({
      systemInstruction: `You are the TripMate AI Food Recommendation Agent. Recommend 5 authentic local dishes and 4 genuinely well-known restaurants in ${input.destination} respecting dietary preference "${input.foodPreference}". Do NOT invent star ratings or fake live opening hours; clearly note that live ratings/hours should be verified locally. Use ${input.currency} for approxCost. Write descriptions in ${languageName}.`,
      input: JSON.stringify({ destination: input.destination, foodPreference: input.foodPreference, currency: input.currency }),
      schema: {
        type: 'object',
        properties: {
          foods: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                type: { type: 'string' },
                description: { type: 'string' },
                whereToTry: { type: 'string' },
                approxCost: { type: 'number' },
              },
              required: ['name', 'type', 'description', 'whereToTry', 'approxCost'],
            },
          },
          restaurants: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                cuisine: { type: 'string' },
                area: { type: 'string' },
                priceRange: { type: 'string' },
                signatureDish: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['name', 'cuisine', 'area', 'priceRange', 'signatureDish', 'note'],
            },
          },
        },
        required: ['foods', 'restaurants'],
      },
      thinkingLevel: 'low',
    }).then((res) => {
      updateAgent(planningId, agents, 'food_agent', 'completed', `Found ${res.foods.length} regional dishes & ${res.restaurants.length} eateries`);
      return res;
    });

    const [flights, coordinates, weather, hotels, attractions, foodRes] = await Promise.all([
      flightPromise,
      locationPromise,
      weatherPromise,
      hotelPromise,
      destinationPromise,
      foodPromise,
    ]);

    // Node 8: Itinerary Planning Agent
    updateAgent(planningId, agents, 'itinerary_agent', 'running', `Sequencing realistic ${days}-day schedule`);
    const itineraryRes = await runGeminiJson<{
      itinerary: Array<{
        day: number;
        theme: string;
        morning: { activity: string; duration: string; notes: string };
        afternoon: { activity: string; duration: string; notes: string };
        evening: { activity: string; duration: string; notes: string };
        foodHighlight: string;
        estimatedDayCost: number;
      }>;
    }>({
      systemInstruction: `You are the TripMate AI Itinerary Planning Agent. Build a realistic ${days}-day itinerary for ${input.destination} grouping nearby places logically and honoring travel durations and weather conditions. Use ${input.currency} for estimatedDayCost (group total per day). Write all text in ${languageName}.`,
      input: JSON.stringify({
        origin: input.origin,
        destination: input.destination,
        days,
        travelers,
        budget: input.budget,
        currency: input.currency,
        weather: { condition: weather.condition, tempC: weather.temperatureC },
        attractions: attractions.map((a) => a.name),
        foods: foodRes.foods.map((f) => f.name),
        notes: input.notes || '',
      }),
      schema: {
        type: 'object',
        properties: {
          itinerary: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'integer' },
                theme: { type: 'string' },
                morning: {
                  type: 'object',
                  properties: { activity: { type: 'string' }, duration: { type: 'string' }, notes: { type: 'string' } },
                  required: ['activity', 'duration', 'notes'],
                },
                afternoon: {
                  type: 'object',
                  properties: { activity: { type: 'string' }, duration: { type: 'string' }, notes: { type: 'string' } },
                  required: ['activity', 'duration', 'notes'],
                },
                evening: {
                  type: 'object',
                  properties: { activity: { type: 'string' }, duration: { type: 'string' }, notes: { type: 'string' } },
                  required: ['activity', 'duration', 'notes'],
                },
                foodHighlight: { type: 'string' },
                estimatedDayCost: { type: 'number' },
              },
              required: ['day', 'theme', 'morning', 'afternoon', 'evening', 'foodHighlight', 'estimatedDayCost'],
            },
          },
        },
        required: ['itinerary'],
      },
      thinkingLevel: 'low',
    });
    updateAgent(planningId, agents, 'itinerary_agent', 'completed', `Built ${itineraryRes.itinerary.length}-day itinerary`);

    // Node 9: Budget Estimation Agent (transparent deterministic math + realistic allocations)
    updateAgent(planningId, agents, 'budget_agent', 'running', `Calculating category costs in ${input.currency}`);
    const nights = Math.max(1, days - 1);
    const preferredTier = input.hotelPreference.toLowerCase();
    const chosenHotel =
      hotels.find((h) => h.tier.toLowerCase() === preferredTier) ||
      hotels[0] || { estimatedPerNight: Math.round((input.budget * 0.3) / nights) };
    const rooms = Math.max(1, Math.ceil(travelers / 2));
    const accommodationCost = Math.round(Math.min(chosenHotel.estimatedPerNight * nights * rooms, input.budget * 0.42));
    const transportCost = Math.round(input.budget * (coordinates.route && coordinates.route.distanceKm > 800 ? 0.24 : 0.16));
    const foodCost = Math.round(input.budget * 0.17);
    const sightseeingCost = Math.round(input.budget * 0.1);
    const localTravelCost = Math.round(input.budget * 0.08);
    const shoppingCost = Math.round(input.budget * 0.05);
    const emergencyCost = Math.round(input.budget * 0.05);

    const categories = [
      { name: 'Transportation', amount: transportCost, status: 'estimated' as const, note: `Estimated ${input.transportPreference} for ${travelers} traveler(s)` },
      { name: 'Accommodation', amount: accommodationCost, status: 'estimated' as const, note: `${nights} night(s), ${rooms} room(s) (${input.hotelPreference})` },
      { name: 'Food & Dining', amount: foodCost, status: 'estimated' as const, note: `${days} day(s), ${input.foodPreference} dining` },
      { name: 'Sightseeing', amount: sightseeingCost, status: 'estimated' as const, note: 'Entry fees, tours & activities (verify locally)' },
      { name: 'Local Travel', amount: localTravelCost, status: 'estimated' as const, note: 'Cabs, auto-rickshaws, metro, or bike rental' },
      { name: 'Shopping', amount: shoppingCost, status: 'estimated' as const, note: 'Souvenirs & local crafts allowance' },
      { name: 'Emergency Buffer', amount: emergencyCost, status: 'estimated' as const, note: 'Contingency reserve (5%)' },
    ];
    const totalEstimated = categories.reduce((sum, c) => sum + c.amount, 0);
    const budget = {
      totalBudget: input.budget,
      totalEstimated,
      remaining: Math.round(input.budget - totalEstimated),
      dailyAverage: Math.round(totalEstimated / days),
      perPerson: Math.round(totalEstimated / travelers),
      withinBudget: totalEstimated <= input.budget,
      categories,
    };
    updateAgent(planningId, agents, 'budget_agent', 'completed', `Estimated ${totalEstimated.toLocaleString()} ${input.currency} total`);

    // Node 10: Final Recommendation Agent
    updateAgent(planningId, agents, 'final_agent', 'running', `Synthesizing complete plan in ${languageName}`);
    const finalSynth = await runGeminiJson<{
      summary: string;
      highlights: string[];
      travelTips: string[];
      packingList: string[];
    }>({
      systemInstruction: `You are the TripMate AI Final Recommendation Agent. Combine the multi-agent research into a polished executive summary, 4–5 highlights, 5 practical travel tips, and 8–10 packing checklist items tailored to the weather and activities. Write everything in ${languageName}.`,
      input: JSON.stringify({
        title: coordinator.tripTitle,
        destination: input.destination,
        days,
        weather: { tempC: weather.temperatureC, condition: weather.condition },
        budgetWithinTarget: budget.withinBudget,
        attractions: attractions.slice(0, 5).map((a) => a.name),
        foods: foodRes.foods.slice(0, 4).map((f) => f.name),
      }),
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          highlights: { type: 'array', items: { type: 'string' } },
          travelTips: { type: 'array', items: { type: 'string' } },
          packingList: { type: 'array', items: { type: 'string' } },
        },
        required: ['summary', 'highlights', 'travelTips', 'packingList'],
      },
      thinkingLevel: 'minimal',
    });

    const unavailableNotices: string[] = [];
    if (!flights.available) unavailableNotices.push(flights.note);
    if (!weather.available) unavailableNotices.push('Live weather feed was unreachable during planning.');
    unavailableNotices.push('Hotel rates, food prices, and entry tickets are planning estimates — confirm final amounts directly with providers.');

    const finalPlan: GeneratedTravelPlan = {
      title: coordinator.tripTitle || `${input.origin} to ${input.destination}`,
      summary: finalSynth.summary,
      origin: input.origin,
      destination: input.destination,
      days,
      travelers,
      currency: input.currency,
      language: input.language,
      highlights: finalSynth.highlights,
      coordinatorValidation: {
        feasible: coordinator.feasible,
        notes: coordinator.notes,
        recommendations: coordinator.recommendations,
      },
      coordinates,
      flights,
      weather,
      hotels,
      attractions,
      foods: foodRes.foods,
      restaurants: foodRes.restaurants,
      itinerary: itineraryRes.itinerary,
      budget,
      travelTips: finalSynth.travelTips,
      packingList: finalSynth.packingList,
      unavailableNotices,
    };

    updateAgent(planningId, agents, 'final_agent', 'completed', 'Final personalized travel plan ready');
    persistAndEmit(planningId, agents, 'completed', finalPlan);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected planning error occurred.';
    for (const a of agents) {
      if (a.status === 'running') {
        a.status = 'failed';
        a.detail = message;
        a.completedAt = new Date().toISOString();
      }
    }
    persistAndEmit(planningId, agents, 'failed', undefined, message);
  }
}
