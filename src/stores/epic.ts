import { fetchJson } from '../http.js';
import type { GameResult } from '../types.js';

const DEFAULT_EPIC_URL =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : null;
}

function collectPromotionalOffers(groups: unknown): UnknownRecord[] {
  if (!Array.isArray(groups)) return [];

  const offers: UnknownRecord[] = [];
  for (const group of groups) {
    const promotionalOffers = asRecord(group)?.promotionalOffers;
    if (!Array.isArray(promotionalOffers)) continue;
    for (const offer of promotionalOffers) {
      const record = asRecord(offer);
      if (record) offers.push(record);
    }
  }
  return offers;
}

function toIsoDate(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function buildEpicUrl(element: UnknownRecord): string {
  const productSlug = typeof element.productSlug === 'string' ? element.productSlug : '';
  const urlSlug = typeof element.urlSlug === 'string' ? element.urlSlug : '';
  const slug = productSlug && productSlug !== '[]' ? productSlug.split('/')[0] : urlSlug || productSlug;
  return slug ? `https://store.epicgames.com/en-US/p/${slug}` : 'https://store.epicgames.com/en-US/free-games';
}

function pickEpicImage(element: UnknownRecord): string | null {
  const keyImages = Array.isArray(element.keyImages) ? element.keyImages : [];
  const preferredTypes = ['OfferImageWide', 'DieselStoreFrontWide', 'OfferImageTall', 'Thumbnail'];

  for (const type of preferredTypes) {
    for (const rawImage of keyImages) {
      const image = asRecord(rawImage);
      if (image?.type === type && typeof image.url === 'string' && image.url) {
        return image.url;
      }
    }
  }

  for (const rawImage of keyImages) {
    const url = asRecord(rawImage)?.url;
    if (typeof url === 'string' && url) return url;
  }
  return null;
}

/**
 * Parses the Epic freeGamesPromotions payload.
 *
 * Current free games require non-empty promotionalOffers and a zero discount
 * price. Upcoming games only require non-empty upcomingPromotionalOffers.
 */
export function parseEpicResponse(payload: unknown, includeUpcoming: boolean): GameResult[] {
  const elements = asRecord(
    asRecord(asRecord(asRecord(payload)?.data)?.Catalog)?.searchStore,
  )?.elements;

  if (!Array.isArray(elements)) {
    throw new Error('Unexpected Epic response: missing data.Catalog.searchStore.elements');
  }

  const currentResults: GameResult[] = [];
  const upcomingResults: GameResult[] = [];

  for (const rawElement of elements) {
    const element = asRecord(rawElement);
    if (!element || typeof element.title !== 'string' || element.title.trim() === '') continue;

    const promotions = asRecord(element.promotions);
    const currentOffers = collectPromotionalOffers(promotions?.promotionalOffers);
    const upcomingOffers = collectPromotionalOffers(promotions?.upcomingPromotionalOffers);
    const totalPrice = asRecord(asRecord(asRecord(element.price)?.totalPrice));
    const discountPrice = Number(totalPrice?.discountPrice);
    const isCurrentlyFree = currentOffers.length > 0 && discountPrice === 0;

    if (!isCurrentlyFree && !(includeUpcoming && upcomingOffers.length > 0)) continue;

    const chosenOffers = isCurrentlyFree ? currentOffers : upcomingOffers;
    const originalPriceCents = Number(totalPrice?.originalPrice);
    const originalPriceUsd =
      Number.isFinite(originalPriceCents) && originalPriceCents > 0
        ? Math.round(originalPriceCents) / 100
        : null;

    const result: GameResult = {
      store: 'epic',
      title: element.title.trim(),
      url: buildEpicUrl(element),
      originalPriceUsd,
      discountPercent: 100,
      freeUntil: toIsoDate(chosenOffers[0]?.endDate),
      imageUrl: pickEpicImage(element),
      status: isCurrentlyFree ? 'free_now' : 'upcoming',
    };
    if (isCurrentlyFree) currentResults.push(result);
    else upcomingResults.push(result);
  }

  return [...currentResults, ...upcomingResults];
}

export async function fetchEpic(includeUpcoming: boolean): Promise<GameResult[]> {
  const url = process.env.EPIC_API_URL ?? DEFAULT_EPIC_URL;
  const payload = await fetchJson(url, { connectIp: process.env.EPIC_CONNECT_IP || undefined });
  return parseEpicResponse(payload, includeUpcoming);
}
