import test from "node:test";
import assert from "node:assert/strict";
import { options, type Exchange } from "../src/compare.js";
import { read } from "../src/sdk.js";
import { loopback, meta } from "./loopback.js";
const time = 1800000000000;
const sec = String(time / 1000);
const row = [String(time), "2", "4", "1", "3", "5", "9"];
const fixtures: Record<Exchange, [string, string, string, unknown]> = {
  gateio: [
    "/spot/candlesticks",
    "currency_pair=BTC_USDT",
    "interval=1h",
    [[sec, "9", "3", "4", "1", "2", "5", true]],
  ],
  kucoin: [
    "/api/v1/market/candles",
    "symbol=BTC-USDT",
    "type=1hour",
    { code: "200000", data: [[sec, "2", "3", "4", "1", "5", "9"]] },
  ],
  coinbase: [
    "/api/v3/brokerage/market/products/BTC-USD/candles",
    "",
    "granularity=ONE_HOUR",
    {
      candles: [
        { start: sec, open: "2", high: "4", low: "1", close: "3", volume: "5" },
      ],
    },
  ],
  hyperliquid: [
    "/info",
    "",
    "",
    [{ t: time, o: "2", h: "4", l: "1", c: "3", v: "5" }],
  ],
  kraken: [
    "/0/public/OHLC",
    "pair=XBTUSDT",
    "interval=60",
    {
      error: [],
      result: { last: 1, XBTUSDT: [[+sec, "2", "4", "1", "3", "9", "5", 11]] },
    },
  ],
  htx: [
    "/market/history/kline",
    "symbol=btcusdt",
    "period=60min",
    {
      status: "ok",
      data: [
        { id: +sec, open: 2, high: 4, low: 1, close: 3, amount: 5, vol: 9 },
      ],
    },
  ],
  binance: ["/api/v3/klines", "symbol=BTCUSDT", "interval=1h", [row]],
  bybit: [
    "/v5/market/kline",
    "symbol=BTCUSDT",
    "interval=60",
    { retCode: 0, result: { list: [row] } },
  ],
  okx: [
    "/api/v5/market/candles",
    "instId=BTC-USDT",
    "bar=1H",
    { code: "0", msg: "", data: [row] },
  ],
  bitget: [
    "/api/v3/market/candles",
    "symbol=BTCUSDT",
    "interval=1H",
    { code: "00000", data: [row] },
  ],
};
for (const id of options().exchanges)
  test(id + " reads public OHLCV through its SDK", async (t) => {
    const [path, symbol, interval, payload] = fixtures[id];
    const { baseUrl, requests } = await loopback(
      t,
      (r) => meta[String(r.body.type)] ?? payload,
    );
    const rows = await read(id, options(), time + 3600000, baseUrl);
    const request = requests.at(-1)!;
    assert.equal(request.path, path);
    assert(request.query.toString().includes(symbol));
    assert(request.query.toString().includes(interval));
    if (id === "hyperliquid")
      assert.deepEqual(request.body, {
        type: "candleSnapshot",
        req: {
          coin: "BTC",
          interval: "1h",
          startTime: time - 59 * 3600000,
          endTime: time + 3600000,
        },
      });
    for (const { headers, query } of requests) {
      assert(
        !Object.keys(headers).some((h) =>
          /authorization|api-key|access-key|sign$/.test(h),
        ),
      );
      assert(!/signature|accesskey/i.test(query.toString()));
    }
    assert.deepEqual(rows, [
      { time, open: 2, high: 4, low: 1, close: 3, volume: 5 },
    ]);
  });
