import { createServer, type IncomingHttpHeaders } from "node:http";
import { once } from "node:events";
import type { TestContext } from "node:test";
import { Socket } from "node:net";
import assert from "node:assert/strict";
export interface Request {
  path: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown>;
}
export async function loopback(
  t: TestContext,
  reply: (request: Request) => unknown,
) {
  const requests: Request[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url!, "http://127.0.0.1");
    const body = raw.startsWith("{")
      ? JSON.parse(raw)
      : Object.fromEntries(new URLSearchParams(raw));
    const request = {
      path: url.pathname,
      query: url.searchParams,
      headers: req.headers,
      body,
    };
    requests.push(request);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(reply(request)));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert(address && typeof address !== "string");
  // Fail closed even if an SDK were to ignore its base URL or follow a redirect.
  const connect = Socket.prototype.connect;
  t.mock.method(
    Socket.prototype,
    "connect",
    function (this: Socket, ...args: unknown[]) {
      const opts = Array.isArray(args[0]) ? args[0][0] : args[0];
      assert.equal(opts.host, "127.0.0.1");
      assert.equal(Number(opts.port), address.port);
      return Reflect.apply(connect, this, args);
    },
  );
  return { baseUrl: `http://127.0.0.1:${address.port}` as const, requests };
}
export const meta: Record<string, unknown> = {
  allPerpMetas: [{ universe: [{ name: "BTC", szDecimals: 5 }] }],
  userRole: { role: "user" },
  perpDexs: [null],
  spotMeta: { tokens: [], universe: [] },
};
