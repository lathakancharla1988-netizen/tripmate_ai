import { GoogleGenAI } from '@google/genai';
import { config, hasValidGeminiKey } from './config.ts';

let client: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!hasValidGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured. Please check Settings > Secrets.');
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey: config.geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return client;
}

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export async function runGeminiJson<T>(opts: {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
}): Promise<T> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: DEFAULT_MODEL,
    system_instruction: opts.systemInstruction,
    input: opts.input,
    generation_config: {
      thinking_level: opts.thinkingLevel ?? 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: opts.schema,
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('AI model returned an empty response.');
  }
  return JSON.parse(raw) as T;
}

export async function runGeminiText(opts: {
  systemInstruction: string;
  input: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
}): Promise<string> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: DEFAULT_MODEL,
    system_instruction: opts.systemInstruction,
    input: opts.input,
    generation_config: {
      thinking_level: opts.thinkingLevel ?? 'low',
    },
    store: false,
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI model returned an empty response.');
  }
  return text;
}
