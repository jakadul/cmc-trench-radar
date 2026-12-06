/**
 * CoinMarketCap API v2 client. Node 20+, ESM, zero deps (native fetch).
 *
 * Endpoints used by this project (named explicitly for the hackathon submission):
 *   - GET /v1/cryptocurrency/listings/latest   market table: price, market cap, 24h change, volume
 *   - GET /v1/cryptocurrency/quotes/latest     single/multi coin deep quote
 *   - GET /v1/cryptocurrency/map               full asset map with date_added (listing radar)
 *   - GET /v1/cryptocurrency/info              logo/description/websites per slug
 *   - GET /v1/global-metrics/quotes/latest     BTC dominance, total market cap, fear signals
 *
 * Gotchas (measured, not guessed):
 *   - Header is `X-CMC_PRO_API_KEY`, NOT Authorization: Bearer.
 *   - listings/latest paginates with start (1-based) + limit<=100; Startup tier = 3000 credits/mo,
 *     each listings/latest call costs credits by limit band, so the screener fetches once and
 *     filters in-process instead of calling per preset.
 *   - map accepts convert/limit; it returns ALL assets including inactive when status!=active.
 */

const DEFAULT_BASE = process.env.CMC_BASE_URL || "https://pro-api.coinmarketcap.com";

export class CmcError extends Error {
  constructor(status, body) {
    super(`CMC ${status}: ${JSON.stringify(body?.status?.error_message || body)}`);
    this.status = status;
    this.body = body;
  }
}

export function cmcClient({ apiKey = process.env.CMC_API_KEY, baseUrl = DEFAULT_BASE, fetchImpl = fetch } = {}) {
  if (!apiKey) throw new Error("CMC_API_KEY missing — set it in .env (get a key at coinmarketcap.com/api)");

  async function get(path, params = {}) {
    const url = new URL(baseUrl + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    const res = await fetchImpl(url, { headers: { "X-CMC_PRO_API_KEY": apiKey, Accept: "application/json" } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new CmcError(res.status, body);
    return body;
  }

  return {
    /** Market table. convert defaults to USD. v1 only on Basic/Startup tier (v2 = 404). */
    listingsLatest({ start = 1, limit = 100, convert = "USD", sort = "market_cap", ...rest } = {}) {
      return get("/v1/cryptocurrency/listings/latest", { start, limit, convert, sort, ...rest });
    },
    /** Deep quotes by id or symbol, e.g. ids: "1,1027" or symbols: "BTC,ETH". */
    quotesLatest({ id, symbol, convert = "USD" } = {}) {
      if (!id && !symbol) throw new Error("quotesLatest needs id or symbol");
      return get("/v1/cryptocurrency/quotes/latest", { id, symbol, convert });
    },
    /** Full asset map — the source of truth for "what listed when". */
    cryptoMap({ listingStatus = "active", limit = 5000, start = 1, sort = "id" } = {}) {
      return get("/v1/cryptocurrency/map", { listingStatus, limit, start, sort });
    },
    /** Logos/descriptions/websites by slug. */
    cryptoInfo({ slug }) {
      return get("/v1/cryptocurrency/info", { slug });
    },
    /** Global market metrics: dominance, aggregate cap/volume, sentiment. */
    globalMetrics({ convert = "USD" } = {}) {
      return get("/v1/global-metrics/quotes/latest", { convert });
    },
    /** Raw passthrough for endpoints not wrapped above. */
    get,
  };
}