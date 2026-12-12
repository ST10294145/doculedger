// Reads an invoice or credit note with Gemini and returns clean fields
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

// Cheap model first, stronger model as the fallback
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];

const PROMPT = `You are reading a document. Reply with JSON only, no other text, using exactly these keys:
{
  "is_invoice_or_credit_note": true or false,
  "doc_type": "invoice" or "credit_note",
  "vendor": the supplier name,
  "invoice_number": the invoice or credit note number,
  "invoice_date": "YYYY-MM-DD",
  "vat_amount": the VAT or tax amount as a positive number,
  "total_amount": the total including VAT as a positive number,
  "confidence": { "vendor": 0-1, "invoice_number": 0-1, "invoice_date": 0-1, "vat_amount": 0-1, "total_amount": 0-1 }
}
Use null for anything you cannot find. Numbers have no currency symbols or spaces.
If the document is not an invoice or a credit note, set is_invoice_or_credit_note to false.`;

// Checks that the AI answer has the shape we expect
const resultSchema = z.object({
  is_invoice_or_credit_note: z.boolean(),
  doc_type: z.enum(['invoice', 'credit_note']).nullable().optional(),
  vendor: z.string().nullable().optional(),
  invoice_number: z.string().nullable().optional(),
  invoice_date: z.string().nullable().optional(),
  vat_amount: z.number().nullable().optional(),
  total_amount: z.number().nullable().optional(),
  confidence: z.record(z.string(), z.number()).optional(),
});

// Asks one model to read the file
async function callModel(model, buffer, mimeType) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: buffer.toString('base64') } },
          { text: PROMPT },
        ],
      },
    ],
    config: { responseMimeType: 'application/json' },
  });

  // Remove code fences in case the model adds them, then check the shape
  const text = response.text.replace(/```json|```/g, '').trim();
  const data = resultSchema.parse(JSON.parse(text));

  // Token counts, so we can work out the cost per document later
  const usage = response.usageMetadata || {};
  return {
    data,
    model,
    inputTokens: usage.promptTokenCount || 0,
    outputTokens:
      (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0),
  };
}

// Did the model find the main fields?
function isComplete(data) {
  if (!data.is_invoice_or_credit_note) return true;
  return Boolean(data.vendor && data.invoice_number && data.total_amount != null);
}

export async function extractFromFile(buffer, mimeType) {
  let best = null;
  let lastError;
  for (const model of MODELS) {
    try {
      const result = await callModel(model, buffer, mimeType);
      if (isComplete(result.data)) return result;
      best = result; // incomplete, so try the next model
    } catch (err) {
      lastError = err;
    }
  }
  if (best) return best;
  throw lastError || new Error('Extraction failed');
}