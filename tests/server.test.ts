import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/server.ts";
import { loadAppData } from "../src/app/setup.ts";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const usageLog = join(mkdtempSync(join(tmpdir(), "usage-")), "usage.csv");

// Fake Claude: first call asks for app_connection, second answers. Counts calls.
let calls = 0;
const fetchFn = (async (_u: string, init: { body: string }) => {
  calls++;
  const body = JSON.parse(init.body) as { messages: unknown[] };
  const toolTurn = body.messages.length === 1;
  const content = toolTurn
    ? [{ type: "tool_use", id: "t1", name: "app_connection", input: { brand: "זיקר" } }]
    : [{ type: "text", text: "טופס זיקר + החברה" }];
  return new Response(
    JSON.stringify({ content, stop_reason: toolTurn ? "tool_use" : "end_turn", usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }),
    { status: 200 },
  );
}) as unknown as typeof fetch;

const app = createApp({ apiKey: "k", data: loadAppData(), allowedEmails: ["rep@company.co.il"], fetchFn, dailyUsdLimit: 0.0002, userHourlyLimit: 100, usageLogPath: usageLog });
await new Promise<void>((r) => app.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
after(() => app.close());

const asRep = { "cf-access-authenticated-user-email": "rep@company.co.il", "content-type": "application/json" };

test("no Cloudflare Access email, or an email not on the list: forbidden", async () => {
  assert.equal((await fetch(base + "/")).status, 403);
  assert.equal((await fetch(base + "/", { headers: { "cf-access-authenticated-user-email": "other@gmail.com" } })).status, 403);
  assert.equal((await fetch(base + "/", { headers: asRep })).status, 200);
});

test("behind Cloudflare Access the page has a logout link", async () => {
  const html = await (await fetch(base + "/", { headers: asRep })).text();
  assert.match(html, /href="\/cdn-cgi\/access\/logout"/);
});

test("chat runs the assistant on the server and returns download links for offered forms", async () => {
  const r = await fetch(base + "/api/chat", { method: "POST", headers: asRep, body: JSON.stringify({ text: "טפסים לזיקר" }) });
  const d = (await r.json()) as { answer: string; session: string; files: { url: string }[]; cost: number };
  assert.equal(r.status, 200);
  assert.equal(d.answer, "טופס זיקר + החברה");
  assert.deepEqual(d.files.map((f) => f.url), ["/files/app_zeekr", "/files/app_company"]);
  assert.ok(d.cost > 0);
  const pdf = await fetch(base + "/files/app_zeekr", { headers: asRep });
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
});

test("daily spending cap stops further questions", async () => {
  const before = calls;
  const r = await fetch(base + "/api/chat", { method: "POST", headers: asRep, body: JSON.stringify({ text: "עוד שאלה" }) });
  assert.equal(r.status, 429);
  assert.equal(((await r.json()) as { error: string }).error, "daily_limit");
  assert.equal(calls, before); // Claude was not called
});

test("installable web app: manifest, service worker and icons are served", async () => {
  const m = await fetch(base + "/manifest.webmanifest", { headers: asRep });
  assert.equal(m.status, 200);
  assert.equal(((await m.json()) as { display: string }).display, "standalone");
  assert.equal((await fetch(base + "/sw.js", { headers: asRep })).status, 200);
  assert.equal((await fetch(base + "/icons/icon-192.png", { headers: asRep })).headers.get("content-type"), "image/png");
});

test("demo mode never loads data/raw and marks the page as a demo", async () => {
  const { loadAppData: load } = await import("../src/app/setup.ts");
  const d = load(undefined, { demo: true });
  assert.equal(d.realDirectory, false);
  assert.deepEqual(d.contacts, {});
  const demo = createApp({ apiKey: "k", data: d, accessRequired: false, demo: true, fetchFn });
  await new Promise<void>((r) => demo.listen(0, "127.0.0.1", r));
  const html = await (await fetch(`http://127.0.0.1:${(demo.address() as AddressInfo).port}/`)).text();
  demo.close();
  assert.match(html, /גרסת הדגמה/);
});

test("every answer is logged with user, tokens and cost, never the question", () => {
  const rows = readFileSync(usageLog, "utf-8").trim().split("\n");
  assert.equal(rows[0], "date,time_utc,user,input,cache_write,cache_read,output,usd");
  assert.ok(rows.length >= 2);
  assert.match(rows[1], /,rep@company\.co\.il,/);
  assert.doesNotMatch(readFileSync(usageLog, "utf-8"), /זיקר/);
});
