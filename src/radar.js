/**
 * Listing radar — what CoinMarketCap listed recently, per chain.
 *
 * Built on GET /v1/cryptocurrency/map, diffed against a local snapshot
 * (data/known-assets.json). First run seeds the snapshot; every run after
 * that reports DELTAS = "what's new since last time".
 *
 * Why map and not listings/latest: listings/latest only carries the top N by
 * market cap, so freshly listed micro-caps never show up there. map returns
 * every asset regardless of rank (0 credits/4096) — that's the whole point.
 *
 * Listing timestamp: this API tier returns `first_historical_data` (first
 * price datapoint, ~listing date) instead of `date_added`; date_added is not
 * in this feed at all (measured: 0/5000 rows carry it).
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const DEFAULT_SNAPSHOT = resolve(process.env.RADAR_SNAPSHOT || "data/known-assets.json");

/** days = how far back to look on first run (baseline window). */
export async function radar(cmc, { days = 30, snapshotPath = DEFAULT_SNAPSHOT, chain = null } = {}) {
  const listedAt = (a) => a.date_added || a.first_historical_data;
  // paginate: sort=id asc + one page would cut the newest (highest-id) assets
  const all = [];
  for (let start = 1; ; start += 4096) {
    const res = await cmc.cryptoMap({ listingStatus: "active", limit: 4096, start });
    const page = (res.data || []).filter((a) => listedAt(a));
    all.push(...page);
    if (page.length < 4096) break;
    if (start > 40000) break; // safety
  }

  const since = Date.now() - days * 86_400_000;
  const freshWindow = all.filter((a) => Date.parse(listedAt(a)) >= since);

  let known = new Set();
  const firstRun = !existsSync(snapshotPath);
  if (!firstRun) {
    const snap = JSON.parse(readFileSync(snapshotPath, "utf8"));
    known = new Set(snap.ids || []);
  }

  const deltas = firstRun ? [] : freshWindow.filter((a) => !known.has(a.id));
  const byChain = (list) => {
    const grouped = {};
    for (const a of list) {
      const platform = a.platform?.name || "unknown";
      grouped[platform] = (grouped[platform] || 0) + 1;
    }
    return Object.entries(grouped).sort((x, y) => y[1] - x[1]);
  };

  // first run has no deltas yet — show the whole window instead of a blank board
  const source = firstRun ? freshWindow : deltas;
  let filtered = source;
  if (chain) {
    const c = chain.toLowerCase();
    filtered = source.filter(
      (a) => (a.platform?.name || "").toLowerCase().includes(c) || a.symbol.toLowerCase() === c
    );
  }

  const toItem = (a) => ({
    id: a.id,
    symbol: a.symbol,
    name: a.name,
    slug: a.slug,
    dateAdded: listedAt(a),
    chain: a.platform?.name || null,
    tokenAddress: a.platform?.token_address || null,
  });

  const result = {
    firstRun,
    windowDays: days,
    totalActive: all.length,
    listedInWindow: freshWindow.length,
    newSinceSnapshot: deltas.length,
    chain: chain || null,
    // recent = newest listings in window, ALWAYS populated (deltas or not) so the
    // dashboard never renders a blank board after the baseline seed.
    recent: freshWindow
      .slice()
      .sort((a, b) => Date.parse(listedAt(b)) - Date.parse(listedAt(a)))
      .slice(0, 30)
      .map(toItem),
    items: filtered.sort((a, b) => Date.parse(listedAt(b)) - Date.parse(listedAt(a))).slice(0, 100).map(toItem),
    windowByChain: byChain(freshWindow),
  };

  if (firstRun) {
    mkdirSync(dirname(snapshotPath), { recursive: true });
    writeFileSync(
      snapshotPath,
      JSON.stringify(
        { seededAt: new Date().toISOString(), ids: all.map((a) => a.id), count: all.length },
        null,
        2
      )
    );
    result.note = `first run: baseline snapshot seeded with ${all.length} assets — next run reports deltas`;
  } else {
    // Advance the known set with everything currently seen.
    const merged = new Set([...known, ...freshWindow.map((a) => a.id)]);
    writeFileSync(
      snapshotPath,
      JSON.stringify(
        { updatedAt: new Date().toISOString(), ids: [...merged], count: merged.size },
        null,
        2
      )
    );
    result.note = `snapshot advanced to ${merged.size} assets`;
  }

  return result;
}