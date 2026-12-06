#!/usr/bin/env node
/**
 * trench-radar CLI. Node 20+, ESM.
 *
 *   node bin/trench-radar.js screen [preset...] [--pages N]
 *   node bin/trench-radar.js radar [--days N] [--chain NAME]
 *   node bin/trench-radar.js quote BTC,ETH
 *   node bin/trench-radar.js serve         # web UI on PORT (default 8787)
 *
 * Env: CMC_API_KEY (see .env.example).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// load .env without deps
const envPath = resolve(".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

const [cmd, ...args] = process.argv.slice(2);

function flag(name, fallback = undefined) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
}

async function main() {
  const { cmcClient } = await import("../src/cmc.js");
  const { screen, fetchListings, PRESETS } = await import("../src/screener.js");
  const { radar } = await import("../src/radar.js");
  const cmc = cmcClient();

  const money = (n) =>
    n === undefined || n === null
      ? "-"
      : n >= 1e9
        ? `$${(n / 1e9).toFixed(2)}B`
        : n >= 1e6
          ? `$${(n / 1e6).toFixed(2)}M`
          : `$${n.toFixed(0)}`;
  const price = (n) =>
    n === undefined || n === null ? "-" : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(4)}`;
  const pct = (n) => (n === undefined || n === null ? "-" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);

  if (cmd === "screen") {
    const pages = Number(flag("pages", "3"));
    const wanted = args.filter((a) => !a.startsWith("--") && PRESETS[a]);
    const rows = await fetchListings(cmc, { pages });
    const results = screen(rows, wanted.length ? wanted : Object.keys(PRESETS));
    for (const [name, list] of Object.entries(results)) {
      console.log(`\n== ${PRESETS[name].label} — ${list.length} hit(s), scanned ${rows.length}`);
      for (const q of list.slice(0, 10)) {
        console.log(
          `  #${q.rank} ${q.symbol.padEnd(8)} ${q.name.slice(0, 26).padEnd(27)} ` +
            `${price(q.price).padStart(12)}  chg24h ${pct(q.percentChange24h).padStart(8)}  ` +
            `vol ${money(q.volume24h)}  mcap ${money(q.marketCap)}`
        );
      }
    }
    return;
  }

  if (cmd === "radar") {
    const out = await radar(cmc, {
      days: Number(flag("days", "30")),
      chain: flag("chain", null),
    });
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "quote") {
    const symbol = args.find((a) => !a.startsWith("--"));
    const res = await cmc.quotesLatest({ symbol });
    const rows = Object.values(res.data || {}).flat();
    for (const r of rows) {
      const q = r.quote?.USD || {};
      console.log(
        `${r.symbol} ${r.name}: $${q.price?.toFixed(6)} | mcap ${money(q.market_cap)} | ` +
          `vol24h ${money(q.volume_24h)} | 1h ${pct(q.percent_change_1h)} | ` +
          `24h ${pct(q.percent_change_24h)} | 7d ${pct(q.percent_change_7d)} | ${q.last_updated}`
      );
    }
    return;
  }

  if (cmd === "serve") {
    const { serve } = await import("../src/server.js");
    await serve();
    return;
  }

  console.log(`trench-radar — CMC API screener + listing radar

commands:
  screen [preset...] [--pages N]   presets: ${Object.keys(PRESETS).join(", ")}
  radar [--days N] [--chain NAME]  new CMC listings since data/known-assets.json
  quote BTC,ETH                    deep quotes
  serve                            web UI (PORT, default 8787)

env: CMC_API_KEY (copy .env.example -> .env)`);
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});