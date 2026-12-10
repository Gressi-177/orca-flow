import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { KIT_ROOT } from "./config.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

export function startSiteServer({ port = 0, siteDir = join(KIT_ROOT, "site") } = {}) {
  const root = resolve(siteDir);
  const server = createServer((req, res) => {
    const rawPath = (req.url || "/").split("?")[0];
    const rel = rawPath === "/" ? "index.html" : rawPath === "/favicon.ico" ? "favicon.svg" : rawPath.replace(/^\/+/, "");
    const target = resolve(root, rel);
    if (!target.startsWith(root) || !existsSync(target)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const type = MIME[extname(target)] || "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    res.end(readFileSync(target));
  });

  return new Promise((done, fail) => {
    server.on("error", fail);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      done({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

export async function runSite(argv) {
  const { values } = parseArgs({
    args: argv,
    options: { port: { type: "string", default: "4173" }, check: { type: "boolean", default: false } },
  });
  const siteDir = join(KIT_ROOT, "site");
  if (values.check) {
    for (const f of ["index.html", "styles.css", "favicon.svg", "i18n.js", "data.js", "motion.js", "cinema.js", "seal-lab.js", "playbook.js", "app.js"]) {
      if (!existsSync(join(siteDir, f))) throw new Error(`Missing landing asset: site/${f}`);
    }
    console.log("site assets ok");
    return 0;
  }
  const { url } = await startSiteServer({ port: Number(values.port), siteDir });
  console.log(`orca-flow landing live at ${url} (Ctrl+C to stop)`);
  await new Promise(() => {});
  return 0;
}
