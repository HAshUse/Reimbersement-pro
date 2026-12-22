import { z } from 'zod';
import type { SupportedMime } from './storage';

export const ALLOWED_CATEGORIES = [
  'Travel',
  'Food',
  'Stationery',
  'Electronics',
  'Accommodation',
  'Medical',
  'Other',
] as const;

export type ReceiptCategory = (typeof ALLOWED_CATEGORIES)[number];

const confidenceValue = z.number().min(0).max(1).catch(0.5);

const rawExtractionSchema = z.object({
  amount: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  currency: z.string().optional().default('INR'),
  date: z.string().nullable().optional().default(null),
  vendor: z.string().nullable().optional().default(null),
  category: z.string().optional().default('Other'),
  confidence: z
    .object({
      amount: confidenceValue,
      date: confidenceValue,
      vendor: confidenceValue,
      category: confidenceValue,
    })
    .optional()
    .default({ amount: 0.5, date: 0.5, vendor: 0.5, category: 0.5 }),
});

export interface ReceiptExtraction {
  amount: number | null;
  currency: string;
  date: string | null;
  vendor: string | null;
  category: ReceiptCategory;
  confidence: {
    amount: number;
    date: number;
    vendor: number;
    category: number;
  };
  mocked?: boolean;
}

const EXTRACTION_PROMPT = `Extract expense receipt data and return ONLY valid JSON matching this exact schema (no markdown, no explanation):
{
  "amount": number | null,
  "currency": string,
  "date": "YYYY-MM-DD" | null,
  "vendor": string | null,
  "category": "Travel" | "Food" | "Stationery" | "Electronics" | "Accommodation" | "Medical" | "Other",
  "confidence": { "amount": 0-1, "date": 0-1, "vendor": 0-1, "category": 0-1 }
}
Rules:
- amount is the total paid (prefer INR if multiple). Null if unreadable.
- date must be YYYY-MM-DD. Null if unreadable.
- category must be one of the 7 allowed values.`;

function normalizeCategory(raw: string): ReceiptCategory {
  const match = ALLOWED_CATEGORIES.find((c) => c.toLowerCase() === raw.trim().toLowerCase());
  return match || 'Other';
}

function sanitizeExtraction(raw: z.infer<typeof rawExtractionSchema>): ReceiptExtraction {
  // Reject non-positive or non-finite amounts
  let amount: number | null = null;
  if (typeof raw.amount === 'number' && Number.isFinite(raw.amount) && raw.amount > 0) {
    amount = Math.round(raw.amount * 100) / 100;
  } else if (typeof raw.amount === 'string') {
    const parsed = Number(raw.amount.replace(/[^0-9.-]/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) {
      amount = Math.round(parsed * 100) / 100;
    }
  }

  // Reject invalid or future dates
  let date: string | null = null;
  if (raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date.trim())) {
    const parsed = new Date(`${raw.date.trim()}T00:00:00Z`);
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);
    if (!Number.isNaN(parsed.getTime()) && parsed <= todayEnd) {
      date = raw.date.trim();
    }
  }

  const vendor = raw.vendor && raw.vendor.trim().length > 0 ? raw.vendor.trim().slice(0, 200) : null;
  const category = normalizeCategory(raw.category || 'Other');

  return {
    amount,
    currency: raw.currency || 'INR',
    date,
    vendor,
    category,
    confidence: {
      amount: amount === null ? 0 : raw.confidence.amount,
      date: date === null ? 0 : raw.confidence.date,
      vendor: vendor === null ? 0 : raw.confidence.vendor,
      category: raw.confidence.category,
    },
  };
}

function parseJsonFromModelText(text: string): z.infer<typeof rawExtractionSchema> {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const parsed = JSON.parse(cleaned);
  return rawExtractionSchema.parse(parsed);
}

async function callGeminiVision(buffer: Buffer, mimeType: SupportedMime): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const configured = process.env.RECEIPT_MODEL;
  const model = configured && configured.startsWith('gemini') ? configured : 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { inlineData: { mimeType, data: buffer.toString('base64') } },
            { text: EXTRACTION_PROMPT },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 512 },
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Gemini API error: ${res.status}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const textBlock = json.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!textBlock) {
    throw new Error('Empty response from vision model');
  }
  return textBlock;
}

async function callAnthropicVision(buffer: Buffer, mimeType: SupportedMime): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY not configured');
  }

  const model = process.env.RECEIPT_MODEL || 'claude-sonnet-4-20250514';
  const base64Data = buffer.toString('base64');
  const fileBlock =
    mimeType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Data } }
      : { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64Data } };

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 512,
      messages: [
        {
          role: 'user',
          content: [fileBlock, { type: 'text', text: EXTRACTION_PROMPT }],
        },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Anthropic API error: ${res.status}`);
  }

  const json = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  const textBlock = json.content?.find((b) => b.type === 'text')?.text;
  if (!textBlock) {
    throw new Error('Empty response from vision model');
  }
  return textBlock;
}

function buildDemoMock(fileName: string): ReceiptExtraction {
  const name = fileName.toLowerCase();
  const today = new Date().toISOString().slice(0, 10);

  if (name.includes('uber') || name.includes('ola') || name.includes('flight') || name.includes('cab')) {
    return {
      amount: 485,
      currency: 'INR',
      date: today,
      vendor: name.includes('ola') ? 'Ola Cabs' : 'Uber India',
      category: 'Travel',
      // Deliberately set date confidence < 0.7 so the review UI is visible in demo
      confidence: { amount: 0.94, date: 0.62, vendor: 0.91, category: 0.96 },
      mocked: true,
    };
  }
  if (name.includes('swiggy') || name.includes('zomato') || name.includes('food') || name.includes('lunch')) {
    return {
      amount: 640,
      currency: 'INR',
      date: today,
      vendor: name.includes('zomato') ? 'Zomato' : 'Swiggy',
      category: 'Food',
      confidence: { amount: 0.92, date: 0.88, vendor: 0.65, category: 0.95 },
      mocked: true,
    };
  }
  if (name.includes('hotel') || name.includes('oyo') || name.includes('stay') || name.includes('taj')) {
    return {
      amount: 4250,
      currency: 'INR',
      date: today,
      vendor: 'Taj Ginger Hotel',
      category: 'Accommodation',
      confidence: { amount: 0.64, date: 0.89, vendor: 0.85, category: 0.93 },
      mocked: true,
    };
  }
  if (name.includes('med') || name.includes('pharma') || name.includes('apollo')) {
    return {
      amount: 320,
      currency: 'INR',
      date: today,
      vendor: 'Apollo Pharmacy',
      category: 'Medical',
      confidence: { amount: 0.91, date: 0.85, vendor: 0.61, category: 0.94 },
      mocked: true,
    };
  }
  if (name.includes('amazon') || name.includes('croma') || name.includes('usb') || name.includes('elec')) {
    return {
      amount: 1899,
      currency: 'INR',
      date: today,
      vendor: 'Amazon India',
      category: 'Electronics',
      confidence: { amount: 0.95, date: 0.9, vendor: 0.88, category: 0.66 },
      mocked: true,
    };
  }

  return {
    amount: 750,
    currency: 'INR',
    date: today,
    vendor: 'Office Mart',
    category: 'Stationery',
    confidence: { amount: 0.86, date: 0.63, vendor: 0.78, category: 0.82 },
    mocked: true,
  };
}

/**
 * Extract structured receipt fields from an uploaded image or PDF.
 * Never logs receipt contents or extracted values.
 */
export async function extractReceipt(file: {
  buffer: Buffer;
  mimeType: SupportedMime;
  fileName?: string;
}): Promise<ReceiptExtraction> {
  const isDemo = process.env.DEMO_MODE === 'true';
  const callModel = process.env.GEMINI_API_KEY
    ? callGeminiVision
    : process.env.ANTHROPIC_API_KEY
      ? callAnthropicVision
      : null;

  if (!callModel) {
    if (isDemo) return buildDemoMock(file.fileName || 'receipt');
    throw new Error('Neither GEMINI_API_KEY nor ANTHROPIC_API_KEY is configured');
  }

  try {
    const rawText = await callModel(file.buffer, file.mimeType);
    try {
      return sanitizeExtraction(parseJsonFromModelText(rawText));
    } catch {
      // Retry once on invalid JSON
      const retryText = await callModel(file.buffer, file.mimeType);
      return sanitizeExtraction(parseJsonFromModelText(retryText));
    }
  } catch (err) {
    if (isDemo) {
      return buildDemoMock(file.fileName || 'receipt');
    }
    throw err;
  }
}
