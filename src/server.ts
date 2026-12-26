import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { options } from "./compare.js";
import { snapshot } from "./sdk.js";

const files = new Map([
  ["/", "demo.html"],
  ["/demo.html", "demo.html"],
  ["/iframe.html", "iframe.html"],
  ["/widget.js", "widget.js"],
  ["/example.json", "example.json"],
]);
export function createWidgetServer(load: typeof snapshot = snapshot) {
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Access-Control-Allow-Origin", "*");
    function error(status: number, message: string) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: message }));
    }
    if (req.method !== "GET") return error(405, "GET only");
    if (
      Object.keys(req.headers).some((key) =>
        /authorization|api[-_]?key|access[-_]?key/i.test(key),
      ) ||
      req.headers["content-length"] ||
      req.headers["transfer-encoding"]
    )
      return error(400, "Public requests only");
    try {
      const { pathname, searchParams } = new URL(req.url!, "http://localhost");
      if (pathname === "/api/snapshot") {
        let query;
        try {
          if (new Set(searchParams.keys()).size !== searchParams.size)
            throw Error();
          query = options(Object.fromEntries(searchParams));
        } catch {
          return error(400, "Invalid comparison options");
        }
        const data = await load(query);
        const available = data.venues.some((v) => v.missing < data.limit);
        res.writeHead(available ? 200 : 502, {
          "Content-Type": "application/json",
        });
        res.end(JSON.stringify(data));
        return;
      }
      const file = files.get(pathname);
      if (!file) return error(404, "Not found");
      const asset = await readFile(
        new URL(
          file === "widget.js" ? "../dist/widget.js" : "../public/" + file,
          import.meta.url,
        ),
      );
      res.setHeader(
        "Content-Type",
        file.endsWith(".html")
          ? "text/html; charset=utf-8"
          : file.endsWith(".js")
            ? "text/javascript; charset=utf-8"
            : "application/json",
      );
      res.end(asset);
    } catch {
      error(500, "Unable to serve request");
    }
  });
}
