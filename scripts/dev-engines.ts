/* Local Viyoga gateway: serves the built `public/` site and reverse-proxies the
 * two engine backends under same-origin prefixes so cookies, uploads and
 * downloads behave exactly as they will behind the Cloudflare worker.
 *
 *   bun scripts/dev-engines.ts            # http://127.0.0.1:8790
 *   PORT=9000 bun scripts/dev-engines.ts
 *
 * Env: CONVERTX_ORIGIN (default http://127.0.0.1:3000)
 *      STIRLING_ORIGIN (default http://127.0.0.1:8080)
 *      PUBLIC_DIR      (default <repo>/public)
 */
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "..");
const PUBLIC = process.env.PUBLIC_DIR || path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 8790);
const MOUNTS = [
  { prefix: "/engine/convertx", origin: (process.env.CONVERTX_ORIGIN || "http://127.0.0.1:3000").replace(/\/$/, "") },
  { prefix: "/engine/stirling", origin: (process.env.STIRLING_ORIGIN || "http://127.0.0.1:8080").replace(/\/$/, "") },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".atom": "application/atom+xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".pdf": "application/pdf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".zip": "application/zip",
};

function rewriteSetCookie(cookie: string, prefix: string): string {
  let out = cookie.replace(/;\s*Domain=[^;]*/gi, "");
  if (/;\s*Path=\/(?:;|$)/i.test(out)) out = out.replace(/;\s*Path=\/(?=;|$)/gi, `; Path=${prefix}`);
  else out += `; Path=${prefix}`;
  return out;
}

function rewriteLocation(location: string, mount: { prefix: string; origin: string }): string {
  if (location.startsWith(mount.prefix)) return location;
  if (location.startsWith(mount.origin)) return mount.prefix + location.slice(mount.origin.length);
  if (location.startsWith("/")) return mount.prefix + location;
  return location;
}

async function proxy(req: Request, url: URL, mount: { prefix: string; origin: string }): Promise<Response> {
  const rest = url.pathname.slice(mount.prefix.length) || "/";
  const target = `${mount.origin}${rest}${url.search}`;
  const headers = new Headers();
  for (const [k, v] of req.headers) {
    const key = k.toLowerCase();
    if (key === "host" || key === "connection" || key === "content-length" || key === "accept-encoding" || key === "origin" || key === "referer") continue;
    headers.set(k, v);
  }
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      redirect: "manual",
    });
  } catch (err) {
    return Response.json(
      { error: "engine_unreachable", message: `Cannot reach ${mount.origin}: ${(err as Error).message}` },
      { status: 502 },
    );
  }

  const out = new Headers();
  for (const [k, v] of upstream.headers) {
    const key = k.toLowerCase();
    if (key === "set-cookie" || key === "content-encoding" || key === "content-length" || key === "transfer-encoding" || key === "connection") continue;
    if (key === "location") {
      out.set(k, rewriteLocation(v, mount));
      continue;
    }
    out.append(k, v);
  }
  const cookies = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : [];
  for (const c of cookies) out.append("set-cookie", rewriteSetCookie(c, mount.prefix));
  out.set("cache-control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

async function serveStatic(url: URL): Promise<Response> {
  let rel: string;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (rel.endsWith("/")) rel += "index.html";
  const candidates = [];
  if (!path.extname(rel)) {
    candidates.push(rel + "/index.html", rel + ".html");
  }
  candidates.push(rel);
  for (const cand of candidates) {
    const filePath = path.join(PUBLIC, path.normalize(cand));
    if (!filePath.startsWith(PUBLIC)) continue;
    const file = Bun.file(filePath);
    if (await file.exists()) {
      const headers: Record<string, string> = { "cache-control": "no-store" };
      const ext = path.extname(filePath).toLowerCase();
      if (MIME[ext]) headers["content-type"] = MIME[ext];
      if (!url.pathname.endsWith("/") && cand.endsWith("/index.html")) {
        return Response.redirect(url.origin + url.pathname + "/" + url.search, 308);
      }
      return new Response(file, { headers });
    }
  }
  const notFound = Bun.file(path.join(PUBLIC, "404.html"));
  if (await notFound.exists()) {
    return new Response(notFound, { status: 404, headers: { "content-type": MIME[".html"], "cache-control": "no-store" } });
  }
  return new Response("Not found", { status: 404 });
}

const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  idleTimeout: 255,
  async fetch(req) {
    const url = new URL(req.url);
    for (const mount of MOUNTS) {
      if (url.pathname === mount.prefix || url.pathname.startsWith(mount.prefix + "/")) {
        return proxy(req, url, mount);
      }
    }
    return serveStatic(url);
  },
});

console.log(`viyoga gateway  http://127.0.0.1:${server.port}  ->  ${PUBLIC}`);
console.log(`  /engine/convertx  ->  ${MOUNTS[0].origin}`);
console.log(`  /engine/stirling  ->  ${MOUNTS[1].origin}`);
