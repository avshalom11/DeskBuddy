import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Assistant, estimateCost } from "../src/ai/assistant.ts";
import { parseRoadDate, runTool } from "../src/ai/tools.ts";
import type { CoverageEntry } from "../src/rules/types.ts";

const coverage: CoverageEntry[] = JSON.parse(
  readFileSync(new URL("../data/solo-coverage.json", import.meta.url), "utf-8"),
);
const TODAY = new Date("2026-11-29");

/** Fake Claude API: returns the queued responses in order and records each request body. */
function fakeApi(responses: object[]) {
  const requests: any[] = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(init.body as string));
    const body = responses.shift();
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchFn, requests };
}

const ROUTE_INPUT = {
  make: "סיטרואן",
  powertrain: "plugin",
  road_date: "2021-03",
  odometer_km: 130000,
  job_kind: "other",
  customer_city: "נתניה",
};

test("month-only road date uses the last day of the month", () => {
  assert.equal(parseRoadDate("2023-02").toISOString().slice(0, 10), "2023-02-28");
  assert.equal(parseRoadDate("2023-11-05").toISOString().slice(0, 10), "2023-11-05");
});

test("route_vehicle tool returns garage and transport decisions", () => {
  const out = JSON.parse(runTool("route_vehicle", ROUTE_INPUT, { coverage, today: TODAY }));
  assert.equal(out.garage.target, "non_authorized");
  assert.equal(out.transport.provider, "solo");
});

test("unknown tool name returns an error, not a crash", () => {
  const out = JSON.parse(runTool("nope", {}, { coverage }));
  assert.match(out.error, /Unknown tool/);
});

test("full loop: Claude calls the tool, gets the result, then answers", async () => {
  const { fetchFn, requests } = fakeApi([
    {
      stop_reason: "tool_use",
      content: [{ type: "tool_use", id: "toolu_1", name: "route_vehicle", input: ROUTE_INPUT }],
    },
    { stop_reason: "end_turn", content: [{ type: "text", text: "משבצים לסולו, שינוע של סולו." }] },
  ]);
  const a = new Assistant({ apiKey: "test", coverage, today: TODAY, fetchFn });

  const answer = await a.ask("סיטרואן פלאג אין 2021, 130 אלף, בלמים, נתניה");

  assert.equal(answer, "משבצים לסולו, שינוע של סולו.");
  assert.equal(requests.length, 2);
  // Second request must carry the tool result back, linked to the tool_use id
  const last = requests[1].messages.at(-1);
  assert.equal(last.role, "user");
  assert.equal(last.content[0].type, "tool_result");
  assert.equal(last.content[0].tool_use_id, "toolu_1");
  assert.equal(JSON.parse(last.content[0].content).garage.target, "non_authorized");
  // Tools and system prompt are sent on every request
  assert.ok(requests[0].tools.some((t: any) => t.name === "route_vehicle"));
  assert.ok(requests[0].system.length > 0);
});

test("plain answer without tool use returns immediately", async () => {
  const { fetchFn, requests } = fakeApi([
    { stop_reason: "end_turn", content: [{ type: "text", text: "מה מועד העלייה לכביש?" }] },
  ]);
  const a = new Assistant({ apiKey: "test", coverage, fetchFn });
  assert.equal(await a.ask("לאן לשבץ רנו?"), "מה מועד העלייה לכביש?");
  assert.equal(requests.length, 1);
});

test("API error is reported clearly", async () => {
  const fetchFn = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
  const a = new Assistant({ apiKey: "bad", coverage, fetchFn });
  await assert.rejects(a.ask("שלום"), /Claude API error 401/);
});

test("photos are sent as image blocks before the text", async () => {
  let body: { messages: { content: unknown }[] } | undefined;
  const fetchFn = (async (_u: string, init: { body: string }) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ content: [{ type: "text", text: "עסקת תפעולי רטוב" }], stop_reason: "end_turn" }), { status: 200 });
  }) as unknown as typeof fetch;
  const a = new Assistant({ apiKey: "k", coverage: [], directory: [], fetchFn });
  assert.equal(await a.ask("איזו עסקה?", [{ mediaType: "image/png", base64: "AAAA" }]), "עסקת תפעולי רטוב");
  const content = body!.messages[0].content as { type: string }[];
  assert.deepEqual(content.map((b) => b.type), ["image", "text"]);
});

test("a PDF is sent as a document block", async () => {
  let body: { messages: { content: { type: string }[] }[] } | undefined;
  const fetchFn = (async (_u: string, init: { body: string }) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }), { status: 200 });
  }) as unknown as typeof fetch;
  const a = new Assistant({ apiKey: "k", coverage: [], directory: [], fetchFn });
  await a.ask("מה בקובץ?", [{ mediaType: "application/pdf", base64: "JVBE" }]);
  assert.deepEqual(body!.messages[0].content.map((b) => b.type), ["document", "text"]);
});

test("prompt caching: system prompt and the last conversation block are cache breakpoints; Haiku by default", async () => {
  let body: { model: string; system: { cache_control?: unknown }[]; messages: { content: { cache_control?: unknown }[] }[] } | undefined;
  const fetchFn = (async (_u: string, init: { body: string }) => {
    body = JSON.parse(init.body);
    return new Response(
      JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 9000, cache_creation_input_tokens: 0 } }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  const a = new Assistant({ apiKey: "k", coverage: [], directory: [], fetchFn });
  await a.ask("שלום");
  assert.equal(body!.model, "claude-haiku-5-5");
  assert.deepEqual(body!.system[0].cache_control, { type: "ephemeral" });
  const last = body!.messages.at(-1)!.content;
  assert.deepEqual(last.at(-1)!.cache_control, { type: "ephemeral" });
  assert.equal(typeof a.history[0].content, "string"); // history itself stays clean
  assert.equal(a.lastUsage.cache_read_input_tokens, 9000);
});

test("cost estimate uses cache prices", () => {
  // 9,000 cached tokens on Haiku cost 0.01$/M, much less than 0.1$/M uncached
  const c = estimateCost("claude-haiku-5-5", { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 9000, cache_creation_input_tokens: 0 })!;
  assert.ok(Math.abs(c - (1000 * 0.1 + 500 * 0.5 + 9000 * 0.01) / 1e6) < 1e-12);
  assert.equal(estimateCost("other-model", { input_tokens: 1, output_tokens: 1 }), null);
});

test("an empty reply is retried once with a nudge, then falls back to asking for details", async () => {
  const reply = (text: string) =>
    new Response(JSON.stringify({ content: text ? [{ type: "text", text }] : [], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
  let n = 0;
  const bodies: string[] = [];
  const once = (async (_u: string, init: { body: string }) => { bodies.push(init.body); return reply(n++ === 0 ? "" : "באיזה אזור לחפש לך מוסך?"); }) as unknown as typeof fetch;
  const a = new Assistant({ apiKey: "test", coverage, fetchFn: once });
  assert.equal(await a.ask("תן לי מוסך מורשה של צ'רי"), "באיזה אזור לחפש לך מוסך?");
  assert.match(bodies[1], /you have not replied yet/);

  const never = (async () => reply("")) as unknown as typeof fetch;
  const b = new Assistant({ apiKey: "test", coverage, fetchFn: never });
  assert.match(await b.ask("תן לי מוסך מורשה של צ'רי"), /חסרים לי עוד כמה פרטים/);
  assert.equal(await b.ask("באר שבע").then(() => "ok"), "ok"); // history stays valid for the next question
});
