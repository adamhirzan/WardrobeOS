import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSeedData, CATEGORIES } from './seed.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'db.json');

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function readDb() {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedData();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      outfits: Array.isArray(parsed.outfits) ? parsed.outfits : [],
      ootdLogs: Array.isArray(parsed.ootdLogs) ? parsed.ootdLogs : [],
    };
  } catch {
    const seed = createSeedData();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
}

export function writeDb(db) {
  ensureDirs();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  return db;
}

export function resetToSeed() {
  const seed = createSeedData();
  return writeDb(seed);
}

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export function computeBase64Sha256(base64Data) {
  if (!base64Data || typeof base64Data !== 'string') return null;
  return crypto.createHash('sha256').update(Buffer.from(base64Data, 'base64')).digest('hex');
}

export function findItemByImageHash(items, targetHash) {
  if (!targetHash || !Array.isArray(items)) return null;
  const direct = items.find((it) => it.imageHash && it.imageHash === targetHash);
  if (direct) return direct;

  for (const it of items) {
    if (it.imageHash) continue;
    const inline = readLocalImageAsInlineData(it.originalImageUrl || it.imageUrl);
    if (!inline?.data) continue;
    if (computeBase64Sha256(inline.data) === targetHash) {
      return it;
    }
  }
  return null;
}

export function saveBase64Image(base64Data, mimeType = 'image/png', prefix = 'img') {
  ensureDirs();
  if (!base64Data || typeof base64Data !== 'string') {
    throw new Error('Invalid image data');
  }
  const cleanMime = String(mimeType || 'image/png').split(';')[0].toLowerCase().trim();
  const ext = MIME_TO_EXT[cleanMime] || 'png';
  const filename = `${prefix}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const outPath = path.join(UPLOADS_DIR, filename);
  const buffer = Buffer.from(base64Data, 'base64');
  fs.writeFileSync(outPath, buffer);
  return `/uploads/${filename}`;
}

export function saveDataUrlImage(dataUrlOrBase64, prefix = 'img', fallbackMime = 'image/jpeg') {
  ensureDirs();
  if (!dataUrlOrBase64 || typeof dataUrlOrBase64 !== 'string') {
    throw new Error('Invalid image data');
  }

  let mimeType = fallbackMime;
  let base64Data = dataUrlOrBase64;

  const match = dataUrlOrBase64.match(/^data:([^,]*);base64,(.+)$/);
  if (match) {
    mimeType = match[1].split(';')[0].toLowerCase().trim() || fallbackMime;
    base64Data = match[2];
  }

  return saveBase64Image(base64Data, mimeType, prefix);
}

export function readLocalImageAsInlineData(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;

  let candidatePaths = [];
  if (imageUrl.startsWith('/uploads/')) {
    const safeName = path.basename(imageUrl);
    candidatePaths = [path.join(UPLOADS_DIR, safeName)];
  } else if (imageUrl.startsWith('/starter/')) {
    const safeName = path.basename(imageUrl);
    candidatePaths = [
      path.join(ROOT_DIR, 'public', 'starter', safeName),
      path.join(ROOT_DIR, 'dist', 'starter', safeName),
    ];
  } else {
    return null;
  }

  for (const filePath of candidatePaths) {
    if (fs.existsSync(filePath)) {
      const ext = path.extname(filePath).toLowerCase();
      const mimeType = EXT_TO_MIME[ext] || 'image/png';
      const data = fs.readFileSync(filePath).toString('base64');
      return { mimeType, data };
    }
  }
  return null;
}

export function addItem(payload) {
  const db = readDb();
  const category = CATEGORIES.includes(payload.category) ? payload.category : 'Tops';
  let imageUrl = payload.imageUrl || '';
  if (!imageUrl && payload.imageDataUrl) {
    imageUrl = saveDataUrlImage(payload.imageDataUrl, 'item');
  }

  let originalImageUrl = payload.originalImageUrl || null;
  if (!originalImageUrl && payload.originalImageDataUrl) {
    originalImageUrl = saveDataUrlImage(payload.originalImageDataUrl, 'orig');
  }

  let imageHash = payload.imageHash || null;
  if (!imageHash && payload.imageDataUrl) {
    const m = String(payload.imageDataUrl).match(/^data:([^,]*);base64,(.+)$/);
    imageHash = computeBase64Sha256(m ? m[2] : payload.imageDataUrl);
  }
  if (!imageHash && (originalImageUrl || imageUrl)) {
    const inline = readLocalImageAsInlineData(originalImageUrl || imageUrl);
    if (inline?.data) {
      imageHash = computeBase64Sha256(inline.data);
    }
  }

  const item = {
    id: `item-${crypto.randomUUID().slice(0, 8)}`,
    name: String(payload.name || 'Untitled Garment').trim(),
    category,
    brand: String(payload.brand || 'Unbranded').trim(),
    color: String(payload.color || 'Neutral').trim(),
    fabric: String(payload.fabric || 'Cotton Blend').trim(),
    size: String(payload.size || 'M').trim(),
    price: Math.max(0, Number(payload.price) || 0),
    purchaseDate: String(payload.purchaseDate || new Date().toISOString().slice(0, 10)),
    wears: Math.max(0, Math.round(Number(payload.wears) || 0)),
    imageUrl,
    originalImageUrl,
    imageHash,
    notes: String(payload.notes || '').trim(),
    createdAt: new Date().toISOString(),
    lastWornAt: payload.lastWornAt || null,
  };

  db.items.unshift(item);
  writeDb(db);
  return item;
}

export function updateItem(id, patch) {
  const db = readDb();
  const idx = db.items.findIndex((it) => it.id === id);
  if (idx === -1) return null;

  const existing = db.items[idx];
  const updated = {
    ...existing,
    name: patch.name !== undefined ? String(patch.name).trim() : existing.name,
    category:
      patch.category !== undefined && CATEGORIES.includes(patch.category)
        ? patch.category
        : existing.category,
    brand: patch.brand !== undefined ? String(patch.brand).trim() : existing.brand,
    color: patch.color !== undefined ? String(patch.color).trim() : existing.color,
    fabric: patch.fabric !== undefined ? String(patch.fabric).trim() : existing.fabric,
    size: patch.size !== undefined ? String(patch.size).trim() : existing.size,
    price: patch.price !== undefined ? Math.max(0, Number(patch.price) || 0) : existing.price,
    purchaseDate:
      patch.purchaseDate !== undefined ? String(patch.purchaseDate) : existing.purchaseDate,
    wears:
      patch.wears !== undefined ? Math.max(0, Math.round(Number(patch.wears) || 0)) : existing.wears,
    imageUrl: patch.imageUrl !== undefined ? String(patch.imageUrl) : existing.imageUrl,
    originalImageUrl:
      patch.originalImageUrl !== undefined ? patch.originalImageUrl : existing.originalImageUrl,
    notes: patch.notes !== undefined ? String(patch.notes).trim() : existing.notes,
  };

  db.items[idx] = updated;
  writeDb(db);
  return updated;
}

export function applyStudioCleanToItem(id, studioImageUrl) {
  const db = readDb();
  const idx = db.items.findIndex((it) => it.id === id);
  if (idx === -1) return null;

  const existing = db.items[idx];
  const updated = {
    ...existing,
    originalImageUrl: existing.originalImageUrl || existing.imageUrl,
    imageUrl: studioImageUrl,
  };

  db.items[idx] = updated;
  writeDb(db);
  return updated;
}

export function incrementItemWear(id, count = 1) {
  const db = readDb();
  const idx = db.items.findIndex((it) => it.id === id);
  if (idx === -1) return null;

  const today = new Date().toISOString().slice(0, 10);
  db.items[idx] = {
    ...db.items[idx],
    wears: Math.max(0, (db.items[idx].wears || 0) + count),
    lastWornAt: today,
  };
  writeDb(db);
  return db.items[idx];
}

export function deleteItem(id) {
  const db = readDb();
  const before = db.items.length;
  db.items = db.items.filter((it) => it.id !== id);
  if (db.items.length === before) return false;

  db.outfits = db.outfits.map((o) => ({
    ...o,
    itemIds: o.itemIds.filter((itemId) => itemId !== id),
  }));
  db.ootdLogs = db.ootdLogs.map((log) => ({
    ...log,
    matchedItemIds: log.matchedItemIds.filter((itemId) => itemId !== id),
    matchDetails: Array.isArray(log.matchDetails)
      ? log.matchDetails.filter((m) => m.itemId !== id)
      : [],
  }));

  writeDb(db);
  return true;
}

export function createOutfit(payload) {
  const db = readDb();
  const validIds = new Set(db.items.map((it) => it.id));
  const itemIds = Array.isArray(payload.itemIds)
    ? [...new Set(payload.itemIds.filter((id) => validIds.has(id)))]
    : [];

  const outfit = {
    id: `outfit-${crypto.randomUUID().slice(0, 8)}`,
    name: String(payload.name || 'Untitled Look').trim(),
    occasion: String(payload.occasion || '').trim(),
    itemIds,
    notes: String(payload.notes || '').trim(),
    createdAt: new Date().toISOString(),
  };

  db.outfits.unshift(outfit);
  writeDb(db);
  return outfit;
}

export function logOutfitWorn(outfitId) {
  const db = readDb();
  const outfit = db.outfits.find((o) => o.id === outfitId);
  if (!outfit) return null;

  const today = new Date().toISOString().slice(0, 10);
  const idSet = new Set(outfit.itemIds);
  db.items = db.items.map((it) =>
    idSet.has(it.id)
      ? { ...it, wears: (it.wears || 0) + 1, lastWornAt: today }
      : it
  );
  writeDb(db);
  return { outfit, items: db.items };
}

export function logItemsWorn(itemIds) {
  const db = readDb();
  const today = new Date().toISOString().slice(0, 10);
  const idSet = new Set(itemIds);
  db.items = db.items.map((it) =>
    idSet.has(it.id)
      ? { ...it, wears: (it.wears || 0) + 1, lastWornAt: today }
      : it
  );
  writeDb(db);
  return db.items;
}

export function deleteOutfit(id) {
  const db = readDb();
  const before = db.outfits.length;
  db.outfits = db.outfits.filter((o) => o.id !== id);
  if (db.outfits.length === before) return false;
  writeDb(db);
  return true;
}

export function createOotdLog({ imageDataUrl, caption, outfitSummary, matchedItems }) {
  const db = readDb();
  const imageUrl = saveDataUrlImage(imageDataUrl, 'ootd');
  const validIds = new Set(db.items.map((it) => it.id));
  const cleanMatches = (matchedItems || []).filter((m) => validIds.has(m.itemId));
  const matchedItemIds = [...new Set(cleanMatches.map((m) => m.itemId))];
  const matchedSet = new Set(matchedItemIds);

  const today = new Date().toISOString().slice(0, 10);
  db.items = db.items.map((it) =>
    matchedSet.has(it.id)
      ? { ...it, wears: (it.wears || 0) + 1, lastWornAt: today }
      : it
  );

  const entry = {
    id: `ootd-${crypto.randomUUID().slice(0, 8)}`,
    imageUrl,
    caption: String(caption || '').trim(),
    outfitSummary: String(outfitSummary || '').trim(),
    matchedItemIds,
    matchDetails: cleanMatches,
    loggedAt: new Date().toISOString(),
  };

  db.ootdLogs.unshift(entry);
  writeDb(db);
  return { entry, items: db.items };
}

export function updateOotdLogItems(id, newItemIds, caption) {
  const db = readDb();
  const idx = db.ootdLogs.findIndex((l) => l.id === id);
  if (idx === -1) return null;

  const validIds = new Set(db.items.map((it) => it.id));
  const nextIds = [...new Set((newItemIds || []).filter((itemId) => validIds.has(itemId)))];
  const prevSet = new Set(db.ootdLogs[idx].matchedItemIds || []);
  const nextSet = new Set(nextIds);
  const today = new Date().toISOString().slice(0, 10);

  db.items = db.items.map((it) => {
    const wasMatched = prevSet.has(it.id);
    const isMatched = nextSet.has(it.id);
    if (!wasMatched && isMatched) {
      return { ...it, wears: (it.wears || 0) + 1, lastWornAt: today };
    }
    if (wasMatched && !isMatched) {
      return { ...it, wears: Math.max(0, (it.wears || 0) - 1) };
    }
    return it;
  });

  const existingDetails = new Map(
    (db.ootdLogs[idx].matchDetails || []).map((d) => [d.itemId, d])
  );
  const nextDetails = nextIds.map(
    (itemId) =>
      existingDetails.get(itemId) || {
        itemId,
        confidence: 'manual',
        reason: 'Adjusted by user',
      }
  );

  db.ootdLogs[idx] = {
    ...db.ootdLogs[idx],
    caption: caption !== undefined ? String(caption).trim() : db.ootdLogs[idx].caption,
    matchedItemIds: nextIds,
    matchDetails: nextDetails,
  };

  writeDb(db);
  return { entry: db.ootdLogs[idx], items: db.items };
}

export function deleteOotdLog(id) {
  const db = readDb();
  const target = db.ootdLogs.find((l) => l.id === id);
  if (!target) return null;

  const matchedSet = new Set(target.matchedItemIds || []);
  db.items = db.items.map((it) =>
    matchedSet.has(it.id)
      ? { ...it, wears: Math.max(0, (it.wears || 0) - 1) }
      : it
  );
  db.ootdLogs = db.ootdLogs.filter((l) => l.id !== id);
  writeDb(db);
  return { items: db.items };
}
