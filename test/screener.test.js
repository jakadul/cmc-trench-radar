import test from "node:test";
import assert from "node:assert/strict";
import { screen, rowToQuote, PRESETS } from "../src/screener.js";

function row(over = {}) {
  const q = {
    price: 1, market_cap: 1e8, volume_24h: 1e7,
    percent_change_1h: 0, percent_change_24h: 5, percent_change_7d: 10,
    last_updated: "2026-12-02T00:00:00.000Z",
    ...(over.quote || {}),
  };
  return {
    id: over.id ?? 1, slug: "x", symbol: over.symbol ?? "AAA", name: "Alpha",
    cmc_rank: over.rank ?? 10, quote: { USD: q },
    ...(over.row || {}),
  };
}

test("rowToQuote flattens CMC quote shape", () => {
  const q = rowToQuote(row({ quote: { price: 2.5, percent_change_24h: -12 } }));
  assert.equal(q.price, 2.5);
  assert.equal(q.percentChange24h, -12);
  assert.equal(q.symbol, "AAA");
});

test("presets filter and sort", () => {
  const rows = [
    row({ id: 1, symbol: "PUMP", quote: { price: 0.1, percent_change_24h: 45, volume_24h: 6e7, market_cap: 1e8 } }),
    row({ id: 2, symbol: "DUMP", quote: { price: 0.2, percent_change_24h: -22, volume_24h: 1e7, market_cap: 5e7 } }),
    row({ id: 3, symbol: "CALM", quote: { price: 1, percent_change_24h: 2, volume_24h: 1e6, market_cap: 1e8 } }),
  ];
  const out = screen(rows, ["runners", "bleeding"]);
  assert.deepEqual(out.runners.map((x) => x.symbol), ["PUMP"]);
  assert.deepEqual(out.bleeding.map((x) => x.symbol), ["DUMP"]);
});

test("runners requires volume/mcap >= 0.05", () => {
  const thin = row({ symbol: "THIN", quote: { percent_change_24h: 30, volume_24h: 1e5, market_cap: 1e8 } });
  const out = screen([thin], ["runners"]);
  assert.equal(out.runners.length, 0);
});

test("unknown preset throws with list of valid names", () => {
  assert.throws(() => screen([], ["nope"]), /unknown preset.*runners/);
});

test("all PRESETS keys are usable end-to-end", () => {
  const out = screen([row()], Object.keys(PRESETS));
  assert.equal(Object.keys(out).length, Object.keys(PRESETS).length);
});