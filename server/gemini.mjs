import { GoogleGenAI } from '@google/genai';
import { CATEGORIES } from './seed.mjs';

export class MissingApiKeyError extends Error {
  constructor(
    message = 'GEMINI_API_KEY is not configured. Copy .env.example to .env, add your Gemini API key, and restart the server.'
  ) {
    super(message);
    this.name = 'MissingApiKeyError';
    this.statusCode = 503;
  }
}

export function hasConfiguredApiKey() {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'your_gemini_api_key_here');
}

export function getModelName() {
  return (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
}

export function getImageModelName() {
  return (process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-2.1').trim();
}

function getClient() {
  if (!hasConfiguredApiKey()) {
    throw new MissingApiKeyError();
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
}

export function normalizeMimeType(mime, fallback = 'image/jpeg') {
  if (!mime || typeof mime !== 'string') return fallback;
  return mime.split(';')[0].trim().toLowerCase() || fallback;
}

export function extractJson(text) {
  if (!text || typeof text !== 'string') {
    throw new Error('Empty response from Gemini');
  }
  const stripped = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(stripped.slice(start, end + 1));
    }
    throw new Error('Could not parse structured JSON from Gemini response');
  }
}

function normalizeCategory(raw) {
  if (!raw || typeof raw !== 'string') return 'Tops';
  const match = CATEGORIES.find(
    (cat) => cat.toLowerCase() === raw.trim().toLowerCase()
  );
  if (match) return match;
  const lower = raw.toLowerCase();
  if (lower.includes('hat') || lower.includes('cap') || lower.includes('beanie')) return 'Headwear';
  if (lower.includes('shoe') || lower.includes('sneaker') || lower.includes('boot') || lower.includes('loafer')) return 'Footwear';
  if (lower.includes('pant') || lower.includes('trouser') || lower.includes('jean') || lower.includes('short') || lower.includes('skirt')) return 'Bottoms';
  if (lower.includes('bag') || lower.includes('belt') || lower.includes('watch') || lower.includes('glass') || lower.includes('scarf')) return 'Accessories';
  return 'Tops';
}

export async function catalogItemFromImage({ imageBase64, mimeType, existingItems = [] }) {
  const ai = getClient();
  const model = getModelName();
  const cleanMime = normalizeMimeType(mimeType, 'image/jpeg');

  const compactWardrobe = (Array.isArray(existingItems) ? existingItems : []).map((it) => ({
    id: it.id,
    brand: it.brand,
    name: it.name,
    category: it.category,
    color: it.color,
    material: it.fabric,
  }));

  const prompt = `You are a luxury fashion archivist and retail catalog specialist.
Inspect this photo of a clothing item, accessory, footwear, or retail price tag.
1. Extract the item's details accurately. If a price tag is visible, read the exact brand, item name, size, fabric composition, and price from the tag. If no price tag is visible, make a realistic retail estimate for the garment shown.
2. Check whether this uploaded photo appears to be the exact same garment already in the user's EXISTING WARDROBE below (e.g., same jersey/team/print, same brand + style + color, or exact duplicate item). Only flag a duplicate when there is a genuine visual/product match; if it is a different garment or the wardrobe is empty, set "isDuplicate": false.

EXISTING WARDROBE:
${JSON.stringify(compactWardrobe, null, 2)}

Return ONLY valid JSON with these exact keys:
{
  "name": "concise editorial item name (e.g., Relaxed Linen Overshirt)",
  "category": "strictly one of: Headwear, Tops, Bottoms, Footwear, Accessories",
  "brand": "brand name (or Unbranded if unknown)",
  "color": "primary colorway (e.g., Warm Stone, Jet Black)",
  "fabric": "estimated or tag-listed fabric composition (e.g., 100% Organic Cotton)",
  "size": "garment size on tag or best estimate (e.g., M, 32, US 10, One Size)",
  "price": 85,
  "notes": "short 1-sentence styling or silhouette note",
  "needsStudioClean": true,
  "duplicateCheck": {
    "isDuplicate": false,
    "matchedItemId": null,
    "confidence": "none",
    "reason": ""
  }
}
Rules:
- "price" must be a plain positive number (no currency symbols).
- "category" MUST be one of Headwear, Tops, Bottoms, Footwear, Accessories.
- "needsStudioClean" MUST be true if hands, arms, people, hangers, laptops, desks, or messy room/background clutter are visible; false if the garment is already cleanly presented on a plain studio background.
- "duplicateCheck.confidence" MUST be strictly one of: "exact", "high", "possible", "none".
- If "duplicateCheck.isDuplicate" is true, "duplicateCheck.matchedItemId" MUST be an exact "id" from EXISTING WARDROBE and "duplicateCheck.reason" must explain why it matched; otherwise set "matchedItemId": null, "confidence": "none", and "reason": "".`;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        inlineData: {
          mimeType: cleanMime,
          data: imageBase64,
        },
      },
      { text: prompt },
    ],
    config: {
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  });

  const parsed = extractJson(response.text);
  const priceNum = Number(String(parsed.price ?? '').replace(/[^0-9.]/g, ''));

  const validExistingIds = new Set(compactWardrobe.map((it) => it.id));
  const rawDup = parsed.duplicateCheck || {};
  const allowedConf = new Set(['exact', 'high', 'possible', 'none']);
  const rawId = typeof rawDup.matchedItemId === 'string' ? rawDup.matchedItemId.trim() : null;
  const hasValidMatch = Boolean(rawDup.isDuplicate && rawId && validExistingIds.has(rawId));
  const confidence = hasValidMatch
    ? allowedConf.has(rawDup.confidence) && rawDup.confidence !== 'none'
      ? rawDup.confidence
      : 'possible'
    : 'none';

  return {
    name: String(parsed.name || 'Cataloged Garment').trim(),
    category: normalizeCategory(parsed.category),
    brand: String(parsed.brand || 'Unbranded').trim(),
    color: String(parsed.color || 'Neutral').trim(),
    fabric: String(parsed.fabric || 'Cotton Blend').trim(),
    size: String(parsed.size || 'M').trim(),
    price: Number.isFinite(priceNum) && priceNum > 0 ? Math.round(priceNum) : 75,
    notes: String(parsed.notes || '').trim(),
    needsStudioClean: Boolean(parsed.needsStudioClean),
    duplicateCheck: {
      isDuplicate: hasValidMatch,
      matchedItemId: hasValidMatch ? rawId : null,
      confidence,
      reason: hasValidMatch ? String(rawDup.reason || 'Matches an existing wardrobe piece.').trim() : '',
    },
  };
}

export async function studioCleanGarmentImage({ imageBase64, mimeType, garmentHint }) {
  const ai = getClient();
  const model = getImageModelName();
  const cleanMime = normalizeMimeType(mimeType, 'image/jpeg');

  const prompt = `Extract ONLY the main clothing garment${garmentHint ? ` (${garmentHint})` : ''} from this input photo.
Completely remove any hands, arms, people, body parts, hangers, laptops, desks, furniture, store racks, or room background clutter.
Straighten natural folds slightly and render the exact garment as a clean flat-lay studio product photograph centered on a uniform soft off-white background (#F4F4F2) with soft, even natural studio lighting (for footwear or structured caps, render a clean centered studio product view).
Strictly preserve all original logos, crests, badges, sponsor text prints, stripes, patterns, colors, stitching, and fabric texture without altering or inventing any design elements.`;

  const timeoutMs = 55000;
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const err = new Error(
        'Studio-Clean timed out while creating the flat-lay. Your original photo and metadata are safe — please try again.'
      );
      err.statusCode = 504;
      reject(err);
    }, timeoutMs);
  });

  let response;
  try {
    response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: imageBase64,
            },
          },
          { text: prompt },
        ],
        config: {
          responseModalities: ['IMAGE', 'TEXT'],
          imageConfig: {
            aspectRatio: '1:1',
            imageSize: '1K',
          },
        },
      }),
      timeoutPromise,
    ]);
  } finally {
    clearTimeout(timeoutId);
  }

  const parts = response?.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find((p) => p?.inlineData?.data);

  if (!imagePart) {
    const err = new Error(
      'Studio-Clean could not generate a cleaned flat-lay for this photo. Your original photo has been preserved.'
    );
    err.statusCode = 502;
    throw err;
  }

  return {
    imageBase64: imagePart.inlineData.data,
    mimeType: normalizeMimeType(imagePart.inlineData.mimeType, 'image/png'),
  };
}

export async function askVoiceStylist({ audioBase64, audioMimeType, textQuery, items }) {
  const ai = getClient();
  const model = getModelName();

  const inventorySummary = items.map((it) => ({
    id: it.id,
    name: it.name,
    category: it.category,
    brand: it.brand,
    color: it.color,
    fabric: it.fabric,
    size: it.size,
    wears: it.wears,
  }));

  const prompt = `You are WardrobeOS Editorial Stylist — a sharp, warm, practical personal stylist.
${audioBase64 ? 'First, listen carefully to the user audio request and transcribe what they asked for.' : `The user typed this styling request: "${textQuery}"`}

Steps you MUST follow:
1. If the user mentions a city, location, or outdoor/travel occasion, use the Google Search tool to check the current or forecasted local weather (temperature, humidity, rain probability) for that location.
2. Build an outfit STRICTLY from the user's owned inventory below. Do NOT invent any garments that are not in this JSON list. Choose at most ONE item per category (Headwear, Tops, Bottoms, Footwear, Accessories) — pick the best combination for the weather and occasion (you can omit optional categories like Headwear or Accessories if not needed, though usually Tops + Bottoms + Footwear are essential).
3. Explain clearly why the fabrics, colors, and silhouettes work for the occasion and local weather.

OWNED WARDROBE INVENTORY:
${JSON.stringify(inventorySummary, null, 2)}

Respond ONLY with a single raw JSON object (no markdown fences, no extra prose) using these exact keys:
{
  "transcript": "exact transcription of the audio or the text query",
  "location": "detected city/location or null",
  "weatherSummary": "concise live weather summary from Google Search (e.g., 30°C, 82% humidity, light evening breeze in Singapore) or general climate note if no city was specified",
  "outfitName": "short editorial outfit title (3-5 words)",
  "selectedItemIds": ["array of exact item id strings from OWNED WARDROBE INVENTORY"],
  "reasoning": "2-3 crisp sentences explaining why these exact pieces, fabrics, and colors suit the occasion and weather",
  "stylingTip": "1 concise styling tip (e.g. cuffing sleeves, tucking, layering)"
}`;

  const contents = [];
  if (audioBase64) {
    contents.push({
      inlineData: {
        mimeType: normalizeMimeType(audioMimeType, 'audio/webm'),
        data: audioBase64,
      },
    });
  }
  contents.push({ text: prompt });

  let response;
  let searchGrounded = false;
  try {
    response = await ai.models.generateContent({
      model,
      contents,
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.3,
      },
    });
    searchGrounded = true;
  } catch (err) {
    const errMsg = String(err?.message || '');
    const isGroundingQuotaOrToolError =
      err?.status === 429 ||
      err?.statusCode === 429 ||
      /RESOURCE_EXHAUSTED|quota|googleSearch/i.test(errMsg);

    if (!isGroundingQuotaOrToolError) {
      throw err;
    }

    console.warn(
      `[WardrobeOS] Google Search grounding unavailable (429 quota); falling back to ${model} without Search tool`
    );
    response = await ai.models.generateContent({
      model,
      contents,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.3,
      },
    });
  }

  const parsed = extractJson(response.text);
  const ownedIds = new Set(items.map((it) => it.id));

  // Enforce at most 1 item per category and only owned IDs
  const seenCategories = new Set();
  const itemById = new Map(items.map((it) => [it.id, it]));
  const selectedItemIds = [];

  for (const rawId of Array.isArray(parsed.selectedItemIds) ? parsed.selectedItemIds : []) {
    if (!ownedIds.has(rawId)) continue;
    const item = itemById.get(rawId);
    if (!item || seenCategories.has(item.category)) continue;
    seenCategories.add(item.category);
    selectedItemIds.push(rawId);
  }

  const grounding = response.candidates?.[0]?.groundingMetadata;
  const sources = [];
  const seenUris = new Set();

  for (const chunk of grounding?.groundingChunks || []) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && !seenUris.has(uri)) {
      seenUris.add(uri);
      sources.push({ title: title || uri, uri });
    }
  }

  return {
    transcript: String(parsed.transcript || textQuery || 'Voice styling request').trim(),
    location: parsed.location ? String(parsed.location).trim() : null,
    weatherSummary: String(parsed.weatherSummary || 'Mild conditions considered').trim(),
    outfitName: String(parsed.outfitName || 'Curated Editorial Look').trim(),
    selectedItemIds,
    reasoning: String(parsed.reasoning || '').trim(),
    stylingTip: String(parsed.stylingTip || '').trim(),
    sources: sources.slice(0, 5),
    searchQueries: Array.isArray(grounding?.webSearchQueries)
      ? grounding.webSearchQueries.slice(0, 4)
      : [],
    searchGrounded,
  };
}

export async function matchMirrorSelfie({ imageBase64, mimeType, items, readImageFn }) {
  const ai = getClient();
  const model = getModelName();
  const cleanMime = normalizeMimeType(mimeType, 'image/jpeg');

  const contents = [
    {
      text: `You are an expert computer-vision wardrobe tracker.
The FIRST image below is a user's daily OOTD mirror selfie.
The subsequent reference images and inventory list are the garments in the user's digital wardrobe.
Carefully compare the clothing, footwear, headwear, and bags visible in the mirror selfie against the owned wardrobe items.
Pay special attention to LAYERED GARMENTS: inspect sleeves, cuffs, neckline/collar, and hem for any inner layers peeking out underneath an outer shirt, jersey, overshirt, sweater, or jacket (such as a long-sleeve undershirt, base tee, or collared shirt), and match EVERY visible inner and outer layer against the user's cataloged Tops (in addition to Bottoms, Footwear, Headwear, and Accessories).
Identify ONLY the owned items that are genuinely visible and being worn in the mirror selfie (do not guess items that are completely hidden or absent).`,
    },
    {
      inlineData: {
        mimeType: cleanMime,
        data: imageBase64,
      },
    },
  ];

  // Attach up to 16 reference item images for strong visual matching
  const visualItems = items.slice(0, 16);
  for (const item of visualItems) {
    const inline = readImageFn(item.imageUrl);
    contents.push({
      text: `OWNED ITEM REFERENCE — ID: ${item.id} | Name: ${item.name} | Category: ${item.category} | Brand: ${item.brand} | Color: ${item.color} | Fabric: ${item.fabric}`,
    });
    if (inline) {
      contents.push({ inlineData: inline });
    }
  }

  if (items.length > 16) {
    const remaining = items.slice(16).map((it) => ({
      id: it.id,
      name: it.name,
      category: it.category,
      brand: it.brand,
      color: it.color,
      fabric: it.fabric,
    }));
    contents.push({
      text: `ADDITIONAL OWNED ITEMS (text metadata): ${JSON.stringify(remaining)}`,
    });
  }

  contents.push({
    text: `Return ONLY valid JSON with these exact keys:
{
  "outfitSummary": "concise 1-sentence editorial description of the outfit in the mirror selfie",
  "matchedItems": [
    {
      "itemId": "exact item id from the owned wardrobe references",
      "confidence": "high | medium",
      "reason": "short visual reason (e.g., Ivory open-weave linen overshirt matches collar and buttons)"
    }
  ]
}
If no owned items clearly match, return "matchedItems": [].`,
  });

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  });

  const parsed = extractJson(response.text);
  const ownedIds = new Set(items.map((it) => it.id));
  const seen = new Set();
  const matchedItems = [];

  for (const match of Array.isArray(parsed.matchedItems) ? parsed.matchedItems : []) {
    if (!match?.itemId || !ownedIds.has(match.itemId) || seen.has(match.itemId)) continue;
    seen.add(match.itemId);
    matchedItems.push({
      itemId: match.itemId,
      confidence: match.confidence === 'high' ? 'high' : 'medium',
      reason: String(match.reason || 'Visual match in mirror selfie').trim(),
    });
  }

  return {
    outfitSummary: String(parsed.outfitSummary || 'Daily mirror OOTD logged.').trim(),
    matchedItems,
  };
}
