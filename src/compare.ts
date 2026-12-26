export const exchanges = {
  gateio: "Gate.io",
  kucoin: "KuCoin",
  coinbase: "Coinbase",
  hyperliquid: "Hyperliquid",
  kraken: "Kraken",
  htx: "HTX",
  binance: "Binance",
  bybit: "Bybit",
  okx: "OKX",
  bitget: "Bitget",
} as const;
export type Exchange = keyof typeof exchanges;
export const minutes = { "1m": 1, "5m": 5, "15m": 15, "1h": 60 } as const;
export type Interval = keyof typeof minutes;
export interface Options {
  symbol?: string;
  exchanges?: string | readonly Exchange[];
  interval?: string;
  limit?: string | number;
}
export function options(input: Options = {}) {
  const {
    symbol = "BTC/USDT",
    interval = "1h",
    exchanges: list = "all",
    limit = 60,
  } = input;
  if (
    Object.keys(input).some(
      (k) => !["symbol", "interval", "exchanges", "limit"].includes(k),
    )
  )
    throw Error("Unknown option");
  if (!/^[a-z0-9]{1,15}\/[a-z0-9]{2,12}$/i.test(symbol))
    throw Error("Use BASE/QUOTE");
  if (!Object.hasOwn(minutes, interval)) throw Error("Unsupported interval");
  if (!/^\d+$/.test(String(limit)) || +limit < 1 || +limit > 200)
    throw Error("Limit must be 1–200");
  const ids =
    typeof list === "string"
      ? list === "all"
        ? Object.keys(exchanges)
        : list.split(",")
      : list;
  const selected = ids.map((x) =>
    x
      .toLowerCase()
      .trim()
      .replace(/^gate\.io$/, "gateio"),
  );
  if (!selected.length || selected.some((id) => !Object.hasOwn(exchanges, id)))
    throw Error("Unknown exchange");
  return {
    symbol: symbol.toUpperCase(),
    interval: interval as Interval,
    limit: +limit,
    exchanges: [...new Set(selected)] as Exchange[],
  };
}
export type Query = ReturnType<typeof options>;
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
export type Bars = Partial<Record<Exchange, Candle[]>>;
export function market(id: Exchange, symbol: string) {
  const base = symbol.split("/")[0];
  if (id === "hyperliquid") return base + "/USD perp";
  if (id === "coinbase" && symbol.endsWith("/USDT")) return base + "/USD";
  return symbol;
}
function valid(c: Candle) {
  return (
    [c.open, c.close, c.high, c.low].every(
      (p) => Number.isFinite(p) && p > 0,
    ) &&
    c.high >= Math.max(c.open, c.close) &&
    c.low <= Math.min(c.open, c.close) &&
    Number.isFinite(c.volume) &&
    c.volume >= 0
  );
}
function finite(v: number) {
  return Number.isFinite(v) ? v : null;
}
function distance(a: number, b: number) {
  return finite(10000 * (Math.abs(a - b) / Math.min(a, b)));
}

function series(
  exchange: Exchange,
  symbol: string,
  times: number[],
  bars: Candle[],
) {
  const map = new Map(bars.filter(valid).map((c) => [c.time, c]));
  const candles = times.map((t) => map.get(t) ?? null);
  const present = candles.filter((c): c is Candle => !!c);
  const price = candles.map((c) => c?.close ?? null);
  const start = present[0]?.close;
  const normalized = price.map((p) =>
    p && start ? finite(100 * (p / start)) : null,
  );
  const returnPct = price.map((p) =>
    p && start ? finite(100 * ((p - start) / start)) : null,
  );
  const high = present.length ? Math.max(...present.map((c) => c.high)) : null;
  const low = present.length ? Math.min(...present.map((c) => c.low)) : null;
  return {
    exchange,
    market: market(exchange, symbol),
    candles,
    price,
    normalized,
    returnPct,
    missing: times.length - present.length,
    coveragePct: (100 * present.length) / times.length,
    high,
    low,
    rangePct: high && low ? finite(100 * ((high - low) / low)) : null,
  };
}
type Series = ReturnType<typeof series>;
function correlation(xs: number[], ys: number[]) {
  if (xs.length < 2) return null;
  const center = (values: number[]) => {
    const mean = values.reduce((a, b) => a + b) / values.length;
    return values.map((x) => x - mean);
  };
  if (new Set(xs).size === 1 || new Set(ys).size === 1) return null;
  const x = center(xs),
    y = center(ys);
  const dot = (a: number[], b: number[]) =>
    a.reduce((sum, n, i) => sum + n * b[i]!, 0);
  const r = dot(x, y) / Math.sqrt(dot(x, x) * dot(y, y));
  return finite(Math.max(-1, Math.min(1, r)));
}
function pair(a: Series, b: Series) {
  const xs: number[] = [],
    ys: number[] = [],
    basis: number[] = [];
  a.price.forEach((p, i) => {
    const q = b.price[i];
    if (!p || !q) return;
    const d = distance(p, q);
    if (d !== null) basis.push(d);
    const lastP = a.price[i - 1],
      lastQ = b.price[i - 1];
    if (lastP && lastQ) {
      xs.push((p - lastP) / lastP);
      ys.push((q - lastQ) / lastQ);
    }
  });
  return {
    a: a.exchange,
    b: b.exchange,
    overlap: basis.length,
    correlation: correlation(xs, ys),
    meanAbsoluteBasisBps: basis.length
      ? finite(basis.reduce((x, y) => x + y) / basis.length)
      : null,
  };
}
export function windowEnd(interval: Interval, now: number) {
  const step = minutes[interval] * 60000;
  return Math.floor(now / step) * step;
}
export function compare(input: Options, bars: Bars, now = Date.now()) {
  const { symbol, limit, interval, exchanges: ids } = options(input);
  const end = windowEnd(interval, now);
  const times = Array.from(
    { length: limit },
    (_, i) => end - (limit - i) * minutes[interval] * 60000,
  );
  const venues = ids.map((id) => series(id, symbol, times, bars[id] ?? []));
  const spreads = times
    .map((_, i) => {
      const values = venues.flatMap((v) => v.price[i] ?? []);
      return values.length >= 2
        ? distance(Math.max(...values), Math.min(...values))
        : null;
    })
    .filter((s): s is number => s !== null);
  const ranked = venues
    .filter((v) => v.price[0] && v.returnPct.at(-1) != null)
    .sort((a, b) => b.returnPct.at(-1)! - a.returnPct.at(-1)!);
  const distinct =
    ranked[0]?.returnPct.at(-1) !== ranked.at(-1)?.returnPct.at(-1);
  return {
    asOf: new Date(now).toISOString(),
    symbol,
    interval,
    limit,
    times,
    venues,
    maxSpreadBps: spreads.length ? Math.max(...spreads) : null,
    leader: distinct ? ranked[0]!.exchange : null,
    laggard: distinct ? ranked.at(-1)!.exchange : null,
    pairs: venues.flatMap((v, i) => venues.slice(i + 1).map((w) => pair(v, w))),
  };
}
export type Snapshot = ReturnType<typeof compare>;
