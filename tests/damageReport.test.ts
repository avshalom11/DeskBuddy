import { test } from "node:test";
import assert from "node:assert/strict";
import { damageReport } from "../src/rules/damageReport.ts";

test("full report with a third party: three sections, then signature and orders", () => {
  const r = damageReport({ deal_name: "תפעולי רטוב", third_party: true });
  assert.equal(r.applies, true);
  assert.deepEqual(r.sections.map((s) => s.title), ["פרטי התאונה", "פרטי הנהג ברכב שלנו", "פרטי צד ג'"]);
  assert.equal(r.sections[2].items.length, 5);
  assert.match(r.after[0], /לחתימה/);
  assert.match(r.after[1], /אחרי שהלקוח חותם.*מוסך ולסניף/);
  assert.match(r.after[2], /משביתה: קודם מחתימים, ואז גוררים/);
});

test("self damage: no third-party section", () => {
  const r = damageReport({ deal_name: "תפעולי יבש", third_party: false });
  assert.equal(r.sections.length, 2);
});

test("dry deal is included; dry without maintenance is not", () => {
  assert.equal(damageReport({ deal_name: "אולמות פרימיום פלוס" }).applies, true);
  const n = damageReport({ deal_name: "תפעולי יבש ללא אחזקה" });
  assert.equal(n.applies, false);
  assert.equal(n.sections.length, 0);
});

test("our driver: everything comes from the driving licence", () => {
  const r = damageReport({});
  assert.match(r.sections[1].items[0], /ת.ז.*תאריך לידה.*תוקף/);
});
