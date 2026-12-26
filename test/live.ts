import { checkFrame } from "./render.js";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createWidgetServer, exchanges, type Snapshot } from "../src/index.js";

if (process.env.RUN_LIVE_TESTS !== "1") {
  console.error("Live tests require RUN_LIVE_TESTS=1");
  process.exit(1);
}
execFileSync("npm", ["run", "build"], { stdio: "inherit" });
const server = createWidgetServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const address = server.address();
  assert(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  for (const path of ["/", "/iframe.html", "/widget.js"]) {
    const response = await fetch(origin + path);
    assert(response.ok);
    assert.match(await response.text(), /multi-exchange-candle-compare/);
  }
  const response = await fetch(
    origin +
      "/api/snapshot?symbol=BTC%2FUSDT&interval=1h&limit=60&exchanges=all",
  );
  const data: Snapshot = await response.json();
  let passed = 0;
  for (const id of Object.keys(exchanges)) {
    const venue = data.venues?.find((v) => v.exchange === id);
    const count = venue ? data.limit - venue.missing : 0;
    const ok =
      venue &&
      count >= 3 &&
      venue.normalized.find((n) => n !== null) === 100 &&
      venue.price.at(-1) != null &&
      Number.isFinite(venue.rangePct);
    console.log(id, ok ? "PASS" : "FAIL", count + "/60 closed candles");
    if (ok) passed++;
  }
  assert.equal(passed, 10);
  assert(response.ok && Number.isFinite(data.maxSpreadBps));
  assert.equal(data.pairs.length, 45);
  await checkFrame(origin, data);
  assert(
    data.pairs.every(
      (p) => Number.isFinite(p.meanAbsoluteBasisBps) && p.overlap >= 2,
    ),
  );
} finally {
  server.close();
}
