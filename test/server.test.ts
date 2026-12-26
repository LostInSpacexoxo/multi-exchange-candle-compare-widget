import { checkFrame } from "./render.js";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { compare, createWidgetServer, format } from "../src/index.js";
import { number } from "../src/format.js";

const data = compare(
  { exchanges: "gateio", interval: "1m", limit: 2 },
  { gateio: [{ time: 60000, open: 2, close: 3, high: 4, low: 1, volume: 0 }] },
  120000,
);
test("output preserves gaps and tiny prices", () => {
  assert.equal(number(0.000002), "0.000002000");
  assert.equal(number(NaN), "—");
  assert.deepEqual(JSON.parse(format(data, "json")), data);
  assert.match(
    format(data),
    /Gate.io +BTC\/USDT +3.00 +100.00 +0.00% +300.00% +50.00% +1/,
  );
  const csv = format(data, "csv").split("\n");
  assert.equal(csv.length, 3);
  assert.match(csv[1]!, /00:00:00.000Z,,,,,,,,50,1,300$/);
  assert.match(csv[2]!, /00:01:00.000Z,2,4,1,3,0,100,0,50,1,300$/);
});
test("CLI offline help, venue list and invalid flags", () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ["dist/cli.js", ...args], { encoding: "utf8" });
  assert.match(cli("--help").stdout, /snapshot --symbol/);
  assert.equal(cli("exchanges").stdout.trim().split("\n").length, 10);
  const bad = cli(
    "snapshot",
    "--symbol",
    "BTC/USDT",
    "--unknown",
    "redaction-test",
  );
  assert.equal(bad.status, 1);
  assert(!bad.stderr.includes("redaction-test"));
});
test("routes serve packaged files and only validated snapshot queries", async (t) => {
  let calls = 0;
  const server = createWidgetServer(async (q) => {
    calls++;
    if (q?.symbol === "ETH/USDT") return compare(q, {}, 120000);
    if (q?.symbol === "SOL/USDT") throw Error("redaction-test");
    return data;
  });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const a = server.address();
  assert(a && typeof a !== "string");
  const get = (path: string, init?: RequestInit) =>
    fetch("http://127.0.0.1:" + a.port + path, init);
  for (const route of [
    "/",
    "/demo.html",
    "/iframe.html",
    "/widget.js",
    "/example.json",
  ]) {
    const response = await get(route);
    assert.equal(response.status, 200);
    assert.match(
      await response.text(),
      route.endsWith("json") ? /asOf/ : /multi-exchange-candle-compare/,
    );
  }
  assert.equal((await get("/package.json")).status, 404);
  const url = "/api/snapshot";
  assert.equal((await get(url, { method: "POST" })).status, 405);
  for (const query of [
    "?apiKey=x",
    "?exchanges=unknown",
    "?symbol=BTC%2FUSD&symbol=ETH%2FUSD",
    "?limit=-1",
  ]) {
    assert.equal((await get(url + query)).status, 400);
  }
  assert.equal(
    (await get(url, { headers: { authorization: "invalid" } })).status,
    400,
  );
  assert.equal(calls, 0);
  const response = await get(url + "?exchanges=gateio&limit=2&interval=1m");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await response.json(), data);
  await checkFrame("http://127.0.0.1:" + a.port, data);
  assert.equal((await get(url + "?symbol=eth/usdt")).status, 502);
  assert.equal((await get(url + "?symbol=sol/usdt")).status, 500);
  assert.equal(calls, 3);
});
