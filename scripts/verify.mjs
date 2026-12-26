import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = mkdtempSync(join(tmpdir(), "candle-pack-"));
const name = "multi-exchange-candle-compare-widget";
try {
  const [pack] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", root],
      { encoding: "utf8" },
    ),
  );
  const files = pack.files.map((f) => f.path);
  const expected = [
    "LICENSE",
    "README.md",
    "package.json",
    "dist/demo.html",
    "dist/iframe.html",
    "dist/widget.js",
    "dist/example.json",
    ...["cli", "index", "sdk", "compare", "format", "server"].flatMap((s) => [
      "dist/" + s + ".js",
      "dist/" + s + ".d.ts",
    ]),
  ];
  assert.deepEqual(files.sort(), expected.sort());
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd: root, encoding: "utf8" });
  run("npm", [
    "install",
    "--ignore-scripts",
    "--no-fund",
    "--no-audit",
    join(root, pack.filename),
  ]);
  const installed = join(root, "node_modules", name);
  const unsafe = [
    /\/(?:home|workspace|Users|tmp|private\/var)\/|[a-z]:\\(?:Users|Windows)\\/i,
    /-----BEGIN [^-]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|npm_|AKIA)[a-zA-Z0-9_]{16,}/,
    /(?:api[_-]?(?:key|secret)|private[_-]?key|password|token)["']?\s*[:=]\s*['"][^'"]{5,}/i,
    /https?:\/\/[^/\s]+:[^/\s]+@/,
  ];
  for (const file of files) {
    const contents = readFileSync(join(installed, file), "utf8");
    for (const pattern of unsafe)
      assert(
        !pattern.test(contents),
        "Unexpected local path or sensitive content in " + file,
      );
    if (file === "dist/widget.js") {
      assert.match(contents, /customElements\.define/);
      assert.doesNotMatch(
        contents,
        /node:|\brequire\(|process\.|apiKey|apiSecret|privateKey|submitOrder|\bimport\s*[(\w{]/,
      );
    }
    if (file.endsWith(".html")) assert.match(contents, /src="\.\/widget.js"/);
  }
  const cli = join(root, "node_modules", ".bin", name);
  assert.match(run(cli, ["--help"]), /snapshot --symbol/);
  assert.equal(run(cli, ["exchanges"]).trim().split("\n").length, 10);
  run(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {compare,snapshot,createWidgetServer} from '${name}'
 import assert from 'node:assert/strict'
 assert.equal(compare({},{}).venues.length,10)
 assert.equal(typeof snapshot,'function')
 assert.equal(typeof createWidgetServer,'function')
 `,
  ]);
  console.log(
    pack.filename,
    files.length + " files. Contents, installation, CLI and ESM checks passed.",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
