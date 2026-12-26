import {
  compare,
  exchanges,
  options,
  type Exchange,
  type Snapshot,
} from "../src/compare.js";
import { number, pct } from "../src/format.js";
import { dot, modes, plot, type Mode } from "./chart.js";
import css from "./widget.css";

const tag = "multi-exchange-candle-compare";
const attributes = [
  "symbol",
  "exchanges",
  "interval",
  "limit",
  "theme",
  "mode",
  "snapshot-url",
  "api-url",
].map((k) => "data-" + k);
const name = (id: Exchange | null) => (id ? exchanges[id] : "—");

function source(el: HTMLElement) {
  const d = el.dataset;
  const url = new URL(
    d.snapshotUrl ?? d.apiUrl ?? "/api/snapshot",
    document.baseURI,
  );
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error();
  if (!d.snapshotUrl) {
    const q = options({
      symbol: d.symbol,
      exchanges: d.exchanges,
      limit: d.limit,
      interval: d.interval,
    });
    url.search = new URLSearchParams({
      ...q,
      limit: String(q.limit),
      exchanges: q.exchanges.join(","),
    }).toString();
  }
  return url;
}

// Rebuild metrics from whitelisted identifiers and numeric candles. No remote
// labels, HTML, error messages or precomputed values enter the templates.
function analyze(raw: Snapshot) {
  const { symbol, interval, limit, venues, asOf } = raw;
  if (
    typeof asOf !== "string" ||
    typeof symbol !== "string" ||
    typeof interval !== "string" ||
    !Number.isInteger(limit) ||
    !Number.isFinite(Date.parse(asOf)) ||
    !Array.isArray(venues) ||
    venues.length > 10
  )
    throw Error();
  const query = options({
    symbol,
    interval,
    limit,
    exchanges: venues.map((v) => v.exchange),
  });
  const bars = Object.fromEntries(
    venues.map((v) => [v.exchange, v.candles.filter(Boolean)]),
  );
  const s = compare(query, bars, Date.parse(asOf));
  if (!s.venues.some((v) => v.missing < s.limit)) throw Error();
  return s;
}

class CandleCompare extends HTMLElement {
  static observedAttributes = attributes;
  private root = this.attachShadow({ mode: "open" });
  private controller?: AbortController;
  private mode: Mode = "normalized";
  private hiddenVenues = new Set<Exchange>();
  private data?: Snapshot;
  private kind = "";
  private pairs = false;
  private resize?: ResizeObserver;
  private pending = false;
  connectedCallback() {
    this.schedule();
  }
  disconnectedCallback() {
    this.controller?.abort();
    this.resize?.disconnect();
  }
  attributeChangedCallback(attr: string) {
    if (attr === "data-theme") return;
    if (attr === "data-mode" && this.data) {
      this.mode = this.initialMode();
      this.render();
    } else this.schedule();
  }
  private initialMode() {
    const mode = this.dataset.mode ?? "";
    return Object.hasOwn(modes, mode) ? (mode as Mode) : "normalized";
  }
  private schedule() {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      if (this.isConnected) void this.refresh();
    });
  }
  async refresh() {
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this.resize?.disconnect();
    this.data = undefined;
    this.root.innerHTML = `<style>${css}</style><section role="status">Loading candles…</section>`;
    try {
      const response = await fetch(source(this), {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const raw = await response.json();
      if (controller.signal.aborted) return;
      this.data = analyze(raw);
      this.kind = raw.synthetic
        ? "Synthetic example"
        : this.dataset.snapshotUrl
          ? "Static snapshot"
          : "Public snapshot";
      this.mode = this.initialMode();
      this.hiddenVenues.clear();
      this.render();
    } catch {
      if (controller.signal.aborted) return;
      this.root.innerHTML = `<style>${css}</style><section role="alert">Candles unavailable. Check the source and comparison settings. <button>Retry</button></section>`;
      this.root.querySelector("button")!.onclick = () => void this.refresh();
    }
  }
  private render(focus?: string) {
    const s = this.data!;
    const active = s.venues.filter((v) => !this.hiddenVenues.has(v.exchange));
    const current = analyze({ ...s, venues: active });
    const total = active.reduce((count, v) => count + s.limit - v.missing, 0);
    const stats = [
      ["Max spread", number(current.maxSpreadBps) + " <small>bps</small>"],
      ["Leader", name(current.leader)],
      ["Laggard", name(current.laggard)],
      ["Coverage", number((total * 100) / (active.length * s.limit), 1) + "%"],
    ];
    const date = s.asOf.slice(0, 19).replace("T", " ") + " UTC";
    const nameCell = (id: Exchange) =>
      dot(s.venues.findIndex((v) => v.exchange === id)) + name(id);
    const summary = active.map((v) => {
      const ret = v.returnPct.at(-1);
      return `<tr><th>${nameCell(v.exchange)}</th><td>${v.market}</td><td>${number(v.price.at(-1))}</td><td class="${ret ? (ret > 0 ? "up" : "down") : ""}">${pct(ret, true)}</td><td>${pct(v.rangePct)}</td><td>${number(v.coveragePct, 1)}%</td><td>${v.missing}</td></tr>`;
    });
    const pairs = current.pairs.map(
      (p) =>
        `<tr><th>${nameCell(p.a)}</th><td>${nameCell(p.b)}</td><td>${p.overlap}</td><td>${number(p.correlation, 4)}</td><td>${number(p.meanAbsoluteBasisBps)}</td></tr>`,
    );
    const headings = this.pairs
      ? [
          "Exchange A",
          "Exchange B",
          "Shared bars",
          "Correlation",
          "Mean basis (bps)",
        ]
      : [
          "Exchange",
          "Market",
          "Close",
          "Return",
          "Range",
          "Coverage",
          "Missing",
        ];
    this.root.innerHTML = `<style>${css}</style>
 <section>
 <header><div><h2>${s.symbol}<span>${s.interval}</span><small>${s.limit} candles</small></h2>
 <div class="date"><strong>${this.kind}</strong> · ${date}</div></div>
 <nav aria-label="Chart mode">${Object.entries(modes)
   .map(
     ([id, label]) =>
       `<button id="${id}" aria-pressed="${this.mode === id}">${label}</button>`,
   )
   .join("")}</nav></header>
 <div class="stats">${stats.map(([label, value]) => `<div><small>${label}</small><b>${value}</b></div>`).join("")}</div>
 <div class="legend">${s.venues.map((v, i) => `<button id="${v.exchange}" aria-pressed="${!this.hiddenVenues.has(v.exchange)}" ${v.missing === s.limit ? "disabled" : ""}>${dot(i)}${name(v.exchange)}${v.missing === s.limit ? " · unavailable" : ""}</button>`).join("")}</div>
 <div class="plot"></div>
 <footer><button id="summary" aria-pressed="${!this.pairs}">Venue summary</button><button id="pairs" aria-pressed="${this.pairs}">Pairwise metrics</button></footer>
 <div class="scroll"><table><thead><tr>${headings.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
 <tbody>${this.pairs ? pairs.join("") || '<tr><td colspan="5">Select two or more venues.</td></tr>' : summary.join("")}</tbody></table></div>
 </section>`;
    const container = this.root.querySelector<HTMLElement>(".plot")!;
    const redraw = () => plot(container, s, this.hiddenVenues, this.mode);
    this.resize?.disconnect();
    redraw();
    if (typeof ResizeObserver !== "undefined") {
      let width = container.clientWidth;
      this.resize = new ResizeObserver(() => {
        if (container.clientWidth !== width) {
          width = container.clientWidth;
          redraw();
        }
      });
      this.resize.observe(container);
    }
    for (const button of this.root.querySelectorAll("button")) {
      button.onclick = () => {
        const id = button.id;
        if (Object.hasOwn(modes, id)) this.mode = id as Mode;
        else if (id === "pairs" || id === "summary")
          this.pairs = id === "pairs";
        else if (!this.hiddenVenues.delete(id as Exchange)) {
          if (!active.some((v) => v.exchange !== id && v.missing < s.limit))
            return;
          this.hiddenVenues.add(id as Exchange);
        }
        this.render(id);
      };
    }
    if (focus)
      this.root
        .querySelector<HTMLButtonElement>("button#" + focus)
        ?.focus({ preventScroll: true });
  }
}
if (!customElements.get(tag)) customElements.define(tag, CandleCompare);
const script = document.currentScript;
if (script && attributes.some((attr) => script.hasAttribute(attr))) {
  const element = document.createElement(tag);
  for (const attr of attributes)
    if (script.hasAttribute(attr))
      element.setAttribute(attr, script.getAttribute(attr)!);
  if (script.parentElement === document.head)
    document.addEventListener(
      "DOMContentLoaded",
      () => document.body.append(element),
      { once: true },
    );
  else script.after(element);
}
