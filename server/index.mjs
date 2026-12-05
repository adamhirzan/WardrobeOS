import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  ROOT_DIR,
  UPLOADS_DIR,
  readDb,
  resetToSeed,
  computeBase64Sha256,
  findItemByImageHash,
  saveBase64Image,
  readLocalImageAsInlineData,
  addItem,
  updateItem,
  applyStudioCleanToItem,
  incrementItemWear,
  deleteItem,
  createOutfit,
  logOutfitWorn,
  logItemsWorn,
  deleteOutfit,
  createOotdLog,
  updateOotdLogItems,
  deleteOotdLog,
} from './store.mjs';
import {
  MissingApiKeyError,
  hasConfiguredApiKey,
  getModelName,
  getImageModelName,
  catalogItemFromImage,
  studioCleanGarmentImage,
  askVoiceStylist,
  matchMirrorSelfie,
} from './gemini.mjs';

const app = express();
const PORT = Number(process.env.PORT) || 8080;

app.use(express.json({ limit: '25mb' }));

// Static assets
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/starter', express.static(path.join(ROOT_DIR, 'public', 'starter')));

const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
}

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^,]*);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1].split(';')[0].trim() || 'application/octet-stream';
  return { mimeType, base64: match[2] };
}

function handleError(res, err) {
  if (err instanceof MissingApiKeyError || err?.statusCode === 503) {
    return res.status(503).json({
      error: err.message,
      code: 'MISSING_API_KEY',
    });
  }
  console.error('[WardrobeOS API Error]', err);
  const status = Number(err?.statusCode || err?.status) || 500;
  let message = err?.message || 'Unexpected server error';
  if (typeof message === 'string' && message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message);
      if (parsed?.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: message,
  });
}

// Health & status
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: hasConfiguredApiKey(),
    model: getModelName(),
    imageModel: getImageModelName(),
  });
});

// Full wardrobe snapshot
app.get('/api/wardrobe', (_req, res) => {
  try {
    const db = readDb();
    res.json(db);
  } catch (err) {
    handleError(res, err);
  }
});

// Items CRUD
app.post('/api/items', (req, res) => {
  try {
    const item = addItem(req.body || {});
    res.status(201).json({ item });
  } catch (err) {
    handleError(res, err);
  }
});

app.patch('/api/items/:id', (req, res) => {
  try {
    const item = updateItem(req.params.id, req.body || {});
    if (!item) return res.status(404).json({ error: 'Item not found' });
    res.json({ item });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/items/:id/wear', (req, res) => {
  try {
    const count = Number(req.body?.count) || 1;
    const item = incrementItemWear(req.params.id, count);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    res.json({ item });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/items/:id', (req, res) => {
  try {
    const removed = deleteItem(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Item not found' });
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// Outfits CRUD
app.post('/api/outfits', (req, res) => {
  try {
    const outfit = createOutfit(req.body || {});
    res.status(201).json({ outfit });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/outfits/:id/wear', (req, res) => {
  try {
    const result = logOutfitWorn(req.params.id);
    if (!result) return res.status(404).json({ error: 'Outfit not found' });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/outfits/log-worn', (req, res) => {
  try {
    const itemIds = Array.isArray(req.body?.itemIds) ? req.body.itemIds : [];
    const items = logItemsWorn(itemIds);
    res.json({ items });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/outfits/:id', (req, res) => {
  try {
    const removed = deleteOutfit(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Outfit not found' });
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// Gemini AI: Snap & Auto-Catalog
app.post('/api/ai/catalog', async (req, res) => {
  try {
    const parsed = parseDataUrl(req.body?.imageDataUrl);
    const imageBase64 = parsed?.base64 || req.body?.imageBase64;
    const mimeType = parsed?.mimeType || req.body?.mimeType || 'image/jpeg';

    if (!imageBase64) {
      return res.status(400).json({ error: 'Image is required for auto-cataloging' });
    }

    const db = readDb();
    const imageHash = computeBase64Sha256(imageBase64);
    const exactHashMatch = findItemByImageHash(db.items, imageHash);

    const extracted = await catalogItemFromImage({
      imageBase64,
      mimeType,
      existingItems: db.items,
    });

    const duplicateCheck = exactHashMatch
      ? {
          isDuplicate: true,
          matchedItemId: exactHashMatch.id,
          confidence: 'exact',
          reason: 'Exact same photo already exists in your wardrobe (SHA-256 match).',
        }
      : extracted.duplicateCheck;

    const matchedRecord =
      duplicateCheck.isDuplicate && duplicateCheck.matchedItemId
        ? db.items.find((it) => it.id === duplicateCheck.matchedItemId) || null
        : null;

    const matchedItem = matchedRecord
      ? {
          id: matchedRecord.id,
          name: matchedRecord.name,
          brand: matchedRecord.brand,
          size: matchedRecord.size,
          imageUrl: matchedRecord.imageUrl,
        }
      : null;

    res.json({
      extracted,
      imageHash,
      duplicateCheck,
      matchedItem,
    });
  } catch (err) {
    handleError(res, err);
  }
});

// Gemini AI: Nano Banana 2.1 Studio-Clean flat-lay photo cleanup
app.post('/api/ai/studio-clean', async (req, res) => {
  try {
    const { itemId, existingOriginalImageUrl, garmentHint } = req.body || {};

    if (itemId) {
      const db = readDb();
      const item = db.items.find((it) => it.id === itemId);
      if (!item) {
        return res.status(404).json({ error: 'Wardrobe item not found' });
      }

      const sourceInline = readLocalImageAsInlineData(item.originalImageUrl || item.imageUrl);
      if (!sourceInline) {
        return res.status(400).json({
          error: 'Could not read the original garment image from local storage.',
        });
      }

      const cleaned = await studioCleanGarmentImage({
        imageBase64: sourceInline.data,
        mimeType: sourceInline.mimeType,
        garmentHint: `${item.brand} ${item.name} (${item.color})`.trim(),
      });

      const studioImageUrl = saveBase64Image(cleaned.imageBase64, cleaned.mimeType, 'studio');
      const updatedItem = applyStudioCleanToItem(item.id, studioImageUrl);

      return res.json({
        studioImageUrl,
        originalImageUrl: updatedItem.originalImageUrl,
        item: updatedItem,
      });
    }

    const parsed = parseDataUrl(req.body?.imageDataUrl);
    const imageBase64 = parsed?.base64 || req.body?.imageBase64;
    const mimeType = parsed?.mimeType || req.body?.mimeType || 'image/jpeg';

    if (!imageBase64) {
      return res.status(400).json({ error: 'Image or itemId is required for Studio-Clean' });
    }

    const cleaned = await studioCleanGarmentImage({
      imageBase64,
      mimeType,
      garmentHint: garmentHint ? String(garmentHint).trim() : undefined,
    });

    const originalImageUrl =
      existingOriginalImageUrl || saveBase64Image(imageBase64, mimeType, 'orig');
    const studioImageUrl = saveBase64Image(cleaned.imageBase64, cleaned.mimeType, 'studio');

    return res.json({
      studioImageUrl,
      originalImageUrl,
    });
  } catch (err) {
    handleError(res, err);
  }
});

// Gemini AI: Voice Stylist + Google Search Grounding
app.post('/api/ai/stylist', async (req, res) => {
  try {
    const parsedAudio = parseDataUrl(req.body?.audioDataUrl);
    const audioBase64 = parsedAudio?.base64 || req.body?.audioBase64 || null;
    const audioMimeType =
      req.body?.mimeType || req.body?.audioMimeType || parsedAudio?.mimeType || 'audio/webm';
    const textQuery = String(req.body?.textQuery || '').trim();

    if (!audioBase64 && !textQuery) {
      return res.status(400).json({ error: 'Provide either a voice recording or a styling prompt' });
    }

    const db = readDb();
    if (db.items.length === 0) {
      return res.status(400).json({ error: 'Your wardrobe is empty. Add items first.' });
    }

    const recommendation = await askVoiceStylist({
      audioBase64,
      audioMimeType,
      textQuery,
      items: db.items,
    });

    res.json({ recommendation });
  } catch (err) {
    handleError(res, err);
  }
});

// Gemini AI: Daily Mirror Selfie Analyze (dry-run preview before user confirmation)
app.post('/api/ai/ootd/analyze', async (req, res) => {
  try {
    const { imageDataUrl } = req.body || {};
    const parsed = parseDataUrl(imageDataUrl);
    const imageBase64 = parsed?.base64 || req.body?.imageBase64;
    const mimeType = parsed?.mimeType || req.body?.mimeType || 'image/jpeg';

    if (!imageBase64 || !imageDataUrl) {
      return res.status(400).json({ error: 'Mirror selfie image is required' });
    }

    const db = readDb();
    const matchResult = await matchMirrorSelfie({
      imageBase64,
      mimeType,
      items: db.items,
      readImageFn: readLocalImageAsInlineData,
    });

    res.json({
      outfitSummary: matchResult.outfitSummary,
      matchedItems: matchResult.matchedItems,
    });
  } catch (err) {
    handleError(res, err);
  }
});

// Confirm & persist OOTD Mirror Selfie log + increment wear counts
app.post('/api/ootd/confirm', (req, res) => {
  try {
    const {
      imageDataUrl,
      caption,
      outfitSummary,
      matchedItemIds,
      matchDetails,
    } = req.body || {};

    if (!imageDataUrl) {
      return res.status(400).json({ error: 'Mirror selfie image is required' });
    }

    const detailById = new Map(
      (Array.isArray(matchDetails) ? matchDetails : [])
        .filter((d) => d?.itemId)
        .map((d) => [d.itemId, d])
    );

    const cleanIds = Array.isArray(matchedItemIds) ? [...new Set(matchedItemIds)] : [];
    const matchedItems = cleanIds.map((itemId) => {
      const existing = detailById.get(itemId);
      return existing
        ? {
            itemId,
            confidence: existing.confidence || 'high',
            reason: String(existing.reason || 'Matched by Gemini Vision'),
          }
        : {
            itemId,
            confidence: 'manual',
            reason: 'Selected by user',
          };
    });

    const { entry, items } = createOotdLog({
      imageDataUrl,
      caption,
      outfitSummary,
      matchedItems,
    });

    res.status(201).json({ entry, items });
  } catch (err) {
    handleError(res, err);
  }
});

// Gemini AI: Daily Mirror Selfie Auto-Log
app.post('/api/ai/ootd', async (req, res) => {
  try {
    const { imageDataUrl, caption } = req.body || {};
    const parsed = parseDataUrl(imageDataUrl);
    const imageBase64 = parsed?.base64 || req.body?.imageBase64;
    const mimeType = parsed?.mimeType || req.body?.mimeType || 'image/jpeg';

    if (!imageBase64 || !imageDataUrl) {
      return res.status(400).json({ error: 'Mirror selfie image is required' });
    }

    const db = readDb();
    const matchResult = await matchMirrorSelfie({
      imageBase64,
      mimeType,
      items: db.items,
      readImageFn: readLocalImageAsInlineData,
    });

    const { entry, items } = createOotdLog({
      imageDataUrl,
      caption,
      outfitSummary: matchResult.outfitSummary,
      matchedItems: matchResult.matchedItems,
    });

    res.status(201).json({
      entry,
      matchedItems: matchResult.matchedItems,
      items,
    });
  } catch (err) {
    handleError(res, err);
  }
});

app.patch('/api/ootd/:id', (req, res) => {
  try {
    const itemIds = Array.isArray(req.body?.matchedItemIds) ? req.body.matchedItemIds : [];
    const caption =
      req.body?.caption !== undefined
        ? req.body.caption
        : req.body?.occasion !== undefined
        ? req.body.occasion
        : req.body?.title;
    const result = updateOotdLogItems(req.params.id, itemIds, caption);
    if (!result) return res.status(404).json({ error: 'OOTD log not found' });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/ootd/:id', (req, res) => {
  try {
    const result = deleteOotdLog(req.params.id);
    if (!result) return res.status(404).json({ error: 'OOTD log not found' });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/reset', (_req, res) => {
  try {
    const db = resetToSeed();
    res.json(db);
  } catch (err) {
    handleError(res, err);
  }
});

// Production SPA fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/starter/')) {
    return next();
  }
  const indexHtml = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    return res.sendFile(indexHtml);
  }
  return res.status(200).send(
    'WardrobeOS API server is running. Run "npm run build" for production bundle or "npm run dev" for Vite dev mode.'
  );
});

// Ensure data directory, uploads directory, and starter wardrobe seed exist on boot
readDb();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`WardrobeOS server listening on http://localhost:${PORT} (model: ${getModelName()}, apiKey: ${hasConfiguredApiKey() ? 'configured' : 'missing'})`);
});
