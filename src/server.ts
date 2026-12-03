/**
 * Web app for reps: the same assistant, real data, behind Cloudflare Access (email + one-time code).
 * Claude is called with YOUR API key on the server; data and key never reach the browser.
 *
 *   ANTHROPIC_API_KEY=sk-ant-... npm run serve
 *
 * Env:
 *   PORT                 default 8787
 *   HOST                 default 127.0.0.1 (use 0.0.0.0 on a hosting service)
 *   ANTHROPIC_MODEL      default claude-haiku-5-5
 *   ALLOWED_EMAILS       comma separated; only these emails may use the app (checked on Cloudflare's header)
 *   ACCESS_REQUIRED      "0" = no login (local testing, or the public demo). Default: required
 *   DATA_MODE            "demo" = made-up data only, never data/raw (for the public demo link)
 *   DAILY_USD_LIMIT      stop answering for the day after this estimated spend (default 5)
 *   USER_HOURLY_LIMIT    questions per user per hour (default 120)
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFileSync, existsSync, appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { Assistant, estimateCost, type ImageInput, type ImageType, type PdfInput, type Usage } from "./ai/assistant.ts";
import { loadAppData, type AppData } from "./app/setup.ts";
import { DOWNLOADS, filesFromToolCalls } from "./app/files.ts";

const ROOT = new URL("../", import.meta.url);
const MAX_BODY = 20 * 1024 * 1024;
const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
const IMAGE_TYPES: ImageType[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export interface ServerOptions {
  apiKey: string;
  model?: string;
  data: AppData;
  allowedEmails?: string[]; // lower case
  accessRequired?: boolean;
  dailyUsdLimit?: number;
  userHourlyLimit?: number;
  demo?: boolean; // public demo: made-up data, banner on the page
  fetchFn?: typeof fetch; // tests
  usageLogPath?: string; // CSV, one row per answer (no question text)
  logToConsole?: boolean;
}

type Attachment =
  | { kind: "image"; mediaType: string; base64: string }
  | { kind: "pdf"; base64: string; name?: string }
  | { kind: "text"; name: string; text: string };

interface Session {
  assistant: Assistant;
  email: string;
  last: number;
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store, no-transform" });
  res.end(JSON.stringify(body));
};

async function readBody(req: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("too_large");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

export function createApp(o: ServerOptions): Server {
  const sessions = new Map<string, Session>();
  const hourly = new Map<string, number[]>(); // email -> timestamps
  // One line per answer: who, tokens and cost. Never the question text.
  const logUsage = (who: string, u: Usage, cost: number) => {
    const at = new Date().toISOString();
    const row = [at.slice(0, 10), at.slice(11, 19), who, u.input_tokens, u.cache_creation_input_tokens ?? 0, u.cache_read_input_tokens ?? 0, u.output_tokens, cost.toFixed(5)];
    if (o.logToConsole) console.log(`${row[1]} ${who}: in ${row[3]}, cache write ${row[4]}, cache read ${row[5]}, out ${row[6]}  $${cost.toFixed(4)}  (today $${spentUsd.toFixed(3)})`);
    if (!o.usageLogPath) return;
    try {
      mkdirSync(dirname(o.usageLogPath), { recursive: true });
      if (!existsSync(o.usageLogPath)) appendFileSync(o.usageLogPath, "date,time_utc,user,input,cache_write,cache_read,output,usd\n");
      appendFileSync(o.usageLogPath, row.join(",") + "\n");
    } catch {
      /* logging must never break a reply */
    }
  };
  let spentDay = "";
  let spentUsd = 0;
  const model = o.model ?? "claude-haiku-5-5";
  const dailyLimit = o.dailyUsdLimit ?? 5;
  const hourlyLimit = o.userHourlyLimit ?? 120;
  const page = () => {
    const html = readFileSync(new URL("public/index.html", ROOT), "utf-8");
    if (o.demo) return html.replace(/<p id="sub">[^<]*<\/p>/, '<p id="sub">גרסת הדגמה: כל אנשי הקשר, הניידים והמיילים בדויים.</p>');
    // Behind Cloudflare Access: a logout link (Access serves /cdn-cgi/access/logout on the same host).
    return o.accessRequired === false
      ? html
      : html.replace("</header>", '<a id="logout" href="/cdn-cgi/access/logout">התנתקות</a>\n</header>');
  };
  const STATIC: Record<string, string> = {
    "/manifest.webmanifest": "application/manifest+json",
    "/sw.js": "text/javascript",
    "/icons/icon-192.png": "image/png",
    "/icons/icon-512.png": "image/png",
    "/icons/maskable-512.png": "image/png",
    "/icons/apple-touch-icon.png": "image/png",
  };

  /** Cloudflare Access puts the signed-in email in this header. Without Access in front, nobody gets in. */
  const whoIs = (req: IncomingMessage): string | null => {
    const email = String(req.headers["cf-access-authenticated-user-email"] ?? "").trim().toLowerCase();
    if (o.accessRequired === false) {
      // no login (public demo): limits are per visitor IP
      const ip = String(req.headers["cf-connecting-ip"] ?? "").trim() || req.socket.remoteAddress || "unknown";
      return email || `ip:${ip}`;
    }
    if (!email) return null;
    if (o.allowedEmails?.length && !o.allowedEmails.includes(email)) return null;
    return email;
  };

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      const email = whoIs(req);
      if (!email) return json(res, 403, { error: "forbidden" });

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        return res.end(page());
      }

      if (req.method === "GET" && STATIC[url.pathname]) {
        res.writeHead(200, { "content-type": STATIC[url.pathname], "cache-control": url.pathname === "/sw.js" ? "no-cache" : "max-age=86400" });
        return res.end(readFileSync(new URL("public" + url.pathname, ROOT)));
      }

      if (req.method === "GET" && url.pathname.startsWith("/files/")) {
        const f = DOWNLOADS[decodeURIComponent(url.pathname.slice(7))];
        if (!f) return json(res, 404, { error: "not_found" });
        const type = f.file.endsWith(".pdf") ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        const ext = f.file.slice(f.file.lastIndexOf("."));
        res.writeHead(200, { "content-type": type, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name + ext)}` });
        // The real forms (company letterhead) live in data/raw/forms, outside git; the repo has placeholders.
        const real = new URL("data/raw/forms/" + f.file.slice(f.file.lastIndexOf("/") + 1), ROOT);
        return res.end(readFileSync(!o.demo && existsSync(real) ? real : new URL(f.file, ROOT)));
      }

      if (req.method === "POST" && url.pathname === "/api/reset") {
        const { session } = JSON.parse(await readBody(req)) as { session?: string };
        if (session && sessions.get(session)?.email === email) sessions.delete(session);
        return json(res, 200, { ok: true });
      }

      if (req.method === "POST" && url.pathname === "/api/chat") {
        const body = JSON.parse(await readBody(req)) as { session?: string; text?: string; attachments?: Attachment[] };
        const now = Date.now();

        // cost guards
        const today = new Date().toISOString().slice(0, 10);
        if (today !== spentDay) [spentDay, spentUsd] = [today, 0];
        if (spentUsd >= dailyLimit) return json(res, 429, { error: "daily_limit" });
        const recent = (hourly.get(email) ?? []).filter((t) => now - t < 3600_000);
        if (recent.length >= hourlyLimit) return json(res, 429, { error: "hourly_limit" });
        hourly.set(email, [...recent, now]);

        for (const [id, s] of sessions) if (now - s.last > SESSION_IDLE_MS) sessions.delete(id);
        let id = body.session && /^[\w-]{8,64}$/.test(body.session) ? body.session : randomUUID();
        let s = sessions.get(id);
        if (s && s.email !== email) [id, s] = [randomUUID(), undefined];
        if (!s) {
          s = {
            assistant: new Assistant({ apiKey: o.apiKey, model, fetchFn: o.fetchFn, ...o.data }),
            email,
            last: now,
          };
          sessions.set(id, s);
        }
        s.last = now;

        const blocks: (ImageInput | PdfInput)[] = [];
        let text = String(body.text ?? "").slice(0, 8000);
        for (const a of body.attachments ?? []) {
          if (a.kind === "image" && IMAGE_TYPES.includes(a.mediaType as ImageType)) blocks.push({ mediaType: a.mediaType as ImageType, base64: a.base64 });
          else if (a.kind === "pdf") blocks.push({ mediaType: "application/pdf", base64: a.base64 });
          else if (a.kind === "text") text += `\n\n[קובץ מצורף: ${a.name}]\n${String(a.text).slice(0, 20000)}`;
        }
        if (!text.trim() && !blocks.length) return json(res, 400, { error: "empty" });

        const answer = await s.assistant.ask(text, blocks.slice(0, 5));
        const cost = estimateCost(s.assistant.model, s.assistant.lastUsage) ?? 0;
        spentUsd += cost;
        logUsage(email, s.assistant.lastUsage, cost);
        return json(res, 200, { session: id, answer, files: filesFromToolCalls(s.assistant.lastToolCalls), cost });
      }

      json(res, 404, { error: "not_found" });
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === "too_large") return json(res, 413, { error: "too_large" });
      console.error(err);
      json(res, 500, { error: msg.startsWith("Claude API error 4") ? "api_error" : "server_error" });
    }
  });
}

// Run directly: npm run serve
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("Set ANTHROPIC_API_KEY first.");
    process.exit(1);
  }
  const demo = process.env.DATA_MODE === "demo";
  const data = loadAppData(undefined, { demo });
  const allowed = (process.env.ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const app = createApp({
    apiKey,
    model: process.env.ANTHROPIC_MODEL,
    data,
    demo,
    allowedEmails: allowed,
    accessRequired: process.env.ACCESS_REQUIRED !== "0",
    dailyUsdLimit: Number(process.env.DAILY_USD_LIMIT ?? 5),
    userHourlyLimit: Number(process.env.USER_HOURLY_LIMIT ?? 120),
    usageLogPath: process.env.USAGE_LOG ?? "logs/usage.csv",
    logToConsole: true,
  });
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? "127.0.0.1"; // 127.0.0.1 behind Cloudflare Tunnel on the same machine
  app.listen(port, host, () => {
    console.log(`Listening on http://${host}:${port}`);
    console.log(demo ? "DEMO mode: made-up data only" : data.realDirectory ? "Real data from data/raw" : "Demo data (no data/raw/directory.json)");
    if (process.env.ACCESS_REQUIRED === "0") console.log("WARNING: ACCESS_REQUIRED=0, no login. Local testing only.");
    else if (!allowed.length) console.log("Note: ALLOWED_EMAILS is empty: anyone Cloudflare Access lets in can use it.");
  });
}
