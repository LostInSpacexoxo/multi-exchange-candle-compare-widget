# multi-exchange-candle-compare-widget

Compare closed OHLCV candles from ten exchanges in a Shadow DOM widget, a Node.js ESM library or a terminal. Requires Node.js 20+ for the CLI and server.

```sh
npm install multi-exchange-candle-compare-widget
npx multi-exchange-candle-compare-widget serve
```

**Hyperliquid disclosure.** The installed `@siebly/hyperliquid-api` **1.2.0** uses referral code **SIEBLY** and a **0.1% builder-fee approval** limit for trading. This widget, server and CLI are strictly read-only. They never submit orders, set referrals or request fee approval. No wallet or API credentials are needed or accepted.

To install from GitHub with npm instead, use the repository's build step during installation.

```sh
npm install github:LostInSpacexoxo/multi-exchange-candle-compare-widget
npx multi-exchange-candle-compare-widget serve
```

Open [the demo](http://127.0.0.1:8787/) for a **synthetic example dated 2026-01-15 12:00 UTC**. Select **Public data** or open [the public comparison](http://127.0.0.1:8787/?source=api) to request a fresh snapshot through the SDKs. The example is never used as a fallback. Snapshots show their UTC request time. Use Refresh to fetch again.

## Embed

With the server running, put this single classic script in the page body. The script inserts the element beside itself when it has configuration attributes.

```html
<script src="http://127.0.0.1:8787/widget.js"
        data-api-url="http://127.0.0.1:8787/api/snapshot"
        data-symbol="BTC/USDT" data-exchanges="all"
        data-interval="1h" data-limit="60"
        data-mode="normalized" data-theme="light"></script>
```

For an iframe, use the same local server. Add `&amp;source=example` for the dated synthetic fixture.

```html
<iframe title="Candle comparison" width="100%" height="1250"
  src="http://127.0.0.1:8787/iframe.html?symbol=BTC%2FUSDT&amp;exchanges=all&amp;interval=1h&amp;limit=60&amp;mode=return-pct&amp;theme=dark"></iframe>
```

To place multiple elements, load the script once without attributes. This same-origin example uses a saved snapshot.

```html
<script defer src="/widget.js"></script>
<multi-exchange-candle-compare
  data-snapshot-url="/candles.json"
  data-mode="price" data-theme="light">
</multi-exchange-candle-compare>
```

| Attribute | Accepted values and defaults |
| --- | --- |
| `data-symbol` | `BASE/QUOTE`, default `BTC/USDT` |
| `data-exchanges` | `all` or comma-separated exchange IDs |
| `data-interval` | `1m`, `5m`, `15m`, `1h` (default) |
| `data-limit` | 1–200 closed bars, default 60 |
| `data-mode` | `normalized` (Base-100, default), `return-pct`, `price` |
| `data-theme` | `light` (default) or `dark` |
| `data-api-url` | Public endpoint, default `/api/snapshot` on the embedding origin |
| `data-snapshot-url` | Static JSON from the CLI. Takes precedence over the endpoint and fixes the market, venues and window to the saved data. |

Hover the chart or focus it and use the arrow keys, Home and End. Escape hides the tooltip. Toggle venues in the legend to recalculate the visible comparison. The last available venue stays selected. Switch between the summary and pairwise metrics below the chart. Changing data attributes or calling `document.querySelector('multi-exchange-candle-compare').refresh()` can request a new snapshot. Mode and theme changes are local.

### Browser access and CORS

Exchange CORS policies can block direct browser reads. All exchange access runs through the Node SDKs. The browser only fetches public JSON, omits credentials and sends no telemetry. Use HTTP(S) source URLs without user information, query strings or fragments. The widget adds the comparison query to API URLs.

The local server binds to loopback by default and allows cross-origin public GET requests. It has no authentication or rate limiting. Keep it local. For other viewers, replace the loopback URLs with reachable HTTPS URLs and allow the embedding origin on the JSON host. HTTPS pages can block HTTP embeds.

For static hosting, copy `dist/widget.js` and the saved JSON to a web server. The bundled demo also needs `dist/demo.html` and `dist/example.json` in the same directory. Use HTTP(S) even when testing locally. Static snapshots display the stored `asOf` timestamp. Keep that field intact.

## CLI

```sh
npx multi-exchange-candle-compare-widget --help
npx multi-exchange-candle-compare-widget exchanges
npx multi-exchange-candle-compare-widget serve --port 8787 --host 127.0.0.1
```

The server prints `Listening on http://127.0.0.1:8787/`. The offline `exchanges` command prints these IDs and names.

```text
gateio        Gate.io
kucoin        KuCoin
coinbase      Coinbase
hyperliquid   Hyperliquid
kraken        Kraken
htx           HTX
binance       Binance
bybit         Bybit
okx           OKX
bitget        Bitget
```

Snapshot commands fetch on demand and can run without the local server.

```sh
npx multi-exchange-candle-compare-widget snapshot --symbol BTC/USDT --exchanges all --interval 1h --limit 60 --format table
npx multi-exchange-candle-compare-widget snapshot --symbol BTC/USDT --format json > candles.json
npx multi-exchange-candle-compare-widget snapshot --symbol ETH/USDT --exchanges binance,kraken --interval 5m --limit 24 --format csv
```

JSON contains the complete aligned candles and analytics. CSV contains one row per venue and time, including blanks for missing prices. Table mode shows the final grid slot and period metrics. Here is the actual table formatter output for the **synthetic demo snapshot**.

```text
BTC/USDT  60 × 1h  as of 2026-01-15T12:00:00.000Z
Exchange  Market        Close  Base-100  Return  Range  Coverage  Missing
Binance   BTC/USDT  97,820.04    103.84  +3.84%  3.97%   100.00%        0
Coinbase  BTC/USD   97,390.31    103.34  +3.34%  3.95%   100.00%        0
Kraken    BTC/USDT  97,119.66    103.01  +3.01%  3.88%   100.00%        0
Bybit     BTC/USDT  96,975.12    102.81  +2.81%  3.53%   100.00%        0
OKX       BTC/USDT  96,622.13    102.38  +2.38%  3.49%   100.00%        0
Max spread 134.86 bps  Leader binance  Laggard okx
```

## Node and HTTP

```js
import { snapshot, format } from 'multi-exchange-candle-compare-widget'

const result = await snapshot({
  symbol: 'BTC/USDT',
  exchanges: ['gateio', 'kucoin', 'kraken'],
  interval: '1h',
  limit: 60
})
console.log(format(result, 'table'))
console.log(result.pairs)
```

`GET /api/snapshot?symbol=BTC%2FUSDT&exchanges=all&interval=1h&limit=60` returns the same JSON. Invalid parameters return 400. A failed venue has zero coverage. The server returns 502 with the comparison if every venue has zero coverage. The CLI writes available results and exits nonzero if any selected venue has no valid candles. Missing listings, outages, regional restrictions and rate limits can affect coverage.

Use `compare(options, bars, now)` offline. Supply a map from exchange IDs to arrays of `{ time, open, high, low, close, volume }` with numeric prices, base volume and UTC opening times in milliseconds. The optional clock is also in milliseconds. Use `createWidgetServer()` for an unbound Node HTTP server.

### Reading the comparison

- The grid ends before the currently forming candle. The last valid duplicate wins. Invalid OHLCV, off-grid timestamps and missing bars leave gaps. Coverage is the share of requested slots with valid bars.
- Base-100 is 100 × close / first available close for each venue. Cumulative return is that index minus 100. Late starts have shorter baselines. Leader and laggard rank full-window returns only when both endpoint prices exist. A single eligible venue or a flat tie gives no ranking.
- Range is 100 × (highest high − lowest low) / lowest low. Spread is 10,000 × (highest close − lowest close) / lowest close at each shared timestamp. The summary shows its period maximum.
- Mean absolute basis averages the same two-price spread over each pair's overlapping closes. Correlation is Pearson's r over consecutive simple returns shared by the pair. It skips gaps and is undefined for constant series or fewer than two paired returns. Undefined metrics appear as JSON null or a dash.
- Coinbase uses the USD spot product for USDT requests. Hyperliquid uses the base asset's USD perpetual for USD, USDC and USDT requests. Kraken uses XBT for BTC. Other markets use venue-specific symbol separators and interval codes. The market column identifies the instrument. No currency conversion or funding adjustment is applied, so spreads can include quote and contract differences.

## Exchange SDKs

All market reads use the Siebly SDK methods. They provide exchange-specific request and response types, signing support and WebSocket reconnect handling. This project uses public REST snapshots and keeps the SDKs' default attribution intact. Signed requests exist only in tests with ephemeral dummy inputs against a socket-restricted local mock.

| Venue | npm | GitHub |
| --- | --- | --- |
| Gate.io | [gateio-api](https://www.npmjs.com/package/gateio-api) | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| KuCoin | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Coinbase | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Hyperliquid | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Kraken | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |
| Binance | [binance](https://www.npmjs.com/package/binance) | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | [bybit-api](https://www.npmjs.com/package/bybit-api) | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | [okx-api](https://www.npmjs.com/package/okx-api) | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | [bitget-api](https://www.npmjs.com/package/bitget-api) | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |

## Development

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npm test
npm run verify:package
```

The offline suite uses local fixtures and loopback. Package verification installs a fresh tarball and needs npm registry access. The optional `RUN_LIVE_TESTS=1 npm run test:live` contacts all ten exchanges via the local endpoint with no API keys. Only run it where public exchange access is permitted. It fails on any venue failure and refuses to run without explicit opt-in.

MIT licensed.
