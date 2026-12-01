import { test } from "node:test";
import assert from "node:assert/strict";
import { searchDirectory, directoryCatalog, type DirectoryEntry } from "../src/data/directory.ts";
import { buildTools, runTool } from "../src/ai/tools.ts";
import { buildSystemPrompt } from "../src/ai/system-prompt.ts";

// Made-up sample data: real names and phones never go into tests.
const DIR: DirectoryEntry[] = [
  {
    id: "מוסכים מורשים",
    about: "Authorized garages",
    kind: "table",
    records: [
      { fields: { דגמים: "רנו, ניסן, דאציה", גזרה: "מרכז", "תיאור מוסך": "מוסך דוגמה ראשון", עיר: "ראשון לציון", טלפון: "03-0000001" } },
      { fields: { דגמים: "רנו, ניסן, דאציה", גזרה: "צפון", "תיאור מוסך": "מוסך דוגמה חיפה", עיר: "חיפה", טלפון: "04-0000002" } },
      { fields: { דגמים: "טויוטה", גזרה: "מרכז", "תיאור מוסך": "טויוטה דוגמה", עיר: "ראשון לציון", טלפון: "03-0000003" } },
    ],
  },
  {
    id: "המחלקה הטכנית",
    about: "Technical department",
    kind: "lines",
    notes: ["הערה לדוגמה"],
    records: [
      { section: "צוות צפון", text: "מנהל | ישראל ישראלי | 050-0000000 | a@example.com" },
      { section: "צוות דרום", text: "מנהל | פלוני אלמוני | 050-1111111 | b@example.com" },
    ],
  },
];

test("brand search returns every garage of that brand", () => {
  const r = searchDirectory(DIR, { source: "מוסכים מורשים", query: "רנו" });
  assert.equal(r.returned, 2);
});

test("rows matching all terms rank first and partial matches are dropped", () => {
  const r = searchDirectory(DIR, { source: "מוסכים מורשים", query: "רנו ראשון" });
  assert.equal(r.returned, 1);
  assert.match(r.records![0].text, /מוסך דוגמה ראשון/);
});

test("Hebrew prefix letter is ignored: בחיפה finds חיפה", () => {
  const r = searchDirectory(DIR, { query: "רנו בחיפה" });
  assert.equal(r.returned, 1);
  assert.match(r.records![0].text, /חיפה/);
});

test("empty query with a source returns the whole list, with notes", () => {
  const r = searchDirectory(DIR, { source: "המחלקה הטכנית" });
  assert.equal(r.returned, 2);
  assert.deepEqual(r.notes, ["הערה לדוגמה"]);
});

test("section is searchable: צוות צפון", () => {
  const r = searchDirectory(DIR, { source: "המחלקה הטכנית", query: "צפון" });
  assert.equal(r.returned, 1);
  assert.match(r.records![0].text, /ישראל ישראלי/);
});

test("no match returns zero rows, not everything", () => {
  assert.equal(searchDirectory(DIR, { query: "מאזדה" }).returned, 0);
});

test("unknown source is reported", () => {
  const r = searchDirectory(DIR, { source: "לא קיים" });
  assert.ok("error" in r);
});

test("search tool is offered only when data is loaded", () => {
  assert.ok(!buildTools([]).some((t) => t.name === "search_data"));
  const tools = buildTools(DIR);
  const t = tools.find((x) => x.name === "search_data")!;
  assert.deepEqual((t.input_schema.properties as any).source.enum, ["מוסכים מורשים", "המחלקה הטכנית"]);
});

test("search_data runs through runTool", () => {
  const out = JSON.parse(runTool("search_data", { source: "מוסכים מורשים", query: "טויוטה" }, { coverage: [], directory: DIR }));
  assert.equal(out.returned, 1);
});

test("system prompt lists the sources when data is loaded", () => {
  assert.ok(buildSystemPrompt(DIR).includes(directoryCatalog(DIR)));
  assert.ok(!buildSystemPrompt([]).includes("search_data"));
});

// --- Technical rep of a garage comes from the assignment sheet only (demo data, made-up people) ---
import { loadDirectory } from "../src/data/directory.ts";

const ASSIGN = "שיוך מוסכים לנציגי המחלקה הטכנית";
const demo = loadDirectory(new URL("../data/demo/directory.json", import.meta.url).pathname);

test("no list except the assignment sheet carries a technical-rep column", () => {
  for (const d of demo) {
    if (d.id === ASSIGN) continue;
    for (const r of d.records) {
      for (const k of Object.keys(r.fields ?? {})) assert.ok(!k.includes("נציג טכני"), `${d.id}: ${k}`);
    }
  }
});

test("assignment sheet answers coordinator and inspector for a garage", () => {
  const r = searchDirectory(demo, { source: ASSIGN, query: "אומגה" });
  assert.ok(r.returned >= 1);
  assert.match(r.records![0].text, /שם מתאם: .+/);
  assert.match(r.records![0].text, /שם מפקח: .+/);
});

test("placeholder city 0 is dropped", () => {
  const rows = demo.find((d) => d.id === ASSIGN)!.records;
  assert.ok(rows.every((x) => x.fields?.["עיר"] !== "0"));
});

test("system prompt sends garage-rep questions to the assignment sheet only", () => {
  assert.match(buildSystemPrompt(demo), /ONLY from "שיוך מוסכים לנציגי המחלקה הטכנית"/);
});
