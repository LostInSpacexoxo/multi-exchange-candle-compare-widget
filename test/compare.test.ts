import test from "node:test";
import assert from "node:assert/strict";
import { compare, options, type Candle } from "../src/compare.js";

function bar(i: number, close: number): Candle {
  return {
    time: i * 60000,
    open: close,
    high: close,
    low: close,
    close,
    volume: 0,
  };
}
const query = { interval: "1m", limit: 3, exchanges: "gateio,kraken" };
test("orders, deduplicates and aligns only closed candles, preserving gaps", () => {
  const s = compare(
    query,
    {
      gateio: [bar(2, 110), bar(0, 100), bar(2, 120), bar(3, 110), bar(-1, 5)],
    },
    190000,
  );
  assert.deepEqual(s.times, [0, 60000, 120000]);
  const [a, b] = s.venues;
  assert.deepEqual(a!.normalized, [100, null, 120]);
  assert.deepEqual(a!.returnPct, [0, null, 20]);
  assert.deepEqual(a!.price, [100, null, 120]);
  assert.equal(a!.missing, 1);
  assert.equal(a!.coveragePct, 200 / 3);
  assert.equal(b!.missing, 3);
  assert.equal(s.maxSpreadBps, null);
  assert.equal(s.pairs[0]!.correlation, null);
  assert.equal(s.leader, null);
});
test("compares matching closes and ranks full-period returns", () => {
  const s = compare(
    query,
    {
      gateio: [bar(0, 100), bar(1, 105), bar(2, 110)],
      kraken: [bar(0, 100), bar(1, 100), bar(2, 100)],
    },
    180000,
  );
  assert.equal(s.leader, "gateio");
  assert.equal(s.laggard, "kraken");
  assert.equal(s.venues[0]!.rangePct, 10);
  assert.equal(s.maxSpreadBps, 1000);
  assert.equal(s.pairs[0]!.meanAbsoluteBasisBps, 500);
  assert.equal(s.pairs[0]!.correlation, null);
});
test("Pearson correlation uses paired consecutive returns, never bridges gaps", () => {
  const run = (second: Candle[]) =>
    compare(
      query,
      { gateio: [bar(0, 10), bar(1, 20), bar(2, 10)], kraken: second },
      180000,
    ).pairs[0]!;
  assert.equal(run([bar(0, 20), bar(1, 40), bar(2, 20)]).correlation, 1);
  assert.equal(run([bar(0, 20), bar(1, 10), bar(2, 20)]).correlation, -1);
  assert.equal(run([bar(0, 20), bar(2, 20)]).correlation, null);
  assert.equal(run([]).meanAbsoluteBasisBps, null);
});
test("single venue discards invalid OHLCV and rebases at first valid close", () => {
  const s = compare(
    { ...query, exchanges: "gateio" },
    { gateio: [bar(0, 0), bar(1, NaN), bar(2, 3)] },
    180000,
  );
  assert.deepEqual(s.venues[0]!.normalized, [null, null, 100]);
  assert.equal(s.venues[0]!.rangePct, 0);
  assert.deepEqual(s.pairs, []);
  assert.equal(s.laggard, null);
});
test("only accepts bounded public options", () => {
  assert.equal(options().exchanges.length, 10);
  assert.deepEqual(
    options({ symbol: "eth/usdt", exchanges: "Gate.io,gateio" }).exchanges,
    ["gateio"],
  );
  for (const bad of [
    { symbol: "x" },
    { interval: "toString" },
    { limit: 0 },
    { limit: 201 },
    { limit: "1.2" },
    { exchanges: "unknown" },
    { exchanges: "" },
    { unexpected: "value" },
  ]) {
    assert.throws(() => options(bad as Parameters<typeof options>[0]));
  }
});
test("range uses intrabar extremes and leadership excludes late starts and ties", () => {
  const full = [
    { ...bar(0, 100), high: 120, low: 80 },
    bar(1, 105),
    bar(2, 90),
  ];
  const s = compare(
    { ...query, exchanges: "gateio,kraken,binance" },
    {
      gateio: full,
      kraken: [bar(1, 50), bar(2, 200)],
      binance: [bar(0, 100), bar(2, 90)],
    },
    180000,
  );
  assert.equal(s.leader, null);
  assert.equal(s.laggard, null);
  assert.equal(s.venues[0]!.rangePct, 50);
  assert.deepEqual(s.venues[0]!.returnPct, [0, 5, -10]);
  assert.deepEqual(s.venues[1]!.normalized, [null, 100, 400]);
  assert.equal(s.pairs.length, 3);
});
test("rejects off-grid, negative volume and inconsistent bars", () => {
  const s = compare(
    query,
    {
      gateio: [
        bar(0.5, 9),
        { ...bar(1, 10), volume: -1 },
        { ...bar(2, 4), low: 5 },
      ],
    },
    180000,
  );
  assert.equal(s.venues[0]!.missing, 3);
  assert.equal(s.venues[0]!.rangePct, null);
  assert.equal(s.venues[0]!.coveragePct, 0);
});
