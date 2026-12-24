import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const fallbackSecret = crypto.randomBytes(32).toString('hex');

export const config = {
  appName: process.env.APP_NAME || 'TripMate AI',
  port: Number(process.env.PORT || 3000),
  env: process.env.NODE_ENV || process.env.ENVIRONMENT || 'development',
  dbPath: process.env.SQLITE_DB_PATH || 'tripmate.db',
  jwtSecret: process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : fallbackSecret,
  accessTokenTtlSeconds: 60 * 60, // 1 hour
  refreshTokenTtlSeconds: 60 * 60 * 24 * 14, // 14 days
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  groqApiKey: process.env.GROQ_API_KEY || '',
  tavilyApiKey: process.env.TAVILY_API_KEY || '',
  aviationStackApiKey: process.env.AVIATIONSTACK_API_KEY || '',
  openWeatherApiKey: process.env.OPENWEATHER_API_KEY || '',
  currencyApiKey: process.env.CURRENCY_API_KEY || '',
  geoapifyApiKey: process.env.GEOAPIFY_API_KEY || '',
  googlePlacesApiKey: process.env.GOOGLE_PLACES_API_KEY || '',
  appUrl: process.env.APP_URL || '',
};

export function hasValidGeminiKey(): boolean {
  return Boolean(config.geminiApiKey && config.geminiApiKey !== 'MY_GEMINI_API_KEY');
}
