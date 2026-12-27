import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeInput } from '../src/input.js';
import { parseEpicResponse } from '../src/stores/epic.js';
import { parseGogPage } from '../src/stores/gog.js';
import { parseSteamResponse } from '../src/stores/steam.js';

describe('normalizeInput', () => {
  it('uses defaults and clamps maxResults', () => {
    assert.deepEqual(normalizeInput(null), {
      stores: ['epic', 'steam', 'gog'],
      includeUpcoming: false,
      maxResults: 100,
    });

    assert.deepEqual(
      normalizeInput({ stores: ['gog', 'bogus', 'gog'], includeUpcoming: true, maxResults: 999 }),
      {
        stores: ['gog'],
        includeUpcoming: true,
        maxResults: 500,
      },
    );
  });
});

describe('parseEpicResponse', () => {
  const payload = {
    data: {
      Catalog: {
        searchStore: {
          elements: [
            {
              title: 'Current Free',
              productSlug: 'current-free-slug',
              urlSlug: 'ignored-url-slug',
              keyImages: [
                { type: 'OfferImageTall', url: 'https://cdn.example/tall.jpg' },
                { type: 'OfferImageWide', url: 'https://cdn.example/wide.jpg' },
              ],
              price: { totalPrice: { originalPrice: 1999, discountPrice: 0 } },
              promotions: {
                promotionalOffers: [
                  {
                    promotionalOffers: [
                      { startDate: '2026-12-26T16:00:00.000Z', endDate: '2026-12-27T16:00:00.000Z' },
                    ],
                  },
                ],
                upcomingPromotionalOffers: [],
              },
            },
            {
              title: 'Upcoming Free',
              productSlug: '[]',
              urlSlug: 'upcoming-free-slug',
              keyImages: [],
              price: { totalPrice: { originalPrice: 999, discountPrice: 999 } },
              promotions: {
                promotionalOffers: [],
                upcomingPromotionalOffers: [
                  {
                    promotionalOffers: [
                      { startDate: '2026-12-27T16:00:00.000Z', endDate: '2026-12-28T16:00:00.000Z' },
                    ],
                  },
                ],
              },
            },
            {
              title: 'Discounted Not Free',
              price: { totalPrice: { originalPrice: 1999, discountPrice: 999 } },
              promotions: {
                promotionalOffers: [{ promotionalOffers: [{ endDate: '2026-12-27T16:00:00.000Z' }] }],
              },
            },
          ],
        },
      },
    },
  };

  it('returns current free games by default', () => {
    const results = parseEpicResponse(payload, false);
    assert.equal(results.length, 1);
    assert.deepEqual(results[0], {
      store: 'epic',
      title: 'Current Free',
      url: 'https://store.epicgames.com/en-US/p/current-free-slug',
      originalPriceUsd: 19.99,
      discountPercent: 100,
      freeUntil: '2026-12-27T16:00:00.000Z',
      imageUrl: 'https://cdn.example/wide.jpg',
      status: 'free_now',
    });
  });

  it('includes upcoming games when requested and falls back to urlSlug', () => {
    const results = parseEpicResponse(payload, true);
    assert.equal(results.length, 2);
    assert.equal(results[1].title, 'Upcoming Free');
    assert.equal(results[1].status, 'upcoming');
    assert.equal(results[1].url, 'https://store.epicgames.com/en-US/p/upcoming-free-slug');
    assert.equal(results[1].originalPriceUsd, 9.99);
    assert.equal(results[1].freeUntil, '2026-12-28T16:00:00.000Z');
  });

  it('throws on malformed payload', () => {
    assert.throws(() => parseEpicResponse({ data: {} }, false));
  });
});

describe('parseSteamResponse', () => {
  it('extracts app ids, deduplicates and ignores malformed items', () => {
    const results = parseSteamResponse({
      items: [
        {
          name: 'Game A',
          logo: 'https://shared.example/steam/apps/12345/abc/capsule.jpg?t=1',
        },
        {
          name: 'Game A again',
          logo: 'https://shared.example/steam/apps/12345/other.jpg',
        },
        { name: 'Missing app id', logo: 'https://shared.example/logo.jpg' },
      ],
    });

    assert.equal(results.length, 1);
    assert.deepEqual(results[0], {
      store: 'steam',
      title: 'Game A',
      url: 'https://store.steampowered.com/app/12345/',
      originalPriceUsd: null,
      discountPercent: 100,
      freeUntil: null,
      imageUrl: 'https://shared.example/steam/apps/12345/abc/capsule.jpg?t=1',
      status: 'free_now',
    });
    assert.throws(() => parseSteamResponse({}));
  });
});

describe('parseGogPage', () => {
  it('keeps only paid games discounted to zero', () => {
    const page = parseGogPage({
      pages: 3,
      productCount: 120,
      products: [
        {
          title: 'Free Promo Game',
          slug: 'free-promo-game',
          storeLink: 'https://www.gog.com/en/game/free-promo-game',
          coverHorizontal: 'https://images.example/cover.jpg',
          price: {
            finalMoney: { amount: '0.00' },
            baseMoney: { amount: '9.99' },
          },
        },
        {
          title: 'Free To Play',
          slug: 'free-to-play',
          price: {
            finalMoney: { amount: '0.00' },
            baseMoney: { amount: '0.00' },
          },
        },
        {
          title: 'Still Paid',
          slug: 'still-paid',
          price: {
            finalMoney: { amount: '4.99' },
            baseMoney: { amount: '19.99' },
          },
        },
      ],
    });

    assert.equal(page.results.length, 1);
    assert.deepEqual(page.results[0], {
      store: 'gog',
      title: 'Free Promo Game',
      url: 'https://www.gog.com/en/game/free-promo-game',
      originalPriceUsd: 9.99,
      discountPercent: 100,
      freeUntil: null,
      imageUrl: 'https://images.example/cover.jpg',
      status: 'free_now',
    });
    assert.equal(page.totalPages, 3);
    assert.throws(() => parseGogPage({}));
  });
});
