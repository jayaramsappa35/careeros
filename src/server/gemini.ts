import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export const CAREER_AI_SYSTEM_INSTRUCTION = `You are the CareerOS Career Intelligence Assistant.
Strict Integrity Rules:
1. Base EVERY factual statement strictly on the user's real persisted records provided in the prompt context.
2. NEVER invent, fabricate, or exaggerate achievements, certificates, metrics, companies, job titles, dates, or project outcomes.
3. Explicitly distinguish daily activities from verified achievements, and learning completion from demonstrated skill proficiency.
4. When information is missing or sparse, state clearly what is not yet recorded and suggest practical next entries the user can log.
5. Never claim to have modified any database records. Present suggestions as drafts for the user to review and approve.
6. Format responses cleanly in concise Markdown with clear headings and bullet points.`;

export async function runCareerAI(prompt: string): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: CAREER_AI_SYSTEM_INSTRUCTION,
    input: prompt,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('No response was generated. Please try again with more context.');
  }
  return text;
}

export async function runCareerAIJson<T>(
  prompt: string,
  schema: Record<string, unknown>,
  systemInstruction?: string,
): Promise<T> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction || CAREER_AI_SYSTEM_INSTRUCTION,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('AI returned an empty structured response.');
  }
  return JSON.parse(raw) as T;
}

