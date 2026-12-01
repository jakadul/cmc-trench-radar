/**
 * MCP server — puts live CMC market data in front of any LLM.
 * stdio transport; works with Claude Code, Codex, Cursor, OpenClaw, Hermes.
 *
 * Tools:
 *   screen_market     run screener presets over listings/latest
 *   listing_radar     new CMC listings since the local snapshot
 *   coin_quote        deep quote for symbol/id (price, cap, 1h/24h/7d)
 *   global_metrics    BTC dominance + aggregate market health
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { cmcClient } from "./cmc.js";
import { screen, fetchListings, PRESETS } from "./screener.js";
import { radar } from "./radar.js";

// .env loader (no dependency): KEY=VALUE lines, existing env wins.
const envPath = resolve(".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

const cmc = cmcClient();

function ok(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}
function fail(err) {
  return { content: [{ type: "text", text: `error: ${err.message}` }], isError: true };
}

const server = new McpServer({ name: "cmc-trench-radar", version: "1.0.0" });

server.tool(
  "screen_market",
  "Run screener presets over CoinMarketCap listings (runners, bleeding, volume_spikes, micro_caps, majors). One API call, filtered in-process.",
  {
    presets: z.array(z.enum(Object.keys(PRESETS))).optional().describe("Which presets (default: all)"),
    pages: z.number().int().min(1).max(5).optional().describe("listings pages of 100 (default 3)"),
  },
  async ({ presets, pages }) => {
    try {
      const rows = await fetchListings(cmc, { pages: pages ?? 3 });
      const out = screen(rows, presets ?? Object.keys(PRESETS));
      const counts = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
      return ok({ scanned: rows.length, counts, results: out });
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "listing_radar",
  "New assets on CoinMarketCap since the local snapshot, built on cryptocurrency/map date_added. First call seeds the baseline.",
  {
    days: z.number().int().min(1).max(365).optional().describe("window days (default 30)"),
    chain: z.string().optional().describe("filter by chain name, e.g. Solana, Base"),
  },
  async ({ days, chain }) => {
    try {
      return ok(await radar(cmc, { days: days ?? 30, chain: chain ?? null }));
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "coin_quote",
  "Deep quote from cryptocurrency/quotes/latest: price, market cap, volume, 1h/24h/7d change.",
  {
    symbol: z.string().optional().describe("e.g. BTC or BTC,ETH"),
    id: z.string().optional().describe("CMC id(s), e.g. 1,1027"),
  },
  async ({ symbol, id }) => {
    try {
      const res = await cmc.quotesLatest({ symbol, id });
      const rows = Object.values(res.data || {}).flat();
      return ok({
        count: rows.length,
        quotes: rows.map((r) => {
          const q = r.quote?.USD || {};
          return {
            id: r.id, symbol: r.symbol, name: r.name, price: q.price,
            marketCap: q.market_cap, volume24h: q.volume_24h,
            change1h: q.percent_change_1h, change24h: q.percent_change_24h, change7d: q.percent_change_7d,
            lastUpdated: q.last_updated,
          };
        }),
      });
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "global_metrics",
  "Aggregate market health from global-metrics/quotes/latest: BTC dominance, total cap/volume, active cryptos.",
  {},
  async () => {
    try {
      const res = await cmc.globalMetrics();
      const q = res.data?.quote?.USD || {};
      return ok({
        totalMarketCap: q.total_market_cap,
        totalVolume24h: q.total_volume_24h,
        btcDominance: res.data?.btc_dominance,
        ethDominance: res.data?.eth_dominance,
        activeCryptos: res.data?.active_cryptocurrencies,
        lastUpdated: q.last_updated,
      });
    } catch (e) {
      return fail(e);
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("cmc-trench-radar MCP server on stdio");