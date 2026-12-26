import { exchanges, type Snapshot } from "./compare.js";

export function number(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value !== 0 && Math.abs(value) < 10 ** -digits)
    return value.toPrecision(4);
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
export function pct(value: number | null | undefined, signed = false) {
  return value == null
    ? "—"
    : (signed && value > 0 ? "+" : "") + number(value) + "%";
}

export function format(s: Snapshot, kind: "json" | "csv" | "table" = "table") {
  if (kind === "json") return JSON.stringify(s, null, 2);
  if (kind === "csv") {
    const rows = s.venues.flatMap((v) =>
      s.times.map((time, i) => {
        const c = v.candles[i];
        return [
          s.asOf,
          s.symbol,
          s.interval,
          v.exchange,
          v.market,
          new Date(time).toISOString(),
          c?.open,
          c?.high,
          c?.low,
          c?.close,
          c?.volume,
          v.normalized[i],
          v.returnPct[i],
          v.coveragePct,
          v.missing,
          v.rangePct,
        ].join(",");
      }),
    );
    return [
      "asOf,symbol,interval,exchange,market,time,open,high,low,close,volume,normalized,returnPct,coveragePct,missing,rangePct",
      ...rows,
    ].join("\n");
  }
  const rows = [
    [
      "Exchange",
      "Market",
      "Close",
      "Base-100",
      "Return",
      "Range",
      "Coverage",
      "Missing",
    ],
    ...s.venues.map((v) => [
      exchanges[v.exchange],
      v.market,
      number(v.price.at(-1)),
      number(v.normalized.at(-1)),
      pct(v.returnPct.at(-1), true),
      pct(v.rangePct),
      pct(v.coveragePct),
      String(v.missing),
    ]),
  ];
  const widths = rows[0]!.map((_, i) =>
    Math.max(...rows.map((row) => row[i]!.length)),
  );
  return [
    `${s.symbol}  ${s.limit} × ${s.interval}  as of ${s.asOf}`,
    ...rows.map((row) =>
      row
        .map((cell, i) =>
          i < 2 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!),
        )
        .join("  "),
    ),
    `Max spread ${number(s.maxSpreadBps)} bps  Leader ${s.leader ?? "—"}  Laggard ${s.laggard ?? "—"}`,
  ].join("\n");
}
