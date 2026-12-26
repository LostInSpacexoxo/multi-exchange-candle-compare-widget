import { copyFile, writeFile } from "node:fs/promises";
import { compare } from "../dist/compare.js";

for (const page of ["demo.html", "iframe.html"])
  await copyFile("public/" + page, "dist/" + page);

// Deterministic, illustrative candles for static hosting. Never used by the API.
const now = Date.UTC(2026, 0, 15, 12);
const shape = [
  0, 0.18, 0.04, 0.45, 0.32, 0.5, 0.9, 0.61, 0.72, 0.24, 0.31, -0.15, -0.43,
  -0.14, -0.27, 0.1, 0.45, 0.32, 0.82, 1, 1.44, 1.31, 1.7, 1.32, 1.55, 1.14,
  1.29, 0.87, 0.7, 1.05, 0.84, 1.04, 1.62, 1.41, 1.9, 2.1, 2.52, 2.17, 2.4,
  2.24, 2.76, 2.35, 1.86, 2.15, 1.74, 1.95, 1.64, 1.29, 1.55, 1.46, 1.87, 2.17,
  2.03, 2.47, 2.84, 2.61, 2.82, 3.21, 2.84, 3.06,
];
const exchanges = ["binance", "coinbase", "kraken", "bybit", "okx"];
const bars = {};
for (const [i, id] of exchanges.entries()) {
  let previous = 94200 + i * 43;
  bars[id] = shape.map((value, j) => {
    const open = previous;
    const change =
      value +
      (1 - Math.exp(-j / 8)) *
        ((2 - i) * 0.32 +
          0.12 * Math.sin(j * (0.76 + i * 0.06) + i) +
          0.06 * Math.sin(j * 3 + i));
    const close = Math.round((94200 + i * 43) * (100 + change)) / 100;
    previous = close;
    return {
      time: now - (shape.length - j) * 3600000,
      open,
      high: Math.max(open, close) + 67,
      low: Math.min(open, close) - 55,
      close,
      volume: 130 + j * 2 + i,
    };
  });
}
const example = compare({ exchanges, limit: shape.length }, bars, now);
await writeFile(
  "dist/example.json",
  JSON.stringify({ ...example, synthetic: true }),
);
