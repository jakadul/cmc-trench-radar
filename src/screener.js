/**
 * Screener — one listings/latest pull, many presets evaluated in-process.
 * Presets are plain data so the MCP server, CLI and web UI share them.
 */

export const PRESETS = {
  // Runner: strong 24h momentum with real volume behind it.
  runners: {
    label: "24h Runners (chg>=10%, vol/mcap>=0.05)",
    test: (q) => q.percentChange24h >= 10 && ratio(q.volume24h, q.marketCap) >= 0.05,
    sort: (a, b) => b.percentChange24h - a.percentChange24h,
  },
  // Rug-risk dump: deep 24h bleed — exits, not entries.
  bleeding: {
    label: "24h Bleeding (chg<=-15%)",
    test: (q) => q.percentChange24h <= -15,
    sort: (a, b) => a.percentChange24h - b.percentChange24h,
  },
  // Volume spike: 24h volume outruns its own market cap (smart money moving).
  volume_spikes: {
    label: "Volume Spikes (vol/mcap>=0.25)",
    test: (q) => ratio(q.volume24h, q.marketCap) >= 0.25,
    sort: (a, b) => ratio(b.volume24h, b.marketCap) - ratio(a.volume24h, a.marketCap),
  },
  // Micro-cap ladder: under $20M cap with liquidity — degen zone.
  micro_caps: {
    label: "Micro Caps (cap 5-20M, chg>0)",
    test: (q) => q.marketCap >= 5e6 && q.marketCap <= 2e7 && q.percentChange24h > 0,
    sort: (a, b) => b.percentChange24h - a.percentChange24h,
  },
  // Blue-chip drift: large-cap directional move for context.
  majors: {
    label: "Majors (cap>=1B, |chg|>=3%)",
    test: (q) => q.marketCap >= 1e9 && Math.abs(q.percentChange24h) >= 3,
    sort: (a, b) => Math.abs(b.percentChange24h) - Math.abs(a.percentChange24h),
  },
};

function ratio(a, b) {
  return b > 0 ? a / b : 0;
}

/** Normalize a listings/latest row into a flat quote. */
export function rowToQuote(row, convert = "USD") {
  const q = row.quote?.[convert] || {};
  return {
    id: row.id,
    slug: row.slug,
    symbol: row.symbol,
    name: row.name,
    rank: row.cmc_rank,
    price: q.price,
    marketCap: q.market_cap,
    volume24h: q.volume_24h,
    percentChange1h: q.percent_change_1h,
    percentChange24h: q.percent_change_24h,
    percentChange7d: q.percent_change_7d,
    lastUpdated: q.last_updated,
  };
}

/**
 * Run every preset (or one) over already-fetched rows.
 * @param {Array} rows raw CMC listings rows
 * @param {string[]} presetNames keys of PRESETS
 */
export function screen(rows, presetNames = Object.keys(PRESETS), convert = "USD") {
  const quotes = rows.map((r) => rowToQuote(r, convert));
  const out = {};
  for (const name of presetNames) {
    const p = PRESETS[name];
    if (!p) throw new Error(`unknown preset: ${name} (have: ${Object.keys(PRESETS).join(", ")})`);
    out[name] = quotes.filter(p.test).sort(p.sort);
  }
  return out;
}

/** Fetch listings pages until limit reached (Startup tier friendly: pages of 100). */
export async function fetchListings(cmc, { pages = 3, convert = "USD" } = {}) {
  const rows = [];
  for (let i = 0; i < pages; i++) {
    const res = await cmc.listingsLatest({ start: i * 100 + 1, limit: 100, convert });
    rows.push(...(res.data || []));
  }
  return rows;
}