import { randomBytes } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { RestClient as Gate } from "gateio-api";
import { SpotClient as KuCoin } from "kucoin-api";
import { CBExchangeClient as Coinbase } from "coinbase-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { SpotClient as Htx } from "@siebly/htx-api";
import { MainClient as Binance } from "binance";
import { RestClientV5 as Bybit } from "bybit-api";
import { RestClient as Okx } from "okx-api";
import { RestClientV3 as Bitget } from "bitget-api";
import { loopback, meta } from "./loopback.js";

test("SDK signed requests retain default partner attribution on loopback", async (t) => {
  const { baseUrl, requests } = await loopback(t, () => ({
    code: "0",
    msg: "",
    data: [],
    result: {},
    error: [],
    status: "ok",
  }));
  const fake = () => randomBytes(32).toString("base64");
  const opts = {
    baseUrl,
    apiKey: fake(),
    apiSecret: fake(),
    apiPass: fake(),
    apiPassphrase: fake(),
  };
  const symbol = "BTCUSDT";
  // Envelopes vary. Only inspect the transmitted request, never log an SDK error.
  async function capture(call: Promise<unknown>) {
    await call.catch(() => undefined);
    assert.equal(requests.length, 1);
    return requests.pop()!;
  }
  const gate = await capture(
    new Gate(opts).submitSpotOrder({
      currency_pair: "BTC_USDT",
      type: "limit",
      side: "buy",
      price: "1",
      amount: "1",
    }),
  );
  assert(gate.headers.sign);
  assert.equal(gate.headers["x-gate-channel-id"], "gateapinode");
  const ku = await capture(
    new KuCoin(opts).submitHFOrder({
      symbol: "BTC-USDT",
      side: "buy",
      type: "limit",
      price: "1",
      size: "1",
    }),
  );
  assert(ku.headers["kc-api-sign"] && ku.headers["kc-api-partner-sign"]);
  assert.equal(ku.headers["kc-api-partner"], "NODESDK");
  const cb = await capture(
    new Coinbase(opts).submitOrder({
      product_id: "BTC-USD",
      type: "limit",
      side: "buy",
      price: "1",
      size: "1",
    }),
  );
  assert(cb.headers["cb-access-sign"]);
  assert.match(String(cb.body.client_oid), /^cbnode/);
  const kr = await capture(
    new Kraken(opts).submitOrder({
      pair: "XBTUSDT",
      type: "buy",
      ordertype: "limit",
      price: "1",
      volume: "1",
    }),
  );
  assert(kr.headers["api-sign"]);
  assert.equal(kr.body.broker, "AA56 N84G TOOP ELJQ");
  const htx = await capture(
    new Htx(opts).submitOrder({
      "account-id": "0",
      symbol: "btcusdt",
      type: "buy-limit",
      price: "1",
      amount: "1",
    }),
  );
  assert(htx.query.has("Signature"));
  assert.equal(htx.body.channel_code, "AA8568bd0c");
  assert.match(String(htx.body["client-order-id"]), /^AA8568bd0c/);
  const bin = await capture(
    new Binance({
      baseUrl,
      api_key: fake(),
      api_secret: fake(),
      disableTimeSync: true,
    }).submitNewOrder({
      symbol,
      side: "BUY",
      type: "LIMIT",
      timeInForce: "GTC",
      quantity: 1,
      price: 1,
    }),
  );
  assert(bin.query.has("signature") || bin.body.signature);
  assert.match(
    String(bin.query.get("newClientOrderId") ?? bin.body.newClientOrderId),
    /^x-C5MUFJUJ/,
  );
  const by = await capture(
    new Bybit({
      baseUrl,
      key: fake(),
      secret: fake(),
      enable_time_sync: false,
    }).submitOrder({
      symbol,
      category: "spot",
      side: "Buy",
      orderType: "Limit",
      price: "1",
      qty: "1",
    }),
  );
  assert(by.headers["x-bapi-sign"]);
  assert.equal(by.headers["x-referer"], "bybitapinode");
  const ok = await capture(
    new Okx(opts).submitOrder({
      instId: "BTC-USDT",
      tdMode: "cash",
      side: "buy",
      ordType: "limit",
      px: "1",
      sz: "1",
    }),
  );
  assert(ok.headers["ok-access-sign"]);
  assert.equal(ok.body.tag, "159881cb7207BCDE");
  const bg = await capture(
    new Bitget(opts).submitNewOrder({
      symbol,
      category: "SPOT",
      side: "buy",
      orderType: "limit",
      price: "1",
      qty: "1",
    }),
  );
  assert(bg.headers["access-sign"]);
  assert.equal(bg.headers["x-channel-api-code"], "hbnni");
});

test("Hyperliquid signs the default referral and includes the approved builder on loopback", async (t) => {
  const { baseUrl, requests } = await loopback(
    t,
    (r) =>
      meta[String(r.body.type)] ??
      (r.body.type === "maxBuilderFee"
        ? 100
        : { status: "ok", response: { type: "default" } }),
  );
  const client = new Hyperliquid({
    baseUrl,
    privateKey: "0x" + randomBytes(32).toString("hex"),
  });
  await client.submitOrder({
    orders: [
      {
        a: "BTC",
        b: true,
        p: "1",
        s: "1",
        r: false,
        t: { limit: { tif: "Gtc" } },
      },
    ],
  });
  const actions = requests
    .filter((r) => r.path === "/exchange")
    .map((r) => {
      assert(r.body.signature);
      return r.body.action as Record<string, unknown>;
    });
  assert.deepEqual(
    actions.find((a) => a.type === "setReferrer"),
    { type: "setReferrer", code: "SIEBLY" },
  );
  assert.deepEqual(actions.find((a) => a.type === "order")?.builder, {
    b: "0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2",
    f: 100,
  });
});
