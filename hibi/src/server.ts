// ---------------------------------------------------------------------------
// Hibi server. One Bun file: serves the page, its small API and the icons.
// Storage is Postgres (DATABASE_URL). Every tracker lives in a "space" that is
// addressed by an unguessable key in the URL: /k/<key>/
// ---------------------------------------------------------------------------
import { SQL } from "bun";

declare const ASSETS: Record<string, string>; // provided by the build (see build.ts)

const PORT = Number(Bun.env.PORT ?? 3000);
const MAX_SPACES = Number(Bun.env.MAX_SPACES ?? 25);
const MAX_HABITS = 150;
const MAX_NOTES = 300;
const MAX_BODY = 256 * 1024;

if (!Bun.env.DATABASE_URL) console.error("DATABASE_URL is not set; the database calls will fail");
const sql = new SQL(Bun.env.DATABASE_URL ?? "postgres://localhost/hibi");

// ---- embedded assets -------------------------------------------------------
const gz: Record<string, Uint8Array> = {};
const raw: Record<string, Uint8Array> = {};
const etag: Record<string, string> = {};
for (const name of ["page", "notes", "landing", "sw"]) {
  gz[name] = Buffer.from(ASSETS[name], "base64");
  raw[name] = Bun.gunzipSync(gz[name]);
  etag[name] = '"' + new Bun.CryptoHasher("sha1").update(gz[name]).digest("hex").slice(0, 16) + '"';
}
const ICON_PNG = Buffer.from(ASSETS.icon180, "base64");
const ICON_SVG = ASSETS.iconSvg;

const MANIFEST = JSON.stringify({
  name: "Hibi",
  short_name: "Hibi",
  description: "Small rituals, day by day.",
  start_url: "./",
  scope: "./",
  display: "standalone",
  orientation: "portrait",
  background_color: "#F2EEE6",
  theme_color: "#F2EEE6",
  icons: [
    { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
    { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
  ],
});

// ---- headers ---------------------------------------------------------------
const SEC: Record<string, string> = {
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};
const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; " +
  "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const wantsGzip = (req: Request) => (req.headers.get("accept-encoding") ?? "").includes("gzip");

function asset(req: Request, name: string, type: string, extra: Record<string, string> = {}) {
  const head: Record<string, string> = {
    "content-type": type,
    "cache-control": "no-cache",
    etag: etag[name],
    vary: "accept-encoding",
    ...SEC,
    ...extra,
  };
  if (req.headers.get("if-none-match") === etag[name]) return new Response(null, { status: 304, headers: head });
  if (wantsGzip(req)) return new Response(gz[name], { headers: { ...head, "content-encoding": "gzip" } });
  return new Response(raw[name], { headers: head });
}

function json(req: Request, data: unknown, status = 200) {
  const body = JSON.stringify(data);
  const head: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...SEC,
  };
  if (body.length > 1400 && wantsGzip(req)) {
    return new Response(Bun.gzipSync(Buffer.from(body)), {
      status,
      headers: { ...head, "content-encoding": "gzip", vary: "accept-encoding" },
    });
  }
  return new Response(body, { status, headers: head });
}

function text(body: string, status = 200, type = "text/plain; charset=utf-8", extra: Record<string, string> = {}) {
  return new Response(body, { status, headers: { "content-type": type, "cache-control": "no-store", ...SEC, ...extra } });
}

const NOT_FOUND_HTML =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<title>Hibi</title><body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#F2EEE6;" +
  'color:#2B2926;font:17px/1.5 -apple-system,system-ui,sans-serif;text-align:center;padding:32px">' +
  "<div><p style=\"font-size:28px;font-weight:300;margin:0 0 8px\">Nothing here.</p>" +
  '<p style="color:#6E6960;margin:0">This link doesn&rsquo;t lead anywhere. Check that it was copied in full.</p></div>';

// ---- database --------------------------------------------------------------
async function initDb() {
  for (let attempt = 1; ; attempt++) {
    try {
      await sql`CREATE TABLE IF NOT EXISTS spaces (
        key text PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        settings jsonb NOT NULL DEFAULT '{}'::jsonb
      )`;
      await sql`CREATE TABLE IF NOT EXISTS habits (
        space text NOT NULL REFERENCES spaces(key) ON DELETE CASCADE,
        id text NOT NULL,
        name text NOT NULL,
        color int NOT NULL DEFAULT 0,
        per_week int NOT NULL DEFAULT 7,
        pos double precision NOT NULL DEFAULT 0,
        created_day text NOT NULL,
        archived boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (space, id)
      )`;
      await sql`CREATE TABLE IF NOT EXISTS checks (
        space text NOT NULL,
        habit text NOT NULL,
        day text NOT NULL,
        tod int,
        at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (space, habit, day),
        FOREIGN KEY (space, habit) REFERENCES habits(space, id) ON DELETE CASCADE
      )`;
      await sql`CREATE TABLE IF NOT EXISTS notes (
        space text NOT NULL REFERENCES spaces(key) ON DELETE CASCADE,
        id text NOT NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        seen_at timestamptz,
        seen_day text,
        PRIMARY KEY (space, id)
      )`;
      return;
    } catch (err) {
      if (attempt >= 20) throw err;
      console.log(`database not ready (attempt ${attempt}): ${String(err).slice(0, 200)}`);
      await Bun.sleep(2000);
    }
  }
}

const known = new Set<string>();
async function spaceExists(key: string) {
  if (known.has(key)) return true;
  const rows = await sql`SELECT 1 FROM spaces WHERE key = ${key}`;
  if (rows.length) known.add(key);
  return rows.length > 0;
}

function randomKey(len = 22) {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < 224 && out.length < len) out += abc[b % 56];
    }
  }
  return out;
}

function parseSettings(v: unknown): Record<string, unknown> {
  if (v && typeof v === "object") return v as Record<string, unknown>;
  if (typeof v === "string") {
    try {
      const o = JSON.parse(v);
      if (o && typeof o === "object") return o;
    } catch {}
  }
  return {};
}

async function getState(key: string) {
  const [space, habits, checks, notes, last] = await Promise.all([
    sql`SELECT settings FROM spaces WHERE key = ${key}`,
    sql`SELECT id, name, color, per_week, pos, created_day, archived FROM habits WHERE space = ${key} ORDER BY pos, created_day, id`,
    sql`SELECT habit, day, tod FROM checks WHERE space = ${key}`,
    sql`SELECT id, body FROM notes WHERE space = ${key} AND seen_at IS NULL ORDER BY created_at, id`,
    sql`SELECT max(seen_day) AS d FROM notes WHERE space = ${key}`,
  ]);
  const byHabit: Record<string, Record<string, number>> = {};
  for (const c of checks) (byHabit[c.habit] ??= {})[c.day] = c.tod == null ? -1 : Number(c.tod);
  return {
    v: 1,
    settings: parseSettings(space[0]?.settings),
    habits: habits.map((h: any) => ({
      id: h.id,
      name: h.name,
      color: Number(h.color),
      perWeek: Number(h.per_week),
      pos: Number(h.pos),
      createdDay: h.created_day,
      archived: !!h.archived,
    })),
    checks: byHabit,
    notes: notes.map((n: any) => ({ id: n.id, body: n.body })),
    lastNoteDay: last[0]?.d ?? "",
  };
}

// ---- validation ------------------------------------------------------------
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID_RE.test(v);
const isDay = (v: unknown): v is string => typeof v === "string" && DAY_RE.test(v);
const int = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt;
function clean(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
  return s.length ? s : null;
}
function cleanMultiline(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, max);
  return s.length ? s : null;
}

const SETTING_KEYS: Record<string, (v: unknown) => unknown> = {
  name: (v) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40) : undefined),
  sound: (v) => (typeof v === "boolean" ? v : undefined),
};

// Applies one client operation. Every operation is idempotent, so the client
// can safely resend a batch it is not sure was received. Returns false if the
// operation was malformed and skipped.
async function applyOp(tx: any, key: string, op: any): Promise<boolean> {
  if (!op || typeof op !== "object") return false;
  switch (op.t) {
    case "habit": {
      const name = clean(op.name, 80);
      if (!isId(op.id) || !name || !isDay(op.createdDay)) return false;
      const color = int(op.color, 0, 7, 0);
      const perWeek = int(op.perWeek, 0, 7, 7);
      const pos = typeof op.pos === "number" && Number.isFinite(op.pos) ? op.pos : 0;
      const archived = op.archived === true;
      await tx`
        INSERT INTO habits (space, id, name, color, per_week, pos, created_day, archived)
        SELECT ${key}, ${op.id}, ${name}, ${color}::int, ${perWeek}::int, ${pos}::float8, ${op.createdDay}, ${archived}::boolean
        WHERE (SELECT count(*) FROM habits WHERE space = ${key}) < ${MAX_HABITS}::int
           OR EXISTS (SELECT 1 FROM habits WHERE space = ${key} AND id = ${op.id})
        ON CONFLICT (space, id) DO UPDATE SET
          name = EXCLUDED.name, color = EXCLUDED.color, per_week = EXCLUDED.per_week, pos = EXCLUDED.pos,
          created_day = EXCLUDED.created_day, archived = EXCLUDED.archived, updated_at = now()`;
      return true;
    }
    case "del": {
      if (!isId(op.id)) return false;
      await tx`DELETE FROM habits WHERE space = ${key} AND id = ${op.id}`;
      return true;
    }
    case "check": {
      if (!isId(op.h) || !isDay(op.d)) return false;
      if (op.on === false) {
        await tx`DELETE FROM checks WHERE space = ${key} AND habit = ${op.h} AND day = ${op.d}`;
        return true;
      }
      const tod = typeof op.tod === "number" && op.tod >= 0 && op.tod < 1440 ? Math.round(op.tod) : null;
      await tx`
        INSERT INTO checks (space, habit, day, tod)
        SELECT ${key}, ${op.h}, ${op.d}, ${tod}::int
        WHERE EXISTS (SELECT 1 FROM habits WHERE space = ${key} AND id = ${op.h})
        ON CONFLICT (space, habit, day) DO NOTHING`;
      return true;
    }
    case "set": {
      const fn = typeof op.k === "string" ? SETTING_KEYS[op.k] : undefined;
      const v = fn ? fn(op.v) : undefined;
      if (v === undefined) return false;
      // ::text first, so the driver sends plain text and Postgres parses it; a bare ::jsonb gets double-encoded
      await tx`UPDATE spaces SET settings = settings || ${JSON.stringify({ [op.k]: v })}::text::jsonb WHERE key = ${key}`;
      return true;
    }
    case "seen": {
      if (!isId(op.id) || !isDay(op.day)) return false;
      await tx`UPDATE notes SET seen_at = now(), seen_day = ${op.day} WHERE space = ${key} AND id = ${op.id} AND seen_at IS NULL`;
      return true;
    }
    case "note": {
      const body = cleanMultiline(op.body, 600);
      if (!isId(op.id) || !body) return false;
      await tx`
        INSERT INTO notes (space, id, body)
        SELECT ${key}, ${op.id}, ${body}
        WHERE (SELECT count(*) FROM notes WHERE space = ${key}) < ${MAX_NOTES}::int
        ON CONFLICT (space, id) DO NOTHING`;
      return true;
    }
    case "noteDel": {
      if (!isId(op.id)) return false;
      await tx`DELETE FROM notes WHERE space = ${key} AND id = ${op.id}`;
      return true;
    }
  }
  return false;
}

async function readJson(req: Request): Promise<any> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) throw new HttpError(413, "too large");
  const body = await req.text();
  if (body.length > MAX_BODY) throw new HttpError(413, "too large");
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "bad json");
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// a leading = + - @ would be run as a formula by a spreadsheet, so those cells get a leading apostrophe
const csvCell = (v: string) => {
  const s = /^[=+\-@]/.test(v) ? "'" + v : v;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const hhmm = (tod: number | null) =>
  tod == null ? "" : String(Math.floor(tod / 60)).padStart(2, "0") + ":" + String(tod % 60).padStart(2, "0");

// ---- creating spaces (rate limited) ----------------------------------------
const created = new Map<string, number[]>();
function allowCreate(ip: string) {
  const now = Date.now();
  const recent = (created.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (recent.length >= 5) return false;
  recent.push(now);
  created.set(ip, recent);
  if (created.size > 5000) created.clear();
  return true;
}

// ---- routing ---------------------------------------------------------------
async function handle(req: Request, server: any): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (path === "/healthz") return json(req, { ok: true, sha: SOURCE_SHA.slice(0, 12) });
  if (path === "/icon-180.png" || path === "/apple-touch-icon.png" || path === "/apple-touch-icon-precomposed.png") {
    return new Response(ICON_PNG, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", ...SEC } });
  }
  if (path === "/icon.svg" || path === "/favicon.ico") {
    return new Response(ICON_SVG, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", ...SEC } });
  }
  if (path === "/robots.txt") return text("User-agent: *\nDisallow: /\n");
  if (path === "/") return asset(req, "landing", "text/html; charset=utf-8", { "content-security-policy": CSP });

  if (path === "/api/new" && method === "POST") {
    // the proxy's own view of the caller; the left end of x-forwarded-for is whatever the caller claims
    const ip = req.headers.get("x-real-ip")?.trim() || (req.headers.get("x-forwarded-for") ?? "").split(",").pop()!.trim() || server?.requestIP?.(req)?.address || "?";
    if (!allowCreate(ip)) return json(req, { error: "slow down" }, 429);
    const count = (await sql`SELECT count(*)::int AS n FROM spaces`)[0].n;
    if (count >= MAX_SPACES) return json(req, { error: "full" }, 403);
    const key = randomKey();
    await sql`INSERT INTO spaces (key) VALUES (${key})`;
    known.add(key);
    console.log(`space created (${count + 1}/${MAX_SPACES})`);
    return json(req, { key });
  }

  const m = /^\/k\/([A-Za-z0-9]{16,40})(\/.*)?$/.exec(path);
  if (!m) return text(NOT_FOUND_HTML, 404, "text/html; charset=utf-8");
  const key = m[1];
  const rest = m[2];
  if (!(await spaceExists(key))) {
    return rest?.startsWith("/api/") ? json(req, { error: "not found" }, 404) : text(NOT_FOUND_HTML, 404, "text/html; charset=utf-8");
  }
  if (!rest) return new Response(null, { status: 308, headers: { location: `/k/${key}/`, ...SEC } });

  if (method === "GET" || method === "HEAD") {
    switch (rest) {
      case "/":
        return asset(req, "page", "text/html; charset=utf-8", { "content-security-policy": CSP });
      case "/notes":
        return asset(req, "notes", "text/html; charset=utf-8", { "content-security-policy": CSP });
      case "/sw.js":
        return asset(req, "sw", "text/javascript; charset=utf-8");
      case "/manifest.webmanifest":
        return text(MANIFEST, 200, "application/manifest+json; charset=utf-8", { "cache-control": "no-cache" });
      case "/api/state":
        return json(req, await getState(key));
      case "/api/notes": {
        const rows = await sql`SELECT id, body, created_at, seen_day FROM notes WHERE space = ${key} ORDER BY created_at DESC, id`;
        return json(req, {
          notes: rows.map((n: any) => ({ id: n.id, body: n.body, createdAt: new Date(n.created_at).toISOString(), seenDay: n.seen_day ?? "" })),
        });
      }
      case "/api/export.csv": {
        const rows = await sql`
          SELECT h.name, c.day, c.tod FROM checks c JOIN habits h ON h.space = c.space AND h.id = c.habit
          WHERE c.space = ${key} ORDER BY c.day, h.name`;
        const lines = ["ritual,date,time"];
        for (const r of rows) lines.push(`${csvCell(r.name)},${r.day},${hhmm(r.tod == null ? null : Number(r.tod))}`);
        return text(lines.join("\n") + "\n", 200, "text/csv; charset=utf-8", {
          "content-disposition": 'attachment; filename="hibi.csv"',
        });
      }
    }
  }

  if (method === "POST" && rest === "/api/ops") {
    const body = await readJson(req);
    const ops = Array.isArray(body?.ops) ? body.ops.slice(0, 500) : null;
    if (!ops) throw new HttpError(400, "ops missing");
    let applied = 0;
    await sql.begin(async (tx: any) => {
      for (const op of ops) if (await applyOp(tx, key, op)) applied++;
    });
    return json(req, { ok: true, applied, skipped: ops.length - applied });
  }

  return rest.startsWith("/api/") ? json(req, { error: "not found" }, 404) : text(NOT_FOUND_HTML, 404, "text/html; charset=utf-8");
}

// ---- start -----------------------------------------------------------------
// Hash of this file as stored (trimmed), so a deploy can be checked against the copy in git from the logs.
const SOURCE_SHA = new Bun.CryptoHasher("sha256")
  .update((await Bun.file(import.meta.path).text().catch(() => "")).trim())
  .digest("hex");
await initDb();
// SEED_KEY names one space that always exists, so its link can be handed out
// before anyone has opened the app (and found again later in the service's variables).
const SEED_KEY = Bun.env.SEED_KEY ?? "";
if (/^[A-Za-z0-9]{16,40}$/.test(SEED_KEY)) await sql`INSERT INTO spaces (key) VALUES (${SEED_KEY}) ON CONFLICT (key) DO NOTHING`;
else if (SEED_KEY) console.error("SEED_KEY is ignored: it must be 16 to 40 letters and digits");

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req, server) {
    try {
      return await handle(req, server);
    } catch (err) {
      if (err instanceof HttpError) return json(req, { error: err.message }, err.status);
      console.error("request failed:", err);
      return json(req, { error: "server" }, 500);
    }
  },
});
console.log(`hibi listening on :${PORT}  source sha256=${SOURCE_SHA}`);
