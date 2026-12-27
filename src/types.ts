export const STORES = ['epic', 'steam', 'gog'] as const;

export type Store = (typeof STORES)[number];

export type GameStatus = 'free_now' | 'upcoming';

export interface GameResult {
  store: Store;
  title: string;
  url: string;
  originalPriceUsd: number | null;
  discountPercent: number;
  freeUntil: string | null;
  imageUrl: string | null;
  status: GameStatus;
}

export interface ActorInput {
  stores?: unknown;
  includeUpcoming?: unknown;
  maxResults?: unknown;
}

export interface NormalizedInput {
  stores: Store[];
  includeUpcoming: boolean;
  maxResults: number;
}
