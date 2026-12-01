import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAccident, SECTION_COMPANY, SECTION_SELF, SECTION_HEAVY } from "../src/rules/accidents.ts";
import { loadDirectory, searchDirectory } from "../src/data/directory.ts";
import { runTool } from "../src/ai/tools.ts";

const demo = loadDirectory(new URL("../data/demo/directory.json", import.meta.url).pathname);

test("third party at fault with details -> company accident centers", () => {
  assert.equal(decideAccident({ at_fault: "third_party", third_party_details: true }).list, SECTION_COMPANY);
});

test("third party at fault without details -> self-damage list", () => {
  assert.equal(decideAccident({ at_fault: "third_party", third_party_details: false }).list, SECTION_SELF);
});

test("customer at fault -> self-damage list", () => {
  assert.equal(decideAccident({ at_fault: "customer" }).list, SECTION_SELF);
});

test("self damage (pole) -> self-damage list", () => {
  assert.equal(decideAccident({ at_fault: "self_damage" }).list, SECTION_SELF);
});

test("third party at fault, details unknown -> ask", () => {
  const d = decideAccident({ at_fault: "third_party" });
  assert.equal(d.list, undefined);
  assert.match(d.needs!, /לפחות פרט אחד/);
});

test("suspected total loss -> heavy-damage list", () => {
  assert.equal(decideAccident({ at_fault: "customer", suspected_total_loss: true }).list, SECTION_HEAVY);
});

test("every accident section exists in the extracted data", () => {
  const acc = demo.find((d) => d.id === "מוסכי תאונות")!;
  const sections = new Set(acc.records.map((r) => r.section));
  for (const s of [SECTION_COMPANY, SECTION_SELF, SECTION_HEAVY]) assert.ok(sections.has(s), s);
});

test("section filter returns only that section", () => {
  const d = decideAccident({ at_fault: "third_party", third_party_details: true });
  const r = searchDirectory(demo, { ...d.search! });
  assert.equal(r.returned, 3);
  assert.ok(r.records!.every((x) => x.text.startsWith(SECTION_COMPANY)));
  const self = searchDirectory(demo, { source: "מוסכי תאונות", section: SECTION_SELF, query: "אשדוד" });
  assert.ok(self.returned >= 1);
  assert.ok(self.records!.every((x) => x.text.startsWith(SECTION_SELF)));
});

test("classify_accident runs through runTool", () => {
  const out = JSON.parse(runTool("classify_accident", { at_fault: "self_damage" }, { coverage: [] }));
  assert.equal(out.list, SECTION_SELF);
});

test("dry deal, drivable accident: branch-driver assignment, replacement car, self drop-off steps", () => {
  const d = decideAccident({ at_fault: "third_party", third_party_details: true, deal_name: "תפעולי יבש + ביטוח + רישוי", drivable: true });
  assert.equal(d.list, SECTION_COMPANY);
  const f = d.dry_flow as { transport_assignment: string; steps: string[] };
  assert.match(f.transport_assignment, /נהג סניף/);
  assert.ok(f.steps.some((x) => x.includes("08:00")));
});

test("dry deal, car not drivable, before 17:00: tow, replacement today until 17:00", () => {
  const d = decideAccident({ at_fault: "customer", deal_name: "אולמות פרימיום פלוס", drivable: false, accident_time: "14:30" });
  assert.match(d.dry_flow!.transport_assignment, /גרירה/);
  assert.ok(d.dry_flow!.steps.some((x) => x.includes("עד 17:00 היום")));
});

test("dry deal, car not drivable, after 17:00: tow, replacement tomorrow", () => {
  const d = decideAccident({ at_fault: "customer", deal_name: "תפעולי יבש", drivable: false, accident_time: "18:10" });
  assert.ok(d.dry_flow!.steps.some((x) => x.includes("מחר")));
});

test("dry deal, car not drivable, time unknown: both cases explained", () => {
  const d = decideAccident({ at_fault: "self_damage", deal_name: "תפעולי יבש", drivable: false });
  const t = d.dry_flow!.steps.join(" ");
  assert.ok(t.includes("עד 17:00") && t.includes("מחר"));
});

test("replacement car comes from the branch closest to the garage", () => {
  const d = decideAccident({ at_fault: "customer", deal_name: "תפעולי יבש", drivable: true });
  assert.equal(d.dry_flow!.replacement_branch, "הסניף הקרוב למוסך שנבחר");
});

test("wet deal accident: no dry flow", () => {
  assert.equal(decideAccident({ at_fault: "customer", deal_name: "תפעולי רטוב" }).dry_flow, undefined);
});

test("dry flow is not attached while still asking about third-party details", () => {
  const d = decideAccident({ at_fault: "third_party", deal_name: "תפעולי יבש" });
  assert.ok(d.needs);
  assert.equal(d.dry_flow, undefined);
});

import { decideFault } from "../src/rules/faults.ts";

test("tow fault opens two orders: tow company + branch driver to the branch", () => {
  const wet = decideFault("engine_temp_light", "תפעולי רטוב");
  assert.deepEqual(wet.tow_orders!.map((o) => o.type), ["שינוע גרירה", "שינוע נהג סניף"]);
  assert.match(wet.tow_orders![0].goes_to, /בלו פרימיום .*3 שעות/);
  assert.match(wet.tow_orders![1].goes_to, /משנע את הרכב החלופי/);
  const dry = decideFault("engine_temp_light", "תפעולי יבש");
  assert.match(dry.tow_orders![1].goes_to, /מספק את הרכב החלופי/);
});

test("no tow orders when the car can drive", () => {
  assert.equal(decideFault("windshield_cracked").tow_orders, undefined);
  assert.equal(decideAccident({ at_fault: "customer", drivable: true }).tow_orders, undefined);
});

test("accident where the car cannot drive: two orders, any deal", () => {
  const d = decideAccident({ at_fault: "customer", deal_name: "השכרה", drivable: false });
  assert.equal(d.tow_orders!.length, 2);
  assert.match(d.tow_orders![1].goes_to, /משנע/);
  const dry = decideAccident({ at_fault: "customer", deal_name: "תפעולי יבש", drivable: false });
  assert.match(dry.dry_flow!.transport_assignment, /שתי הזמנות/);
});

import { landingPageGarageField } from "../src/rules/towing.ts";

test("landing page for a fault tow: ללא until 16:30, אחר after", () => {
  assert.match(landingPageGarageField("10:00"), /"ללא"/);
  assert.match(landingPageGarageField("16:30"), /"ללא"/);
  assert.match(landingPageGarageField("16:31"), /"אחר"/);
  assert.match(landingPageGarageField("06:00"), /"ללא"/);
  assert.match(landingPageGarageField("23:30"), /"אחר"/);
  assert.match(decideFault("engine_temp_light", "תפעולי רטוב", "18:00").tow_orders![0].landing_page!, /"אחר"/);
});

test("landing page for an accident tow: garage from the accidents sheet", () => {
  const d = decideAccident({ at_fault: "customer", drivable: false });
  assert.match(d.tow_orders![0].landing_page!, /גיליון התאונות/);
});

test("driver in hospital, key with the caller: caller signs, tow without replacement, driver signs later", () => {
  const d = decideAccident({ at_fault: "customer", deal_name: "תפעולי רטוב", drivable: false, driver_hospitalized: true, key_with_caller: true });
  assert.equal(d.list, SECTION_SELF);
  assert.deepEqual(d.tow_orders!.map((o) => o.type), ["שינוע גרירה"]);
  assert.match(d.hospital_flow![0], /דיווח ראשוני.*חותם על דוח הנזק/);
  assert.match(d.hospital_flow![1], /אחרי החתימה.*גרירה.*בלי רכב חלופי/);
  assert.match(d.hospital_flow![2], /לעדכן את הדיווח לפי הגרסה שלו ולהחתים/);
  assert.match(d.hospital_flow![3], /רק אחרי שהנהג חתם.*חלופי/);
  assert.equal(d.dry_flow, undefined);
});

test("driver in hospital, key with the driver: consult a manager", () => {
  const d = decideAccident({ at_fault: "customer", driver_hospitalized: true, key_with_caller: false });
  assert.ok(d.hospital_flow!.some((x) => x.includes("להתייעץ עם מנהל")));
  assert.equal(d.tow_orders, undefined);
});

test("driver in hospital, key location unknown: ask", () => {
  assert.match(decideAccident({ at_fault: "customer", driver_hospitalized: true }).needs!, /מפתח/);
});
