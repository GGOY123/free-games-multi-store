import { fetchJson } from '../http.js';
import type { GameResult } from '../types.js';

const DEFAULT_GOG_URL =
  'https://catalog.gog.com/v1/catalog?limit=48&order=desc:trending&productType=in:game&price=between:0,0&countryCode=US&locale=en-US&currencyCode=USD';
const MAX_GOG_PAGES = 3;
const GOG_PAGE_LIMIT = 48;

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : null;
}

export interface GogPage {
  results: GameResult[];
  totalPages: number | null;
  productCount: number | null;
  pageSize: number;
}

export function parseGogPage(payload: unknown): GogPage {
  const root = asRecord(payload);
  const products = root?.products;
  if (!Array.isArray(products)) {
    throw new Error('Unexpected GOG response: missing products array');
  }

  const results: GameResult[] = [];

  for (const rawProduct of products) {
    const product = asRecord(rawProduct);
    if (!product) continue;

    const price = asRecord(product.price);
    const finalMoney = asRecord(price?.finalMoney);
    const baseMoney = asRecord(price?.baseMoney);

    // Keep only paid games that are temporarily free; excludes free-to-play and demos.
    if (finalMoney?.amount !== '0.00') continue;
    const baseAmount = Number(baseMoney?.amount);
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) continue;

    const title = typeof product.title === 'string' ? product.title.trim() : '';
    const slug = typeof product.slug === 'string' ? product.slug : '';
    const storeLink = typeof product.storeLink === 'string' ? product.storeLink : '';
    const url = storeLink || (slug ? `https://www.gog.com/en/game/${slug}` : '');
    if (!title || !url) continue;

    const imageUrl =
      [product.coverHorizontal, product.coverVertical, product.logo, product.galaxyBackgroundImage].find(
        (value): value is string => typeof value === 'string' && value.length > 0,
      ) ?? null;

    results.push({
      store: 'gog',
      title,
      url,
      originalPriceUsd: Math.round(baseAmount * 100) / 100,
      discountPercent: 100,
      freeUntil: null,
      imageUrl,
      status: 'free_now',
    });
  }

  return {
    results,
    totalPages: typeof root?.pages === 'number' ? root.pages : null,
    productCount: typeof root?.productCount === 'number' ? root.productCount : null,
    pageSize: products.length,
  };
}

export async function fetchGog(maxResults: number): Promise<GameResult[]> {
  const baseUrl = process.env.GOG_CATALOG_URL ?? DEFAULT_GOG_URL;
  const results: GameResult[] = [];
  const seenUrls = new Set<string>();

  for (let page = 1; page <= MAX_GOG_PAGES; page++) {
    const url = new URL(baseUrl);
    if (page > 1) url.searchParams.set('page', String(page));

    const parsed = parseGogPage(
      await fetchJson(url.toString(), { connectIp: process.env.GOG_CONNECT_IP || undefined }),
    );

    for (const result of parsed.results) {
      if (seenUrls.has(result.url)) continue;
      seenUrls.add(result.url);
      results.push(result);
    }

    if (results.length >= maxResults) break;
    if (parsed.pageSize === 0) break;
    if (parsed.pageSize < GOG_PAGE_LIMIT) break;
    if (parsed.totalPages !== null && page >= parsed.totalPages) break;
    if (
      parsed.totalPages === null &&
      parsed.productCount !== null &&
      parsed.productCount <= page * parsed.pageSize
    ) {
      break;
    }
  }

  return results.slice(0, maxResults);
}
