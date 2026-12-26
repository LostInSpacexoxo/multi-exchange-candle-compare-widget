import { exchanges, type Snapshot, type Exchange } from "../src/compare.js";
import { number, pct } from "../src/format.js";

export const modes = {
  normalized: "Base-100",
  "return-pct": "Return %",
  price: "Raw Close",
};
export type Mode = keyof typeof modes;
export type Venue = Snapshot["venues"][number];
export const dot = (index: number) =>
  `<i style="--ink:var(--line${index})"></i>`;

export function plot(
  container: HTMLElement,
  data: Snapshot,
  hidden: Set<Exchange>,
  mode: Mode,
) {
  const width = Math.max(270, container.clientWidth || 800);
  const compact = width < 530;
  const height = compact ? 220 : 280;
  const left = mode === "price" ? 85 : 60;
  const right = width - 13;
  const visible = data.venues.flatMap((v, i) =>
    hidden.has(v.exchange)
      ? []
      : [
          {
            index: i,
            id: v.exchange,
            values: v[mode === "return-pct" ? "returnPct" : mode],
          },
        ],
  );
  const points = visible
    .flatMap((v) => v.values)
    .filter((n): n is number => n !== null);
  if (!points.length) {
    container.textContent = "No candles in view.";
    return;
  }
  const min = Math.min(...points),
    max = Math.max(...points);
  const padding = (max - min || Math.abs(max) * 0.01 || 1) * 0.09;
  const top = max + padding,
    bottom = min - padding;
  const x = (i: number) =>
    left + (right - left) * (data.limit === 1 ? 0.5 : i / (data.limit - 1));
  const y = (n: number) => 12 + ((height - 24) * (top - n)) / (top - bottom);
  const digits = Math.min(
    8,
    Math.max(2, Math.ceil(-Math.log10((top - bottom) / 5)) + 1),
  );
  const label = (n: number | null) =>
    mode === "return-pct" ? pct(n, true) : number(n, digits);
  const rows = Array.from({ length: 6 }, (_, i) => {
    const value = top - ((top - bottom) * i) / 5;
    const pos = y(value);
    return `<line class="grid" x1="${left}" y1="${pos}" x2="${right}" y2="${pos}"/><text x="${left - 12}" y="${pos + 4}" text-anchor="end">${label(value)}</text>`;
  });
  const ticks = Math.min(
    compact ? 3 : Math.min(7, Math.floor(width / 130)),
    data.limit,
  );
  const dates = Array.from({ length: ticks }, (_, i) => {
    const index = Math.round(((data.limit - 1) * i) / Math.max(1, ticks - 1));
    const date = new Date(data.times[index]!);
    const day = date.toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    });
    return `<text x="${x(index)}" y="${height + 13}" text-anchor="${i === ticks - 1 ? "end" : i === 0 ? "start" : "middle"}">${(!compact && data.interval === "1h" && data.limit > 24 ? day + " · " : "") + date.toISOString().slice(11, 16)}</text>`;
  });
  const lines = visible.map(({ index, values, id }) => {
    const d = values
      .map((p, i) =>
        p === null
          ? ""
          : (values[i - 1] == null ? "M" : "L") +
            x(i).toFixed(2) +
            " " +
            y(p).toFixed(2) +
            (values[i - 1] == null ? "l0 0" : ""),
      )
      .join(" ");
    const last = values.at(-1);
    return `<g style="color:var(--line${index})"><path data-series="${id}" d="${d}" stroke="currentColor" stroke-width="2.35" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${last == null ? "" : `<circle cx="${right}" cy="${y(last)}" r="4" fill="currentColor" stroke="var(--card)" stroke-width="1.5"/>`}</g>`;
  });
  container.innerHTML = `<svg width="100%" viewBox="0 0 ${width} ${height + 22}" tabindex="0" role="slider" aria-label="Inspect candle, use arrow keys" aria-valuemin="1" aria-valuemax="${data.limit}" aria-valuenow="${data.limit}">${rows.join("")}${dates.join("")}${lines.join("")}<g class="cursor"></g></svg><aside role="tooltip" hidden></aside>`;
  const svg = container.querySelector("svg")!;
  const cursor = svg.querySelector(".cursor")!;
  const tip = container.querySelector("aside")!;
  let current = data.limit - 1;
  function show(i: number) {
    current = Math.max(0, Math.min(data.limit - 1, i));
    const px = x(current);
    cursor.innerHTML =
      `<line x1="${px}" y1="8" x2="${px}" y2="${height - 8}" stroke="var(--muted)" stroke-dasharray="4 3"/>` +
      visible
        .map((v) => {
          const p = v.values[current];
          return p == null
            ? ""
            : `<circle cx="${px}" cy="${y(p)}" r="4" fill="var(--line${v.index})" stroke="var(--card)"/>`;
        })
        .join("");
    tip.hidden = false;
    tip.innerHTML =
      `<small>${new Date(data.times[current]!).toISOString().slice(0, 16).replace("T", " ")} UTC</small>` +
      visible
        .map(
          (v) =>
            `<div>${dot(v.index)}${exchanges[v.id]} <b>${label(v.values[current]!)}</b></div>`,
        )
        .join("");
    tip.style.left =
      Math.max(
        0,
        Math.min(
          width - tip.offsetWidth,
          px > width * 0.55 ? px - tip.offsetWidth - 12 : px + 12,
        ),
      ) + "px";
    svg.setAttribute("aria-valuenow", String(current + 1));
    svg.setAttribute("aria-valuetext", tip.textContent!);
  }
  function hide() {
    tip.hidden = true;
    cursor.replaceChildren();
  }
  svg.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const px = ((event.clientX - box.left) * width) / (box.width || width);
    show(Math.round(((px - left) / (right - left)) * (data.limit - 1)));
  });
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("focus", () => show(current));
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return hide();
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    show(
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? data.limit - 1
          : current + (e.key === "ArrowRight" ? 1 : -1),
    );
  });
}
