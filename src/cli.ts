#!/usr/bin/env node
import { parseArgs } from "node:util";
import { exchanges, options } from "./compare.js";
import { format } from "./format.js";

const help = `multi-exchange-candle-compare-widget
  snapshot --symbol BTC/USDT [--exchanges all] [--interval 1h] [--limit 60] [--format table|json|csv]
  serve [--port 8787] [--host 127.0.0.1]
  exchanges
  --help

Public closed candles only. Intervals 1m, 5m, 15m, 1h. Limit 1–200.
Select venues by comma-separated IDs.`;
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h")
    return console.log(help);
  if (command === "exchanges" && !args.length) {
    for (const [id, name] of Object.entries(exchanges))
      console.log(id.padEnd(14) + name);
    return;
  }
  if (command === "serve") {
    const {
      values: { host = "127.0.0.1", port = "8787" },
    } = parseArgs({
      args,
      options: { host: { type: "string" }, port: { type: "string" } },
    });
    if (!/^[a-z0-9.:-]+$/i.test(host) || !/^\d+$/.test(port) || +port > 65535)
      throw Error();
    const { createWidgetServer } = await import("./server.js");
    const server = createWidgetServer();
    server.once("error", () => {
      console.error("Unable to listen on requested address.");
      process.exitCode = 1;
    });
    server.listen(+port, host, () => {
      const address = server.address();
      if (address && typeof address !== "string")
        console.log(
          `Listening on http://${host.includes(":") ? "[" + host + "]" : host}:${address.port}/`,
        );
    });
    return;
  }
  if (command !== "snapshot") throw Error();
  const {
    values: { format: kind = "table", ...query },
  } = parseArgs({
    args,
    options: {
      symbol: { type: "string" },
      exchanges: { type: "string" },
      interval: { type: "string" },
      limit: { type: "string" },
      format: { type: "string" },
    },
  });
  if (!query.symbol || (kind !== "table" && kind !== "json" && kind !== "csv"))
    throw Error();
  const { snapshot } = await import("./sdk.js");
  const s = await snapshot(options(query));
  console.log(format(s, kind));
  if (s.venues.some((v) => v.missing === s.limit)) {
    console.error("One or more exchanges returned no usable candles.");
    process.exitCode = 1;
  }
}
main().catch(() => {
  console.error("Invalid command or comparison failed. See --help.");
  process.exitCode = 1;
});
