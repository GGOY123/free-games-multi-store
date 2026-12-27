# Free Games Multi-Store

Find games that are **currently free to keep** on **Epic Games Store**, **Steam**, and **GOG** in one run.

The Actor queries public, unauthenticated store endpoints using a single bounded request per store per run (GOG may paginate up to 3 pages), with a 15-second timeout and a descriptive User-Agent. If one store fails, the Actor logs a warning and continues with the remaining stores.

## What it returns

One dataset item per matching game:

- **Epic Games Store** — current free promotions (`free_now`) and, optionally, upcoming free promotions (`upcoming`).
- **Steam** — 100%-off specials from Steam's public search results (`free_now`).
- **GOG** — paid games temporarily discounted to `$0.00` (`free_now`). Free-to-play titles and demos are excluded. GOG often has zero results; that is expected.

## Input

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `stores` | array of `epic`, `steam`, `gog` | `["epic", "steam", "gog"]` | Stores to query. |
| `includeUpcoming` | boolean | `false` | Include upcoming Epic free games with status `upcoming`. |
| `maxResults` | integer (1–500) | `100` | Maximum number of dataset items to push across all selected stores. |

Example input:

```json
{
  "stores": ["epic", "steam", "gog"],
  "includeUpcoming": false,
  "maxResults": 100
}
```

## Output

Each dataset item has this shape:

```json
{
  "store": "epic",
  "title": "UNBEATABLE",
  "url": "https://store.epicgames.com/en-US/p/unbeatable-e0ea49",
  "originalPriceUsd": 19.99,
  "discountPercent": 100,
  "freeUntil": "2026-12-27T16:00:00.000Z",
  "imageUrl": "https://cdn1.epicgames.com/spt-assets/.../unbeatable-1cwd2.jpg",
  "status": "free_now"
}
```

| Field | Type | Description |
| --- | --- | --- |
| `store` | `epic` \| `steam` \| `gog` | Store the game was found on. |
| `title` | string | Game title. |
| `url` | string | Store page URL. |
| `originalPriceUsd` | number \| null | Original price in USD when provided by the store; `null` when unknown (Steam or zero/unknown base price). |
| `discountPercent` | number | Always `100` for returned games. |
| `freeUntil` | ISO string \| null | Promotion end time when available (Epic); `null` otherwise. |
| `imageUrl` | string \| null | Cover/capsule image URL when available. |
| `status` | `free_now` \| `upcoming` | `upcoming` is only used for Epic games when `includeUpcoming` is enabled. |

## Pricing

This Actor uses **pay-per-event** pricing with the event name `game-result`.

- **$0.00099 per result** — **$0.99 per 1,000 results**
- Charged once per dataset item pushed to the output.
- Nothing is charged during local runs without the Apify platform.
- The price and event configuration are set in **Apify Console → Actor → Pricing** before publishing.

## Local development

Requires Node.js >= 20.

```bash
npm install
npm run build
npm test
```

Run the built Actor locally and print the dataset items as JSON to stdout:

```bash
npm start -- --local
```

Or write the items to a file:

```bash
LOCAL_OUTPUT_FILE=results.json npm start -- --local
```

`--local` / `PRINT_RESULTS=1` prints the pushed items as a JSON array, and `LOCAL_OUTPUT_FILE` writes the same JSON array to a file. When running without `--local`, the Apify SDK stores local state under `./storage` (configurable with `CRAWLEE_STORAGE_DIR`).

For testing store failure or alternate endpoints, these optional environment variables override the request targets (not needed in normal operation):

- `EPIC_API_URL`, `STEAM_SEARCH_URL`, `GOG_CATALOG_URL`
- `EPIC_CONNECT_IP`, `STEAM_CONNECT_IP`, `GOG_CONNECT_IP` (connect to a fixed IP while keeping TLS SNI/Host equal to the original hostname; useful in local environments with restricted DNS)

## Schedule + Discord webhook example

Use an Apify **Schedule** to run the Actor (for example, every day at 08:00 UTC), then add an Actor **Webhook** so new results reach a Discord channel.

1. In Discord, open the target channel → **Edit Channel → Integrations → Webhooks → New Webhook**, then copy the webhook URL. Treat this URL as a secret (never commit it).
2. In Apify Console, run this Actor once to verify output, then create a **Schedule** under **Schedules** that runs the Actor/Task on your desired cron.
3. On the Actor (or Task) in Apify Console, open **Integrations / Webhooks → Add webhook**:
   - **Event types**: `ACTOR.RUN.SUCCEEDED`
   - **Request URL**: your Discord webhook URL
   - **Request method**: `POST`
   - **Content type**: `application/json`
   - **Payload template**:

```json
{
  "content": "🎮 Free games update: https://console.apify.com/storage/datasets/{{resource.defaultDatasetId}}"
}
```

4. Save and optionally click **Test** to send a sample payload to Discord. For a richer message that lists every game, fetch the dataset items via `https://api.apify.com/v2/datasets/{{resource.defaultDatasetId}}/items` from your own small relay (or an integration platform) and POST the formatted message to the same Discord webhook URL.

## Data sources

The Actor uses only public, unauthenticated endpoints and makes one bounded request per store per run (GOG may fetch up to 3 pages):

- **Epic**: `https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US`
- **Steam**: `https://store.steampowered.com/search/results/?query&start=0&count=50&specials=1&maxprice=free&json=1&cc=us&l=en`
- **GOG**: `https://catalog.gog.com/v1/catalog?limit=48&order=desc:trending&productType=in:game&price=between:0,0&countryCode=US&locale=en-US&currencyCode=USD`

The Actor does not log in, does not bypass paywalls, and does not scrape user accounts.

## Disclaimer

This Actor is an independent project and is **not affiliated with, endorsed by, or sponsored by Epic Games, Valve/Steam, or GOG**. Prices, availability, and promotions may change at any time and are controlled by the stores. Region is set to the United States (`US`, `en-US`, `USD`). Always verify price and promotion details on the store page before claiming or purchasing. Data is provided “as is” without warranty.
