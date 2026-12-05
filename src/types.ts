export type Category =
  | 'Headwear'
  | 'Tops'
  | 'Bottoms'
  | 'Footwear'
  | 'Accessories';

export type AppTab = 'studio' | 'catalog' | 'analytics' | 'sizes';

export interface WardrobeItem {
  id: string;
  name: string;
  category: Category;
  brand: string;
  color: string;
  fabric: string;
  size: string;
  price: number;
  purchaseDate: string;
  wears: number;
  imageUrl: string;
  originalImageUrl?: string | null;
  imageHash?: string | null;
  notes?: string;
  createdAt: string;
  lastWornAt: string | null;
}

export interface Outfit {
  id: string;
  name: string;
  occasion?: string;
  itemIds: string[];
  notes?: string;
  createdAt: string;
}

export interface OotdMatchDetail {
  itemId: string;
  confidence: 'high' | 'medium' | 'manual' | string;
  reason: string;
}

export interface OotdLog {
  id: string;
  imageUrl: string;
  caption?: string;
  outfitSummary: string;
  matchedItemIds: string[];
  matchDetails: OotdMatchDetail[];
  loggedAt: string;
}

export interface WardrobeData {
  items: WardrobeItem[];
  outfits: Outfit[];
  ootdLogs: OotdLog[];
}

export interface HealthStatus {
  ok: boolean;
  hasApiKey: boolean;
  model: string;
  imageModel?: string;
}

export interface CatalogExtraction {
  name: string;
  category: Category;
  brand: string;
  color: string;
  fabric: string;
  size: string;
  price: number;
  notes: string;
  needsStudioClean?: boolean;
}

export interface DuplicateCheck {
  isDuplicate: boolean;
  matchedItemId: string | null;
  confidence: 'exact' | 'high' | 'possible' | 'none';
  reason: string;
}

export interface MatchedItemPreview {
  id: string;
  name: string;
  brand: string;
  size: string;
  imageUrl: string;
}

export interface CatalogResponse {
  extracted: CatalogExtraction;
  imageHash: string | null;
  duplicateCheck: DuplicateCheck;
  matchedItem: MatchedItemPreview | null;
}

export interface StudioCleanResponse {
  studioImageUrl: string;
  originalImageUrl: string;
  item?: WardrobeItem;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface StylistRecommendation {
  transcript: string;
  location: string | null;
  weatherSummary: string;
  outfitName: string;
  selectedItemIds: string[];
  reasoning: string;
  stylingTip: string;
  sources: GroundingSource[];
  searchQueries: string[];
}
