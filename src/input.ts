import { STORES, type ActorInput, type NormalizedInput, type Store } from './types.js';

const DEFAULT_MAX_RESULTS = 100;
const MAX_RESULTS_CAP = 500;

export function normalizeInput(rawInput: ActorInput | null | undefined): NormalizedInput {
  let stores: Store[] = [...STORES];

  if (Array.isArray(rawInput?.stores)) {
    const validStores = rawInput.stores.filter(
      (store): store is Store =>
        typeof store === 'string' && (STORES as readonly string[]).includes(store),
    );
    stores = [...new Set(validStores)];
  }

  const includeUpcoming =
    typeof rawInput?.includeUpcoming === 'boolean' ? rawInput.includeUpcoming : false;

  let maxResults = DEFAULT_MAX_RESULTS;
  if (typeof rawInput?.maxResults === 'number' && Number.isFinite(rawInput.maxResults)) {
    maxResults = Math.min(MAX_RESULTS_CAP, Math.max(1, Math.trunc(rawInput.maxResults)));
  }

  return { stores, includeUpcoming, maxResults };
}
