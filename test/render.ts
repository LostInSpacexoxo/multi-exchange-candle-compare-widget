import { JSDOM } from "jsdom";
import { setImmediate } from "node:timers/promises";
import assert from "node:assert/strict";
import type { Snapshot } from "../src/index.js";

// Replay the endpoint response through the actual served iframe and bundle.
// Each live run makes just one round of market requests.
export async function checkFrame(origin: string, data: Snapshot) {
  const url = origin + "/iframe.html?mode=return-pct&theme=dark";
  const html = await fetch(url);
  assert(html.ok);
  const { window } = new JSDOM(await html.text(), {
    url,
    runScripts: "outside-only",
  });
  try {
    const { document } = window;
    window.fetch = async (input) => {
      const target = new URL(String(input));
      assert.equal(target.origin, origin);
      assert.equal(target.pathname, "/api/snapshot");
      return Response.json(data);
    };
    for (const script of document.scripts) {
      if (!script.src) window.eval(script.textContent!);
      else {
        assert.equal(script.src, origin + "/widget.js");
        const response = await fetch(script.src);
        assert(response.ok);
        window.eval(await response.text());
      }
    }
    await setImmediate();
    const widget = document.querySelector("multi-exchange-candle-compare")!;
    assert.equal(widget.getAttribute("data-theme"), "dark");
    const root = widget.shadowRoot!;
    assert.equal(
      root.getElementById("return-pct")?.getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      root.querySelectorAll("svg path[data-series]").length,
      data.venues.length,
    );
    assert.equal(root.querySelectorAll("tbody tr").length, data.venues.length);
    assert.match(root.querySelector(".date")!.textContent!, /Public snapshot/);
  } finally {
    window.close();
  }
}
