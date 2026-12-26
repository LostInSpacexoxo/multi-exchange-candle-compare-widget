import { RestClient as Gate } from "gateio-api";
import { SpotClient as KuCoin } from "kucoin-api";
import { CBAdvancedTradeClient as Coinbase } from "coinbase-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { SpotClient as Htx } from "@siebly/htx-api";
import { MainClient as Binance } from "binance";
import { RestClientV5 as Bybit } from "bybit-api";
import { RestClient as Okx } from "okx-api";
import { RestClientV3 as Bitget } from "bitget-api";
import {
  compare,
  options,
  market,
  minutes,
  windowEnd,
  type Candle,
  type Exchange,
  type Query,
  type Options,
} from "./compare.js";

function candle(
  time: number,
  open: unknown,
  high: unknown,
  low: unknown,
  close: unknown,
  volume: unknown,
): Candle {
  return {
    time,
    open: Number(open),
    high: Number(high),
    low: Number(low),
    close: Number(close),
    volume: volume == null || volume === "" ? NaN : Number(volume),
  };
}
function standard([t, o, h, l, c, v]: unknown[]) {
  return candle(Number(t), o, h, l, c, v);
}
const granularity = {
  "1m": "ONE_MINUTE",
  "5m": "FIVE_MINUTE",
  "15m": "FIFTEEN_MINUTE",
  "1h": "ONE_HOUR",
} as const;
const short = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "1h": "1h",
} as const;
const bybit = { "1m": "1", "5m": "5", "15m": "15", "1h": "60" } as const;

// This internal loopback override is only used by the wire-format tests.
export async function read(
  id: Exchange,
  query: Query,
  end: number,
  baseUrl?: `http://127.0.0.1:${number}`,
): Promise<Candle[]> {
  const config = baseUrl ? { baseUrl } : {};
  const network = { timeout: 15000 };
  const { interval } = query;
  const pair = market(id, query.symbol);
  const symbol = pair.replace("/", "");
  const product = pair.replace("/", "-");
  const start = end - query.limit * minutes[interval] * 60000;
  const limit = query.limit + 1;
  switch (id) {
    case "gateio": {
      const rows = await new Gate(config, network).getSpotCandles({
        currency_pair: pair.replace("/", "_"),
        interval,
        limit,
      });
      return rows.map(([t, , c, h, l, o, v]) =>
        candle(+t * 1000, o, h, l, c, v),
      );
    }
    case "kucoin": {
      const { data } = await new KuCoin(config, network).getKlines({
        symbol: product,
        type: interval === "1h" ? "1hour" : short[interval],
        startAt: start / 1000,
        endAt: end / 1000,
      });
      return data.map(([t, o, c, h, l, v]) => candle(+t * 1000, o, h, l, c, v));
    }
    case "coinbase": {
      const { candles } = await new Coinbase(
        config,
        network,
      ).getPublicProductCandles({
        product_id: product,
        start: String(start / 1000),
        end: String(end / 1000),
        granularity: granularity[interval],
        limit,
      });
      return candles.map((r) =>
        candle(+r.start * 1000, r.open, r.high, r.low, r.close, r.volume),
      );
    }
    case "hyperliquid": {
      if (!/\/(USD|USDC|USDT)$/.test(query.symbol))
        throw Error("Unsupported quote");
      const rows = await new Hyperliquid(config, network).getCandles({
        coin: query.symbol.split("/")[0]!,
        interval,
        startTime: start,
        endTime: end,
      });
      return rows.map((r) => candle(+r.t, r.o, r.h, r.l, r.c, r.v));
    }
    case "kraken": {
      const { result } = await new Kraken(config, network).getCandles({
        pair: symbol.replace(/^BTC/, "XBT"),
        interval: minutes[interval],
        since: start / 1000,
      });
      const rows = Object.values(result).find((v) => Array.isArray(v));
      return (rows ?? []).map(([t, o, h, l, c, , v]) =>
        candle(+t * 1000, o, h, l, c, v),
      );
    }
    case "htx": {
      const { data } = await new Htx(config, network).getKlines({
        symbol: symbol.toLowerCase(),
        period: minutes[interval] + "min",
        size: limit,
      });
      return data.map((r) =>
        candle(+r.id * 1000, r.open, r.high, r.low, r.close, r.amount),
      );
    }
    case "binance":
      return (
        await new Binance(
          { ...config, disableTimeSync: true },
          network,
        ).getKlines({ symbol, interval, limit })
      ).map(standard);
    case "bybit": {
      const { result } = await new Bybit(
        { ...config, enable_time_sync: false },
        network,
      ).getKline({
        category: "spot",
        symbol,
        interval: bybit[interval],
        limit,
      });
      return result.list.map(standard);
    }
    case "okx":
      return (
        await new Okx(config, network).getCandles({
          instId: product,
          bar: interval.replace("h", "H"),
          limit: String(limit),
        })
      ).map(standard);
    case "bitget": {
      const { data } = await new Bitget(config, network).getCandles({
        symbol,
        category: "SPOT",
        interval: interval === "1h" ? "1H" : interval,
        limit: String(limit),
      });
      return data.map(standard);
    }
  }
}
export async function snapshot(input: Options = {}) {
  const query = options(input);
  const now = Date.now();
  const end = windowEnd(query.interval, now);
  const results = await Promise.all(
    query.exchanges.map(
      async (id) => [id, await read(id, query, end).catch(() => [])] as const,
    ),
  );
  return compare(query, Object.fromEntries(results), now);
}
