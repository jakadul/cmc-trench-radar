/**
 * Listing radar — what CoinMarketCap listed recently, per chain.
 *
 * Built on GET /v1/cryptocurrency/map with date_added, diffed against a local
 * snapshot (data/known-assets.json). First run seeds the snapshot; every run
 * after that reports DELTAS = "what's new since last time".
 *
 * Why map and not listings/latest: listings/latest only carries the top N by
 * market cap, so freshly listed micro-caps never show up there. map returns
 * date_added for every asset regardless of rank — that's the whole point.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const DEFAULT_SNAPSHOT = resolve(process.env.RADAR_SNAPSHOT || "data/known-assets.json");

/** days = how far back to look on first run (baseline window). */
export async function radar(cmc, { days = 30, snapshotPath = DEFAULT_SNAPSHOT, chain = null } = {}) {
  const res = await cmc.cryptoMap({ listingStatus: "active", limit: 5000 });
  const all = (res.data || []).filter((a) => a.date_added);

  const since = Date.now() - days * 86_400_000;
  const freshWindow = all.filter((a) => Date.parse(a.date_added) >= since);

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

  let filtered = deltas;
  if (chain) {
    const c = chain.toLowerCase();
    filtered = deltas.filter(
      (a) => (a.platform?.name || "").toLowerCase().includes(c) || a.symbol.toLowerCase() === c
    );
  }

  const result = {
    firstRun,
    windowDays: days,
    totalActive: all.length,
    listedInWindow: freshWindow.length,
    newSinceSnapshot: deltas.length,
    chain: chain || null,
    items: filtered
      .sort((a, b) => Date.parse(b.date_added) - Date.parse(a.date_added))
      .slice(0, 100)
      .map((a) => ({
        id: a.id,
        symbol: a.symbol,
        name: a.name,
        slug: a.slug,
        dateAdded: a.date_added,
        chain: a.platform?.name || null,
        tokenAddress: a.platform?.token_address || null,
      })),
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