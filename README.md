# CMC Trench Radar

**Screener + new-listing radar + MCP tools on the CoinMarketCap API.**
*Build with CMC API Hackathon Round 2 — track: Markets and Trading Tools.*

A degen trader opens five tabs and still misses what listed this morning.
Trench Radar collapses that into one command, one dashboard, and one MCP toolset
any LLM can call: what's pumping, what's bleeding, what volume is actually moving,
and **what CoinMarketCap listed since yesterday** — built on `date_added`, not vibes.

## Why it exists

`/v2/cryptocurrency/listings/latest` only carries the top N by market cap, so freshly
listed micro-caps never appear there. `/v1/cryptocurrency/map` returns `date_added` for
**every** active asset regardless of rank. Diffing the map against a local snapshot is
the only cheap way to answer "what's new on CMC" — that diff is the radar.

## What's in the box

| Surface | Command | CMC endpoints |
| --- | --- | --- |
| CLI screener | `npx trench-radar screen` | `GET /v2/cryptocurrency/listings/latest` |
| Listing radar | `npx trench-radar radar --days 30` | `GET /v1/cryptocurrency/map` |
| Deep quotes | `npx trench-radar quote BTC,ETH` | `GET /v1/cryptocurrency/quotes/latest` |
| Web dashboard | `npm start` → `localhost:8787` | listings + `GET /v1/global-metrics/quotes/latest` |
| MCP server (LLM tools) | `npm run mcp` | all of the above |

### Screener presets (one API pull, filtered in-process — Startup-credit friendly)

- `runners` — 24h change ≥ 10% **and** volume/mcap ≥ 0.05 (momentum with liquidity behind it)
- `bleeding` — 24h ≤ -15% (exit radar)
- `volume_spikes` — volume/mcap ≥ 0.25 (smart money moving)
- `micro_caps` — $5–20M cap, positive 24h (degen zone)
- `majors` — ≥ $1B cap with |24h| ≥ 3% (context)

### MCP tools (AI Agents track)

`screen_market`, `listing_radar`, `coin_quote`, `global_metrics` — stdio transport,
works with Claude Code / Codex / Cursor / OpenClaw:

```json
{ "mcpServers": { "cmc-trench-radar": { "command": "node", "args": ["src/mcp-server.js"] } } }
```

## Quickstart

```bash
git clone <this repo> && cd cmc-trench-radar
cp .env.example .env        # put your CMC_API_KEY in it
npm install
npm test                    # 5/5 unit tests
npm start                   # dashboard on :8787
node bin/trench-radar.js screen runners bleeding
node bin/trench-radar.js radar --days 30
```

**API key**: [coinmarketcap.com/api](https://coinmarketcap.com/api) — never commit it
(`.env` is gitignored; key lives in the header `X-CMC_PRO_API_KEY` only).

## Real API call evidence

Every response flows through `src/cmc.js` → native `fetch` with `X-CMC_PRO_API_KEY`.
Terminal output of a live run (scanned rows, preset hits, timestamps from
`last_updated`) is pasted into the submission, and the demo video shows the same run.

## What the API made possible / where it got in the way

- **Made possible**: `map.date_added` gave a rank-independent listing feed — the radar
  core. `listings/latest` v2 flat quote shape made one pull serve five presets.
- **Got in the way**: listings pagination costs credits by limit band, so the screener
  fetches pages of 100 once and filters locally instead of per-preset calls; `map` has
  no chain filter server-side, so chain grouping happens client-side after the pull.

## License

MIT