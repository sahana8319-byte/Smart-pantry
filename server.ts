import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  projectId: string;
}

function loadFirebaseProjectId(): string | null {
  try {
    const candidates = [
      path.resolve(import.meta.dirname, 'firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ];
    const configPath = candidates.find((p) => fs.existsSync(p));
    if (!configPath) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
      return null;
    }
    return parsed.projectId;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'REPLACE_ME',
  'UNDEFINED',
  'NULL',
]);

interface GeminiKeyCandidate {
  source: string;
  apiKey: string;
}

function sanitizeApiKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  // Strip accidental "KEY=value" paste from .env snippets
  const eqMatch = cleaned.match(/^[A-Z0-9_]+\s*=\s*(.+)$/);
  if (eqMatch) {
    cleaned = eqMatch[1].trim();
  }
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Remove accidental whitespace/newlines inside pasted keys
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned) return null;
  if (PLACEHOLDER_KEYS.has(cleaned.toUpperCase())) return null;
  return cleaned;
}

function resolveGeminiKeyCandidates(): GeminiKeyCandidate[] {
  const ordered: Array<[string, string | undefined]> = [
    ['GEMINI_API_KEY', process.env.GEMINI_API_KEY],
    ['SMART_PANTRY_GEMINI_KEY', process.env.SMART_PANTRY_GEMINI_KEY],
    ['GOOGLE_GEMINI_API_KEY', process.env.GOOGLE_GEMINI_API_KEY],
    ['GOOGLE_API_KEY', process.env.GOOGLE_API_KEY],
  ];
  const seenKeys = new Set<string>();
  const results: GeminiKeyCandidate[] = [];
  for (const [source, raw] of ordered) {
    const apiKey = sanitizeApiKey(raw);
    if (!apiKey || seenKeys.has(apiKey)) continue;
    seenKeys.add(apiKey);
    results.push({ source, apiKey });
  }
  return results;
}

function createGeminiClients(): Array<{ source: string; ai: GoogleGenAI }> {
  return resolveGeminiKeyCandidates().map(({ source, apiKey }) => ({
    source,
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
  }));
}

const GEMINI_MODEL_CANDIDATES = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
const GEMINI_REQUEST_TIMEOUT_MS = 10_000;
const GEMINI_TOTAL_BUDGET_MS = 24_000;

type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'MODEL_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'INVALID_JSON'
  | 'UNKNOWN_ERROR';

interface ClassifiedGeminiError {
  httpStatus: number;
  errorCode: GeminiErrorCode;
  retryable: boolean;
  message: string;
}

class GeminiStructuredError extends Error {
  code: GeminiErrorCode;
  constructor(code: GeminiErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function classifyGeminiError(err: unknown, actionLabel: string): ClassifiedGeminiError {
  if (err instanceof GeminiStructuredError && err.code === 'INVALID_JSON') {
    return {
      httpStatus: 422,
      errorCode: 'INVALID_JSON',
      retryable: true,
      message: `Gemini returned malformed structured output while trying to ${actionLabel}. Please retry once.`,
    };
  }

  const raw = err instanceof Error ? err.message : String(err);
  const upper = raw.toUpperCase();

  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED') ||
    upper.includes('401') ||
    upper.includes('403')
  ) {
    return {
      httpStatus: 401,
      errorCode: 'INVALID_API_KEY',
      retryable: false,
      message:
        'The configured Gemini API key was rejected as invalid. Please check or select a valid Gemini API key in the Google AI Studio Settings > Secrets panel (ensure Generative Language API is enabled and no extra quotes are included).',
    };
  }

  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    const isQuotaCap =
      upper.includes('QUOTA') || upper.includes('BILLING') || upper.includes('DAILY');
    if (isQuotaCap) {
      return {
        httpStatus: 429,
        errorCode: 'QUOTA_EXCEEDED',
        retryable: false,
        message:
          'Gemini API quota limit reached for your API key/project. Wait for quota reset or verify your Google AI Studio plan.',
      };
    }
    return {
      httpStatus: 429,
      errorCode: 'RATE_LIMITED',
      retryable: true,
      message: `Gemini API rate limit was hit while trying to ${actionLabel}. Please wait a few seconds and try again.`,
    };
  }

  if (upper.includes('404') || (upper.includes('MODEL') && upper.includes('NOT FOUND'))) {
    return {
      httpStatus: 500,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: false,
      message: `The configured Gemini model could not be found or accessed (${raw.slice(0, 120)}).`,
    };
  }

  if (upper.includes('TIMEOUT') || upper.includes('ETIMEDOUT') || upper.includes('ABORT')) {
    return {
      httpStatus: 500,
      errorCode: 'TIMEOUT',
      retryable: true,
      message: `Gemini timed out after ${GEMINI_REQUEST_TIMEOUT_MS / 1000}s while trying to ${actionLabel}. For very large PDFs or photos, try a smaller/clearer upload.`,
    };
  }

  if (
    upper.includes('ECONNRESET') ||
    upper.includes('ENOTFOUND') ||
    upper.includes('EAI_AGAIN') ||
    upper.includes('FETCH FAILED') ||
    upper.includes('NETWORK')
  ) {
    return {
      httpStatus: 500,
      errorCode: 'NETWORK_ERROR',
      retryable: true,
      message: `Network connection to Gemini failed while trying to ${actionLabel}. Check connectivity and retry.`,
    };
  }

  if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND')) {
    return {
      httpStatus: 500,
      errorCode: 'SERVICE_UNAVAILABLE',
      retryable: true,
      message: `Gemini upstream servers are temporarily experiencing high demand (503 UNAVAILABLE) while trying to ${actionLabel}. Automatic retries also failed; please retry in ~30 seconds.`,
    };
  }

  return {
    httpStatus: 500,
    errorCode: 'UNKNOWN_ERROR',
    retryable: false,
    message: `Could not ${actionLabel} with Gemini AI: ${raw.slice(0, 220)}`,
  };
}

function sleepWithJitter(baseMs: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 350);
  return new Promise((resolve) => setTimeout(resolve, baseMs + jitter));
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`TIMEOUT: ${label} exceeded ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const inFlightRequests = new Map<string, Promise<unknown>>();

function runDeduplicated<T>(dedupeKey: string, factory: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(dedupeKey) as Promise<T> | undefined;
  if (existing) return existing;
  const created = factory().finally(() => {
    inFlightRequests.delete(dedupeKey);
  });
  inFlightRequests.set(dedupeKey, created);
  return created;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return trimmed;
}

function parseGeminiJson<T>(rawText: string): T {
  const cleaned = stripJsonCodeFences(rawText);
  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    throw new GeminiStructuredError(
      'INVALID_JSON',
      err instanceof Error ? err.message : 'Invalid JSON from Gemini'
    );
  }
}

async function generateWithFallback(
  clients: Array<{ source: string; ai: GoogleGenAI }>,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config: Parameters<GoogleGenAI['models']['generateContent']>[0]['config'];
    actionLabel: string;
  }
) {
  let lastError: unknown = null;
  const startedAt = Date.now();

  for (let cIdx = 0; cIdx < clients.length; cIdx += 1) {
    const { source, ai } = clients[cIdx];
    let keyRejected = false;

    for (let mIdx = 0; mIdx < GEMINI_MODEL_CANDIDATES.length; mIdx += 1) {
      const model = GEMINI_MODEL_CANDIDATES[mIdx];
      const modelConfig =
        model === 'gemini-4-hydrogen'
          ? {
              ...params.config,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }
          : params.config;

      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const remainingBudget = GEMINI_TOTAL_BUDGET_MS - (Date.now() - startedAt);
        if (remainingBudget < 2000) {
          throw lastError ?? new Error('TIMEOUT: Gemini request budget exceeded');
        }
        const attemptTimeout = Math.min(GEMINI_REQUEST_TIMEOUT_MS, remainingBudget);
        try {
          return await withTimeout(
            ai.models.generateContent({
              model,
              contents: params.contents,
              config: modelConfig,
            }),
            attemptTimeout,
            `${model} ${params.actionLabel}`
          );
        } catch (err) {
          lastError = err;
          const classified = classifyGeminiError(err, params.actionLabel);
          console.warn(
            `Gemini call failed on ${model} (${source}, attempt ${attempt}/2, code=${classified.errorCode}):`,
            err instanceof Error ? err.message : err
          );

          // If this key is invalid, try the next configured key candidate if one exists
          if (classified.errorCode === 'INVALID_API_KEY') {
            keyRejected = true;
            break;
          }
          // Immediately stop on billing/daily quota exhaustion
          if (classified.errorCode === 'QUOTA_EXCEEDED') {
            throw err;
          }
          // If a model is unavailable (404) or timed out, jump immediately to the next candidate model
          if (
            classified.errorCode === 'MODEL_UNAVAILABLE' ||
            classified.errorCode === 'TIMEOUT'
          ) {
            break;
          }
          if (!classified.retryable) {
            throw err;
          }
          if (attempt < 2 && GEMINI_TOTAL_BUDGET_MS - (Date.now() - startedAt) >= 4000) {
            await sleepWithJitter(450);
          }
        }
      }

      if (keyRejected) {
        break;
      }
    }

    if (keyRejected && cIdx + 1 < clients.length) {
      console.warn(
        `Gemini API key from ${source} was rejected; trying fallback key (${clients[cIdx + 1].source}).`
      );
      continue;
    }

    // Either all keys failed with INVALID_API_KEY, or this key is valid and failed for a non-key reason (e.g. 503/429/timeout)
    throw lastError;
  }

  throw lastError;
}

interface AuthenticatedRequest extends Request {
  uid?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!adminApp) {
    res.status(500).json({
      error: 'Firebase authentication is not configured on the server yet.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Please sign in with Google or Email to use this feature.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(401).json({
        error: 'Please verify your email address before using Smart Pantry AI features.',
      });
      return;
    }
    req.uid = decoded.uid;
    next();
  } catch {
    res.status(401).json({
      error: 'Invalid or expired session token. Please sign in again.',
    });
  }
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrLoopbackIp(lower.slice('::ffff:'.length));
    }
  }
  return true;
}

const ALLOWED_BILL_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const VALID_CATEGORIES = new Set([
  'Fruits',
  'Vegetables',
  'Dairy',
  'Snacks',
  'Beverages',
  'Grains and cereals',
  'Frozen foods',
  'Meat and poultry',
  'Other groceries',
]);
const VALID_LOCATIONS = new Set([
  'Refrigerator',
  'Freezer',
  'Kitchen shelf',
  'Pantry',
  'Other',
]);

function inferCategoryFromOpenFoodFacts(tags: unknown): string {
  const joined = Array.isArray(tags) ? tags.join(' ').toLowerCase() : '';
  if (/fruit|apple|banana|berry|citrus|orange|grape|mango/.test(joined)) return 'Fruits';
  if (/vegetable|tomato|potato|onion|carrot|spinach|salad|legume/.test(joined)) return 'Vegetables';
  if (/dairy|milk|cheese|yogurt|curd|butter|cream/.test(joined)) return 'Dairy';
  if (/frozen|ice-cream/.test(joined)) return 'Frozen foods';
  if (/meat|poultry|chicken|beef|pork|fish|seafood/.test(joined)) return 'Meat and poultry';
  if (/beverage|drink|juice|soda|water|tea|coffee/.test(joined)) return 'Beverages';
  if (/cereal|grain|rice|pasta|bread|flour|oat|wheat/.test(joined)) return 'Grains and cereals';
  if (/snack|biscuit|cookie|chip|chocolate|cracker|candy/.test(joined)) return 'Snacks';
  return 'Other groceries';
}

function parseQuantityAndUnitFromText(
  productQuantity: unknown,
  productQuantityUnit: unknown,
  quantityText: unknown
): { quantity: number | null; unit: string | null } {
  if (typeof productQuantity === 'number' && Number.isFinite(productQuantity) && productQuantity > 0) {
    const unit =
      typeof productQuantityUnit === 'string' && productQuantityUnit.trim()
        ? productQuantityUnit.trim().slice(0, 24)
        : 'g';
    return { quantity: productQuantity, unit };
  }
  if (typeof quantityText === 'string' && quantityText.trim()) {
    const match = quantityText.trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)$/);
    if (match) {
      const qty = Number(match[1].replace(',', '.'));
      if (Number.isFinite(qty) && qty > 0) {
        return { quantity: qty, unit: match[2].slice(0, 24) };
      }
    }
  }
  return { quantity: null, unit: null };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // Health check (exposes non-secret readiness metadata only)
  app.get(['/api/health', '/healthz'], (_req, res) => {
    const keyCandidates = resolveGeminiKeyCandidates();
    res.json({
      ok: true,
      geminiConfigured: keyCandidates.length > 0,
      geminiKeySources: keyCandidates.map((k) => k.source),
      firebaseAdminAuthReady: Boolean(adminApp),
    });
  });

  // Stage 3 + Enhanced: Gemini AI Grocery Bill Image & Multi-Page PDF Reader
  app.post(
    '/api/receipts/extract',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const clients = createGeminiClients();
      if (clients.length === 0) {
        res.status(422).json({
          errorCode: 'MISSING_API_KEY',
          retryable: false,
          error:
            'Gemini API key is not configured on the server. Please check your API key in Google AI Studio Settings > Secrets and restart the server.',
        });
        return;
      }

      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        todayIso?: unknown;
      };

      if (
        typeof body.imageBase64 !== 'string' ||
        body.imageBase64.length < 20 ||
        body.imageBase64.length > 15_000_000
      ) {
        res.status(400).json({ error: 'Invalid or oversized grocery bill file (max 10 MB binary).' });
        return;
      }

      if (typeof body.mimeType !== 'string' || !ALLOWED_BILL_MIMES.has(body.mimeType)) {
        res.status(400).json({
          error: 'Unsupported bill format. Please upload a JPEG, PNG, WebP image or PDF document.',
        });
        return;
      }

      const todayIso =
        typeof body.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso)
          ? body.todayIso
          : new Date().toISOString().slice(0, 10);

      const cleanBase64 = body.imageBase64.replace(/^data:[^;]+;base64,/, '');
      const dedupeHash = crypto
        .createHash('sha256')
        .update(`${req.uid ?? 'anon'}:${body.mimeType}:${cleanBase64.slice(0, 4096)}:${cleanBase64.length}`)
        .digest('hex');

      const systemInstruction = `You are a meticulous, line-by-line grocery bill OCR and extraction engine for Smart Pantry.
Analyze the uploaded grocery receipt image or multi-page PDF document carefully from the very top of Page 1 to the bottom of the final page and return structured JSON matching the schema.

CRITICAL EXTRACTION RULES:
1. Extract EVERY SINGLE grocery line item printed on the bill across ALL pages. Do NOT stop after the first few items, do NOT summarize, and do NOT combine two distinct products into one entry.
2. Preserve original product names as closely as printed on the bill (do not replace printed brand/item wording with generic words unless unreadable).
3. For EACH item extract:
   - productName (exact printed name)
   - quantity (numeric count/weight purchased, e.g., 2, 1.5, 500)
   - unit (e.g., "pieces", "kg", "g", "litre", "pack", "bottle")
   - unitPrice (price per single unit/kg if shown, else null)
   - totalPrice (line total paid for that product, distinct from quantity and distinct from the overall bill grand total)
   - discount (item-level discount amount if printed, else null)
   - NEVER confuse quantity with unitPrice or totalPrice, and NEVER copy the bill's final grand total into an individual item's totalPrice.
4. Extract bill-level metadata:
   - storeName (store/supermarket name if printed, else "Grocery Store")
   - billNumber (receipt/invoice number, or "UNKNOWN" if not visible)
   - purchaseDate (YYYY-MM-DD, fallback to ${todayIso} only if absent/unreadable)
   - currency (currency symbol or code printed on the bill such as "$", "INR", "₹", "EUR", "GBP", "USD")
   - subtotal (pre-tax/pre-discount sum if printed, else null)
   - discountTotal (overall bill discount/savings if printed, else null)
   - finalBillAmount (final total paid on the bill if printed, else null)
   - billQualityWarning (short warning if the bill is blurry, cut off, skewed, faded, or partially unreadable, else null)
5. EXPIRY DATES RULE (VERY IMPORTANT):
   - Bills almost NEVER print manufacturer expiry dates. NEVER guess or fabricate a confirmed expiry date!
   - Set expiryDate to null and expiryType to "none" for every item UNLESS an expiry/best-before/use-by date is literally printed beside that item on the receipt (in which case set expiryType: "manufacturer").
   - Do NOT auto-populate guessed dates for packaged goods OR produce on bills; the user will review and enter/estimate expiry dates manually.
6. Set uncertain: true and include a brief note in "notes" if any product name, quantity, price, or tax/discount line looks blurry, cut off, or ambiguous.
7. Categorize each item strictly into one of: Fruits, Vegetables, Dairy, Snacks, Beverages, Grains and cereals, Frozen foods, Meat and poultry, Other groceries.
8. Suggest storageLocation strictly from: Refrigerator, Freezer, Kitchen shelf, Pantry, Other.`;

      try {
        const resultPayload = await runDeduplicated(`extract:${dedupeHash}`, async () => {
          const response = await generateWithFallback(clients, {
            actionLabel: 'extract the grocery bill',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: body.mimeType as string,
                    data: cleanBase64,
                  },
                },
                {
                  text: `Extract EVERY grocery item line-by-line across ALL pages, along with quantities, unit prices, line totals, item/bill discounts, subtotal, final bill amount, store name, purchase date, currency, and any readability warnings from this grocery bill. Today's date is ${todayIso}.`,
                },
              ],
            },
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  isGroceryBill: {
                    type: Type.BOOLEAN,
                    description: 'True if the uploaded image or PDF appears to be a grocery receipt/bill.',
                  },
                  rejectionReason: {
                    type: Type.STRING,
                    nullable: true,
                  },
                  billQualityWarning: {
                    type: Type.STRING,
                    nullable: true,
                  },
                  storeName: { type: Type.STRING },
                  billNumber: { type: Type.STRING },
                  purchaseDate: {
                    type: Type.STRING,
                    description: 'YYYY-MM-DD format',
                  },
                  currency: {
                    type: Type.STRING,
                    nullable: true,
                    description: 'Currency symbol or code e.g. ₹, $, USD, INR',
                  },
                  subtotal: { type: Type.NUMBER, nullable: true },
                  discountTotal: { type: Type.NUMBER, nullable: true },
                  finalBillAmount: { type: Type.NUMBER, nullable: true },
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        productName: { type: Type.STRING },
                        category: { type: Type.STRING },
                        quantity: { type: Type.NUMBER },
                        unit: { type: Type.STRING },
                        unitPrice: { type: Type.NUMBER, nullable: true },
                        totalPrice: { type: Type.NUMBER, nullable: true },
                        discount: { type: Type.NUMBER, nullable: true },
                        expiryDate: {
                          type: Type.STRING,
                          nullable: true,
                          description: 'YYYY-MM-DD ONLY if printed on bill, otherwise null',
                        },
                        expiryType: {
                          type: Type.STRING,
                          description: 'manufacturer | none',
                        },
                        storageLocation: { type: Type.STRING },
                        uncertain: { type: Type.BOOLEAN },
                        notes: { type: Type.STRING, nullable: true },
                      },
                      required: [
                        'productName',
                        'category',
                        'quantity',
                        'unit',
                        'expiryType',
                        'storageLocation',
                        'uncertain',
                      ],
                    },
                  },
                },
                required: ['isGroceryBill', 'storeName', 'billNumber', 'purchaseDate', 'items'],
              },
            },
          });

          const rawText = (response.text ?? '').trim();
          if (!rawText) {
            throw new GeminiStructuredError(
              'INVALID_JSON',
              'Gemini returned an empty response for this grocery bill.'
            );
          }

          return parseGeminiJson<{
            isGroceryBill: boolean;
            rejectionReason?: string | null;
            billQualityWarning?: string | null;
            storeName: string;
            billNumber: string;
            purchaseDate: string;
            currency?: string | null;
            subtotal?: number | null;
            discountTotal?: number | null;
            finalBillAmount?: number | null;
            items: Array<{
              productName: string;
              category: string;
              quantity: number;
              unit: string;
              unitPrice?: number | null;
              totalPrice?: number | null;
              discount?: number | null;
              expiryDate?: string | null;
              expiryType: string;
              storageLocation: string;
              uncertain?: boolean;
              notes?: string | null;
            }>;
          }>(rawText);
        });

        if (!resultPayload.isGroceryBill) {
          res.status(422).json({
            error:
              resultPayload.rejectionReason ||
              'The uploaded file does not appear to be a readable grocery receipt or bill.',
          });
          return;
        }

        const safePurchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(resultPayload.purchaseDate || '')
          ? resultPayload.purchaseDate
          : todayIso;

        const safeFinalBillAmount =
          typeof resultPayload.finalBillAmount === 'number' &&
          Number.isFinite(resultPayload.finalBillAmount) &&
          resultPayload.finalBillAmount >= 0
            ? Math.min(resultPayload.finalBillAmount, 1000000)
            : undefined;

        const itemCount = Array.isArray(resultPayload.items) ? resultPayload.items.length : 0;

        const sanitizedItems = (resultPayload.items || []).slice(0, 100).map((item) => {
          const validDate =
            typeof item.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate)
              ? item.expiryDate
              : null;
          const validType =
            validDate && item.expiryType === 'manufacturer' ? 'manufacturer' : 'none';

          const rawName = String(item.productName || 'Unknown Item').trim().slice(0, 80);
          const safeName = rawName.length >= 2 ? rawName : `${rawName || 'Item'} item`.slice(0, 80);

          const qty =
            typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
              ? Math.min(item.quantity, 100000)
              : 1;
          const totalPrice =
            typeof item.totalPrice === 'number' && Number.isFinite(item.totalPrice) && item.totalPrice >= 0
              ? Math.min(item.totalPrice, 100000)
              : undefined;
          const unitPrice =
            typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice >= 0
              ? Math.min(item.unitPrice, 100000)
              : totalPrice !== undefined && qty > 0
                ? Math.round((totalPrice / qty) * 100) / 100
                : undefined;
          const discount =
            typeof item.discount === 'number' && Number.isFinite(item.discount) && item.discount >= 0
              ? Math.min(item.discount, 100000)
              : undefined;

          let uncertain = Boolean(item.uncertain);
          let notes = typeof item.notes === 'string' ? item.notes.slice(0, 160) : undefined;

          // Guard against mistaking overall bill total for an individual line item's price
          if (
            itemCount > 1 &&
            totalPrice !== undefined &&
            safeFinalBillAmount !== undefined &&
            safeFinalBillAmount > 0 &&
            Math.abs(totalPrice - safeFinalBillAmount) < 0.02
          ) {
            uncertain = true;
            notes = notes
              ? `${notes}; verify price vs bill total`.slice(0, 160)
              : 'Verify price — matched final bill total';
          }

          // Guard against qty * unitPrice mismatch
          if (
            unitPrice !== undefined &&
            totalPrice !== undefined &&
            qty > 0 &&
            discount === undefined &&
            Math.abs(qty * unitPrice - totalPrice) > Math.max(1, totalPrice * 0.25)
          ) {
            uncertain = true;
            notes = notes
              ? `${notes}; verify qty × unit price`.slice(0, 160)
              : 'Verify quantity vs unit/total price';
          }

          return {
            productName: safeName,
            category: VALID_CATEGORIES.has(item.category) ? item.category : 'Other groceries',
            quantity: qty,
            unit: String(item.unit || 'pieces').trim().slice(0, 24) || 'pieces',
            unitPrice,
            price: totalPrice,
            discount,
            purchaseDate: safePurchaseDate,
            expiryDate: validType === 'none' ? null : validDate,
            expiryType: validType,
            storageLocation: VALID_LOCATIONS.has(item.storageLocation)
              ? item.storageLocation
              : 'Refrigerator',
            uncertain,
            notes,
          };
        });

        const safeBillNumber =
          resultPayload.billNumber && resultPayload.billNumber !== 'UNKNOWN'
            ? String(resultPayload.billNumber).trim().slice(0, 64)
            : `AI-${Date.now()}`;

        const itemsSum =
          Math.round(sanitizedItems.reduce((sum, item) => sum + (item.price ?? 0), 0) * 100) / 100;

        res.json({
          storeName: String(resultPayload.storeName || 'Grocery Store').trim().slice(0, 100),
          billNumber: safeBillNumber,
          purchaseDate: safePurchaseDate,
          currency:
            typeof resultPayload.currency === 'string' && resultPayload.currency.trim()
              ? resultPayload.currency.trim().slice(0, 12)
              : undefined,
          subtotal:
            typeof resultPayload.subtotal === 'number' &&
            Number.isFinite(resultPayload.subtotal) &&
            resultPayload.subtotal >= 0
              ? Math.min(resultPayload.subtotal, 1000000)
              : itemsSum,
          discountTotal:
            typeof resultPayload.discountTotal === 'number' &&
            Number.isFinite(resultPayload.discountTotal) &&
            resultPayload.discountTotal >= 0
              ? Math.min(resultPayload.discountTotal, 1000000)
              : undefined,
          finalBillAmount: safeFinalBillAmount ?? itemsSum,
          billQualityWarning:
            typeof resultPayload.billQualityWarning === 'string' &&
            resultPayload.billQualityWarning.trim()
              ? resultPayload.billQualityWarning.trim().slice(0, 240)
              : undefined,
          items: sanitizedItems,
        });
      } catch (err) {
        const classified = classifyGeminiError(err, 'extract the grocery bill');
        console.error(
          `Gemini bill extraction error (${classified.errorCode}):`,
          err instanceof Error ? err.message : err
        );
        res.status(classified.httpStatus).json({
          error: classified.message,
          errorCode: classified.errorCode,
          retryable: classified.retryable,
        });
      }
    }
  );

  // Barcode Lookup via Open Food Facts (no invented price or expiry date)
  app.post(
    '/api/products/lookup-barcode',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as { barcode?: unknown };
      const rawCode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
      if (!/^[0-9A-Za-z\-]{4,32}$/.test(rawCode)) {
        res.status(400).json({ error: 'Invalid barcode format. Expected 4–32 alphanumeric digits.' });
        return;
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const upstream = await fetch(
          `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(rawCode)}.json`,
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'SmartPantryAcademicProject/1.0',
            },
            signal: controller.signal,
          }
        );
        clearTimeout(timer);

        if (!upstream.ok) {
          res.json({
            found: false,
            barcode: rawCode,
            message: 'Barcode lookup service could not find this product. Please enter its details manually.',
          });
          return;
        }

        const payload = (await upstream.json()) as {
          status?: number;
          product?: {
            product_name?: string;
            product_name_en?: string;
            brands?: string;
            categories_tags?: string[];
            product_quantity?: number;
            product_quantity_unit?: string;
            quantity?: string;
            image_front_small_url?: string;
          };
        };

        if (payload.status !== 1 || !payload.product) {
          res.json({
            found: false,
            barcode: rawCode,
            message:
              'Barcode scanned successfully, but no matching item was found in the Open Food Facts database. Enter product details manually.',
          });
          return;
        }

        const p = payload.product;
        const namePart = (p.product_name_en || p.product_name || '').trim();
        const brandPart = (p.brands || '').split(',')[0]?.trim();
        const fullName =
          brandPart && namePart && !namePart.toLowerCase().includes(brandPart.toLowerCase())
            ? `${brandPart} ${namePart}`
            : namePart || brandPart || '';

        if (!fullName) {
          res.json({
            found: false,
            barcode: rawCode,
            message: 'Product record exists in barcode database without a readable name. Please fill in manually.',
          });
          return;
        }

        const { quantity, unit } = parseQuantityAndUnitFromText(
          p.product_quantity,
          p.product_quantity_unit,
          p.quantity
        );
        const category = inferCategoryFromOpenFoodFacts(p.categories_tags);

        res.json({
          found: true,
          barcode: rawCode,
          productName: fullName.slice(0, 80),
          brand: brandPart ? brandPart.slice(0, 50) : undefined,
          category,
          quantity,
          unit,
          imageUrl: typeof p.image_front_small_url === 'string' ? p.image_front_small_url : undefined,
        });
      } catch {
        res.json({
          found: false,
          barcode: rawCode,
          message:
            'Could not reach Open Food Facts product database right now. Barcode captured—enter product details manually.',
        });
      }
    }
  );

  // Stage 3: Authorized Receipt-Data URL Resolver (SSRF-hardened)
  app.post(
    '/api/receipts/fetch-authorized',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as { url?: unknown };
      if (typeof body.url !== 'string' || body.url.length > 1024) {
        res.status(400).json({ error: 'Invalid receipt URL.' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(body.url);
      } catch {
        res.status(400).json({ error: 'Malformed URL in QR code.' });
        return;
      }

      if (parsedUrl.protocol !== 'https:') {
        res.status(400).json({
          error: 'Only secure HTTPS authorized receipt URLs are supported.',
        });
        return;
      }

      const hostname = parsedUrl.hostname.toLowerCase();
      if (
        hostname === 'localhost' ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal') ||
        net.isIP(hostname) !== 0
      ) {
        res.status(400).json({ error: 'Private or local network URLs are not permitted.' });
        return;
      }

      try {
        const resolved = await dns.lookup(hostname, { all: true });
        if (resolved.length === 0 || resolved.some((addr) => isPrivateOrLoopbackIp(addr.address))) {
          res.status(400).json({ error: 'Receipt host resolved to a restricted address.' });
          return;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const upstream = await fetch(parsedUrl.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: controller.signal,
        });
        clearTimeout(timer);

        const contentType = upstream.headers.get('content-type') || '';
        if (!upstream.ok || !contentType.includes('application/json')) {
          res.status(422).json({
            error:
              'This QR URL points to a standard webpage rather than an authorized Smart Pantry JSON receipt endpoint. Try uploading a photo of the paper bill in the AI Bill Image & PDF Reader tab instead.',
          });
          return;
        }

        const text = await upstream.text();
        if (text.length > 100_000) {
          res.status(413).json({ error: 'Receipt payload exceeded 100KB limit.' });
          return;
        }

        const payload = JSON.parse(text) as Record<string, unknown>;
        if (payload.format !== 'SMART_PANTRY_RECEIPT_V1' || !Array.isArray(payload.items)) {
          res.status(422).json({
            error:
              'The endpoint returned JSON, but it does not match the authorized Smart Pantry receipt format.',
          });
          return;
        }

        res.json(payload);
      } catch {
        res.status(422).json({
          error:
            'Could not retrieve structured receipt data from that URL. Many store QR codes link to marketing websites or payment portals—try scanning a printed bill photo with AI Bill Image & PDF Reader.',
        });
      }
    }
  );

  // Stage 4 + Enhanced: Gemini AI Expiring-First Recipe Suggestions
  app.post(
    '/api/recipes/suggest',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const clients = createGeminiClients();
      if (clients.length === 0) {
        res.status(422).json({
          errorCode: 'MISSING_API_KEY',
          retryable: false,
          error:
            'Gemini API key is not configured on the server. Please check your API key in Google AI Studio Settings > Secrets and restart the server.',
        });
        return;
      }

      const body = req.body as {
        ingredients?: unknown;
        dietaryPreference?: unknown;
        mealType?: unknown;
        maxPrepMinutes?: unknown;
        excludeRecipeNames?: unknown;
        todayIso?: unknown;
      };

      if (!Array.isArray(body.ingredients)) {
        res.status(400).json({ error: 'Ingredients list must be an array.' });
        return;
      }

      const todayIso =
        typeof body.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso)
          ? body.todayIso
          : new Date().toISOString().slice(0, 10);

      const dietaryPreference =
        typeof body.dietaryPreference === 'string' && body.dietaryPreference.trim().length > 0
          ? body.dietaryPreference.trim().slice(0, 60)
          : 'Any';

      const mealType =
        typeof body.mealType === 'string' && body.mealType.trim().length > 0
          ? body.mealType.trim().slice(0, 40)
          : 'Any';

      const maxPrepMinutes =
        typeof body.maxPrepMinutes === 'number' && Number.isFinite(body.maxPrepMinutes) && body.maxPrepMinutes > 0
          ? Math.round(body.maxPrepMinutes)
          : null;

      const excludeRecipeNames = Array.isArray(body.excludeRecipeNames)
        ? body.excludeRecipeNames.map((n) => String(n).slice(0, 120)).slice(0, 12)
        : [];

      interface SafeIngredientInput {
        productName: string;
        quantity: number;
        unit: string;
        expiryDate: string | null;
        daysUntilExpiry: number | null;
        freshnessStatus?: string;
        category: string;
      }

      const safeIngredients: SafeIngredientInput[] = [];
      for (const raw of body.ingredients.slice(0, 60)) {
        if (!raw || typeof raw !== 'object') continue;
        const entry = raw as Record<string, unknown>;
        const productName =
          typeof entry.productName === 'string' ? entry.productName.trim().slice(0, 80) : '';
        if (!productName) continue;

        const daysUntilExpiry =
          typeof entry.daysUntilExpiry === 'number' && Number.isFinite(entry.daysUntilExpiry)
            ? entry.daysUntilExpiry
            : null;
        const expiryDate =
          typeof entry.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.expiryDate)
            ? entry.expiryDate
            : null;
        const freshnessStatus =
          typeof entry.freshnessStatus === 'string' ? entry.freshnessStatus.slice(0, 32) : undefined;

        // Strictly exclude any expired or spoiled ingredients on the server
        if (daysUntilExpiry !== null && daysUntilExpiry < 0) continue;
        if (expiryDate !== null && expiryDate < todayIso) continue;
        if (freshnessStatus === 'Past Estimated Date') continue;

        safeIngredients.push({
          productName,
          quantity:
            typeof entry.quantity === 'number' && entry.quantity > 0 ? entry.quantity : 1,
          unit:
            typeof entry.unit === 'string' && entry.unit.trim()
              ? entry.unit.trim().slice(0, 24)
              : 'pieces',
          expiryDate,
          daysUntilExpiry,
          freshnessStatus,
          category:
            typeof entry.category === 'string' && VALID_CATEGORIES.has(entry.category)
              ? entry.category
              : 'Other groceries',
        });
      }

      if (safeIngredients.length === 0) {
        res.status(400).json({
          error:
            'No active non-expired ingredients are available to suggest recipes. Add fresh groceries to your pantry first.',
        });
        return;
      }

      // Prioritize Needs Attention / Use Soon produce and lowest daysUntilExpiry first
      safeIngredients.sort((a, b) => {
        const aAttn = a.freshnessStatus === 'Needs Attention' ? 0 : a.freshnessStatus === 'Use Soon' ? 1 : 2;
        const bAttn = b.freshnessStatus === 'Needs Attention' ? 0 : b.freshnessStatus === 'Use Soon' ? 1 : 2;
        if (aAttn !== bAttn) return aAttn - bAttn;
        return (a.daysUntilExpiry ?? 999) - (b.daysUntilExpiry ?? 999);
      });
      const topIngredients = safeIngredients.slice(0, 30);

      const recipeDedupeHash = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            uid: req.uid ?? 'anon',
            mealType,
            dietaryPreference,
            maxPrepMinutes,
            excludeRecipeNames,
            topIngredients,
          })
        )
        .digest('hex');

      const systemInstruction = `You are a culinary food-waste reduction assistant for Smart Pantry.
Suggest 3 practical, home-cookable recipes built around the user's actual pantry inventory, prioritizing items with "Needs Attention", "Use Soon", or lowest daysUntilExpiry.

STRICT RULES:
1. Meal Type Filter: ${mealType} (if not "Any", all 3 recipes MUST fit ${mealType}).
2. Dietary Filter: ${dietaryPreference} (if "Vegetarian", strictly NO meat, poultry, fish, or eggs unless vegetarian-appropriate; if "Non-Vegetarian", may include meat/poultry/eggs/fish if appropriate; if "Vegan", strictly plant-based).
3. Preparation Time Filter: ${maxPrepMinutes ? `Total prep + cooking time MUST be <= ${maxPrepMinutes} minutes` : 'Keep prep & cooking practical'}.
4. Do NOT repeat any of these previously suggested recipes: ${excludeRecipeNames.length > 0 ? excludeRecipeNames.join('; ') : 'None'}.
5. Never invent unavailable pantry items as already available! Separate:
   - "availableIngredients": items from the user's actual pantry list with realistic quantities (e.g. "2 ripe tomatoes (from pantry)").
   - "missingIngredients": every required item NOT in the pantry list with clear quantities (e.g. "1 tbsp olive oil (missing)").
6. Include practical "substitutions" (e.g. "No yogurt? Use buttermilk or lemon + milk") when missing ingredients exist.
7. Include both prepTimeMinutes and cookTimeMinutes, usesExpiringIngredients, and clear numbered step-by-step instructions.`;

      try {
        const parsed = await runDeduplicated(`recipes:${recipeDedupeHash}`, async () => {
          const response = await generateWithFallback(clients, {
            actionLabel: 'generate recipe suggestions',
            contents: [
              {
                text: `Meal Type: ${mealType}
Dietary Preference: ${dietaryPreference}
Max Prep/Total Time: ${maxPrepMinutes ? `${maxPrepMinutes} minutes` : 'Flexible'}
Active non-expired pantry ingredients (prioritized by urgency):
${JSON.stringify(topIngredients, null, 2)}`,
              },
            ],
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  recipes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        recipeName: { type: Type.STRING },
                        mealType: { type: Type.STRING },
                        prepTimeMinutes: { type: Type.NUMBER },
                        cookTimeMinutes: { type: Type.NUMBER },
                        usesExpiringIngredients: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        availableIngredients: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        missingIngredients: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        substitutions: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        instructions: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                      },
                      required: [
                        'recipeName',
                        'mealType',
                        'prepTimeMinutes',
                        'cookTimeMinutes',
                        'usesExpiringIngredients',
                        'availableIngredients',
                        'missingIngredients',
                        'substitutions',
                        'instructions',
                      ],
                    },
                  },
                },
                required: ['recipes'],
              },
            },
          });

          const rawText = (response.text ?? '').trim();
          if (!rawText) {
            throw new GeminiStructuredError(
              'INVALID_JSON',
              'Gemini returned an empty recipe response.'
            );
          }

          return parseGeminiJson<{
            recipes?: Array<{
              recipeName?: string;
              mealType?: string;
              prepTimeMinutes?: number;
              cookTimeMinutes?: number;
              usesExpiringIngredients?: string[];
              availableIngredients?: string[];
              requiredIngredients?: string[];
              missingIngredients?: string[];
              substitutions?: string[];
              instructions?: string[];
            }>;
          }>(rawText);
        });

        const recipes = Array.isArray(parsed.recipes)
          ? parsed.recipes.slice(0, 4).map((r) => ({
              recipeName: String(r.recipeName || 'Pantry Rescue Meal').slice(0, 120),
              mealType: String(r.mealType || mealType).slice(0, 40),
              prepTimeMinutes:
                typeof r.prepTimeMinutes === 'number' && r.prepTimeMinutes > 0
                  ? Math.round(r.prepTimeMinutes)
                  : 10,
              cookTimeMinutes:
                typeof r.cookTimeMinutes === 'number' && r.cookTimeMinutes >= 0
                  ? Math.round(r.cookTimeMinutes)
                  : 15,
              usesExpiringIngredients: Array.isArray(r.usesExpiringIngredients)
                ? r.usesExpiringIngredients.map(String).slice(0, 10)
                : [],
              availableIngredients: Array.isArray(r.availableIngredients)
                ? r.availableIngredients.map(String).slice(0, 16)
                : Array.isArray(r.requiredIngredients)
                  ? r.requiredIngredients.map(String).slice(0, 16)
                  : [],
              missingIngredients: Array.isArray(r.missingIngredients)
                ? r.missingIngredients.map(String).slice(0, 14)
                : [],
              substitutions: Array.isArray(r.substitutions)
                ? r.substitutions.map(String).slice(0, 10)
                : [],
              instructions: Array.isArray(r.instructions)
                ? r.instructions.map(String).slice(0, 12)
                : [],
            }))
          : [];

        res.json({ recipes });
      } catch (err) {
        const classified = classifyGeminiError(err, 'generate recipe suggestions');
        console.error(
          `Gemini recipe suggestion error (${classified.errorCode}):`,
          err instanceof Error ? err.message : err
        );
        res.status(classified.httpStatus).json({
          error: classified.message,
          errorCode: classified.errorCode,
          retryable: classified.retryable,
        });
      }
    }
  );

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.get('/Smart_Pantry_Review_1_BMSITM.pptx', (_req, res, next) => {
    const candidates = [
      path.resolve(import.meta.dirname, 'public', 'Smart_Pantry_Review_1_BMSITM.pptx'),
      path.resolve(process.cwd(), 'public', 'Smart_Pantry_Review_1_BMSITM.pptx'),
      path.resolve(import.meta.dirname, 'dist', 'Smart_Pantry_Review_1_BMSITM.pptx'),
    ];
    const filePath = candidates.find((p) => fs.existsSync(p));
    if (!filePath) {
      next();
      return;
    }
    res.type('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    res.download(filePath, 'Smart_Pantry_Review_1_BMSITM.pptx');
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = fs.existsSync(path.resolve(import.meta.dirname, 'dist'))
      ? path.resolve(import.meta.dirname, 'dist')
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Internal server error.';
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).send(message);
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Pantry server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
