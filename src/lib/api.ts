import {
  CatalogExtraction,
  HealthStatus,
  OotdLog,
  OotdMatchDetail,
  Outfit,
  StudioCleanResponse,
  StylistRecommendation,
  WardrobeData,
  WardrobeItem,
} from '../types';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.error || `Request failed (${res.status})`,
      res.status,
      data?.code
    );
  }
  return data as T;
}

export const api = {
  getHealth: () => request<HealthStatus>('/api/health'),
  getWardrobe: () => request<WardrobeData>('/api/wardrobe'),

  createItem: (payload: Partial<WardrobeItem> & { imageDataUrl?: string }) =>
    request<{ item: WardrobeItem }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateItem: (id: string, patch: Partial<WardrobeItem>) =>
    request<{ item: WardrobeItem }>(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  incrementItemWear: (id: string, count = 1) =>
    request<{ item: WardrobeItem }>(`/api/items/${id}/wear`, {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),

  deleteItem: (id: string) =>
    request<{ ok: boolean }>(`/api/items/${id}`, { method: 'DELETE' }),

  createOutfit: (payload: {
    name: string;
    occasion?: string;
    itemIds: string[];
    notes?: string;
  }) =>
    request<{ outfit: Outfit }>('/api/outfits', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logOutfitWorn: (id: string) =>
    request<{ outfit: Outfit; items: WardrobeItem[] }>(`/api/outfits/${id}/wear`, {
      method: 'POST',
    }),

  logItemsWorn: (itemIds: string[]) =>
    request<{ items: WardrobeItem[] }>('/api/outfits/log-worn', {
      method: 'POST',
      body: JSON.stringify({ itemIds }),
    }),

  deleteOutfit: (id: string) =>
    request<{ ok: boolean }>(`/api/outfits/${id}`, { method: 'DELETE' }),

  catalogImage: (imageDataUrl: string) =>
    request<{ extracted: CatalogExtraction }>('/api/ai/catalog', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl }),
    }),

  studioClean: (payload: {
    itemId?: string;
    imageDataUrl?: string;
    existingOriginalImageUrl?: string;
    garmentHint?: string;
  }) =>
    request<StudioCleanResponse>('/api/ai/studio-clean', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  askStylist: (payload: { audioDataUrl?: string; mimeType?: string; textQuery?: string }) =>
    request<{ recommendation: StylistRecommendation }>('/api/ai/stylist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeMirrorSelfie: (payload: { imageDataUrl: string }) =>
    request<{
      outfitSummary: string;
      matchedItems: OotdMatchDetail[];
    }>('/api/ai/ootd/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmOotd: (payload: {
    imageDataUrl: string;
    caption?: string;
    outfitSummary: string;
    matchedItemIds: string[];
    matchDetails?: OotdMatchDetail[];
  }) =>
    request<{
      entry: OotdLog;
      items: WardrobeItem[];
    }>('/api/ootd/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logMirrorSelfie: (payload: { imageDataUrl: string; caption?: string }) =>
    request<{
      entry: OotdLog;
      matchedItems: OotdMatchDetail[];
      items: WardrobeItem[];
    }>('/api/ai/ootd', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOotdMatches: (id: string, matchedItemIds: string[], caption?: string) =>
    request<{ entry: OotdLog; items: WardrobeItem[] }>(`/api/ootd/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ matchedItemIds, caption }),
    }),

  deleteOotd: (id: string) =>
    request<{ items: WardrobeItem[] }>(`/api/ootd/${id}`, {
      method: 'DELETE',
    }),

  resetWardrobe: () =>
    request<WardrobeData>('/api/reset', { method: 'POST' }),
};
