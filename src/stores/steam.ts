import { fetchJson } from '../http.js';
import type { GameResult } from '../types.js';

const DEFAULT_STEAM_URL =
  'https://store.steampowered.com/search/results/?query&start=0&count=50&specials=1&maxprice=free&json=1&cc=us&l=en';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : null;
}

export function parseSteamResponse(payload: unknown): GameResult[] {
  const items = asRecord(payload)?.items;
  if (!Array.isArray(items)) {
    throw new Error('Unexpected Steam response: missing items array');
  }

  const results: GameResult[] = [];
  const seenAppIds = new Set<string>();

  for (const rawItem of items) {
    const item = asRecord(rawItem);
    const title = typeof item?.name === 'string' ? item.name.trim() : '';
    const logo = typeof item?.logo === 'string' ? item.logo : '';
    const appId = logo.match(/\/apps\/(\d+)\//)?.[1];

    if (!title || !appId || seenAppIds.has(appId)) continue;
    seenAppIds.add(appId);

    results.push({
      store: 'steam',
      title,
      url: `https://store.steampowered.com/app/${appId}/`,
      originalPriceUsd: null,
      discountPercent: 100,
      freeUntil: null,
      imageUrl: logo || null,
      status: 'free_now',
    });
  }

  return results;
}

export async function fetchSteam(): Promise<GameResult[]> {
  const url = process.env.STEAM_SEARCH_URL ?? DEFAULT_STEAM_URL;
  const payload = await fetchJson(url, { connectIp: process.env.STEAM_CONNECT_IP || undefined });
  return parseSteamResponse(payload);
}
