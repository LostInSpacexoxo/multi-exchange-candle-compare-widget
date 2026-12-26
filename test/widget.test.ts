import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const js = readFileSync("dist/widget.js", "utf8");
const fixture = JSON.parse(readFileSync("dist/example.json", "utf8"));
const tag = "multi-exchange-candle-compare";
async function mount(
  attrs: string,
  payload: unknown = fixture,
  standalone = false,
) {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://demo.invalid/",
    runScripts: "dangerously",
  });
  const { document } = dom.window;
  const requests: URL[] = [];
  dom.window.fetch = async (input, init) => {
    assert.equal(init?.credentials, "omit");
    requests.push(new URL(String(input)));
    return Response.json(payload);
  };
  const node = document.createElement(standalone ? "script" : tag);
  for (const kv of attrs.split(" ").filter(Boolean)) {
    const [name, value] = kv.split("=");
    node.setAttribute("data-" + name, value!);
  }
  if (standalone) node.textContent = js;
  document.body.append(node);
  if (!standalone) dom.window.eval(js);
  await setImmediate();
  const widget = document.querySelector(tag)! as HTMLElement;
  return { root: widget.shadowRoot!, widget, requests, window: dom.window };
}
test("standalone script, URL attributes and independent Shadow DOM controls", async () => {
  const { window, root, widget, requests } = await mount(
    "symbol=btc/usdt exchanges=gateio,kraken interval=5m limit=12 mode=price theme=dark api-url=/compare",
    fixture,
    true,
  );
  assert.equal(
    requests[0]!.href,
    "https://demo.invalid/compare?symbol=BTC%2FUSDT&interval=5m&limit=12&exchanges=gateio%2Ckraken",
  );
  assert.equal(widget.dataset.theme, "dark");
  assert.equal(window.document.querySelector("svg"), null);
  assert.equal(root.querySelectorAll("[data-series]").length, 5);
  assert.equal(
    root.querySelector("#price")?.getAttribute("aria-pressed"),
    "true",
  );
  const click = (id: string) => root.getElementById(id)!.click();
  click("binance");
  assert.equal(root.querySelectorAll("[data-series]").length, 4);
  assert.equal(root.querySelectorAll("tbody tr").length, 4);
  click("pairs");
  assert.equal(root.querySelectorAll("tbody tr").length, 6);
  click("return-pct");
  assert.match(root.querySelector("svg text")!.textContent!, /%/);
  click("normalized");
  assert.doesNotMatch(root.querySelector("svg text")!.textContent!, /%/);
  assert.equal(requests.length, 1);
  window.close();
});
test("keyboard and pointer inspection, static provenance and reconfiguration", async () => {
  const { window, root, requests, widget } = await mount(
    "snapshot-url=/saved.json",
    { ...fixture, synthetic: false },
  );
  assert.match(
    root.querySelector(".date")!.textContent!,
    /Static snapshot · 2026-01-15 12:00:00 UTC/,
  );
  assert.equal(requests[0]!.search, "");
  const svg = root.querySelector("svg")!;
  const tip = root.querySelector("aside")!;
  svg.focus();
  assert(!tip.hidden);
  assert.match(tip.textContent!, /11:00 UTC/);
  svg.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft" }));
  assert.match(tip.textContent!, /10:00 UTC/);
  svg.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
  assert(tip.hidden);
  svg.dispatchEvent(new window.MouseEvent("pointermove", { clientX: 60 }));
  assert.match(tip.textContent!, /2026-01-13 00:00 UTC/);
  widget.dataset.theme = "dark";
  widget.dataset.mode = "price";
  assert.equal(requests.length, 1);
  delete widget.dataset.snapshotUrl;
  await setImmediate();
  assert.equal(requests[1]!.pathname, "/api/snapshot");
  window.close();
});
test("rejects invalid snapshots and options without echoing remote markup", async () => {
  for (const data of [
    { ...fixture, asOf: undefined },
    { ...fixture, symbol: "<img>" },
    { ...fixture, venues: [] },
  ]) {
    const { root, window } = await mount("snapshot-url=/saved.json", data);
    assert(root.querySelector("[role=alert]"));
    assert(!root.querySelector("img"));
    window.close();
  }
  const { root, requests, window } = await mount("limit=500");
  assert.equal(requests.length, 0);
  assert(root.querySelector("[role=alert]"));
  window.close();
});
test("example is explicitly synthetic, bundle has no Node dependencies or trading clients", async () => {
  assert.doesNotMatch(
    js,
    /node:|require\(|process\.|apiKey|apiSecret|submitOrder|privateKey|\bimport\s*[(\w{]/,
  );
  const { root, window } = await mount("snapshot-url=/example.json");
  assert.match(root.textContent!, /Synthetic example · 2026-01-15/);
  window.close();
});
test("a single closed candle has a centered marker and an inspectable value", async () => {
  const last = fixture.venues[0].candles.at(-1);
  const { root, window } = await mount("snapshot-url=/single.json", {
    ...fixture,
    limit: 1,
    venues: [{ exchange: "binance", candles: [last] }],
  });
  const point = root.querySelector("circle")!;
  const path = root.querySelector("path")!;
  assert.equal(
    Number(point.getAttribute("cx")),
    Number(path.getAttribute("d")!.split(" ")[0]!.slice(1)),
  );
  root.querySelector("svg")!.focus();
  assert.match(root.querySelector("aside")!.textContent!, /100.00/);
  window.close();
});
