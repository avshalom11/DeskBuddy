import { test } from "node:test";
import assert from "node:assert/strict";
import { serviceVan } from "../src/rules/serviceVans.ts";

test("wet: the van replaces the battery", () => {
  assert.equal(serviceVan("battery_no_start", "תפעולי רטוב").note, "החלפת מצבר");
});

test("wet / rental: battery and flat tyre within 3 hours", () => {
  for (const id of ["battery_no_start", "flat_tire"]) {
    const a = serviceVan(id, "תפעולי רטוב");
    assert.equal(a.eligible, true);
    assert.match(a.arrival!, /3 שעות/);
  }
});

test("wet / rental: wipers, bulbs, key battery during the day until 17:00", () => {
  for (const id of ["wipers", "bulbs", "key_battery"]) {
    const a = serviceVan(id, "השכרה");
    assert.equal(a.eligible, true);
    assert.match(a.arrival!, /17:00/);
  }
});

test("LED bulbs are not done by the van", () => {
  assert.equal(serviceVan("led_bulbs", "תפעולי רטוב").eligible, false);
});

test("dry: rescue only, within 3 hours", () => {
  const start = serviceVan("battery_no_start", "תפעולי יבש + רישוי + ביטוח");
  assert.equal(start.eligible, true);
  assert.match(start.note, /הנעה בלבד, בלי החלפת מצבר/);
  assert.match(start.arrival!, /3 שעות/);
  assert.equal(serviceVan("flat_tire", "אולמות פרימיום פלוס").eligible, true);
  for (const id of ["wipers", "bulbs", "key_battery"]) assert.equal(serviceVan(id, "תפעולי יבש").eligible, false);
});

test("dry without maintenance: no van at all", () => {
  assert.equal(serviceVan("flat_tire", "תפעולי יבש ללא אחזקה").eligible, false);
});

test("deal unknown: explains by deal", () => {
  const a = serviceVan("flat_tire");
  assert.equal(a.eligible, null);
  assert.match(a.note, /ברטוב ובהשכרה מגיע/);
  assert.match(serviceVan("battery_no_start").note, /ביבש: הנעה בלבד/);
});

test("unknown service", () => {
  assert.equal(serviceVan("unknown").eligible, false);
});

test("winter check: one car -> our van; a company -> one day with a safety officer via the account manager", () => {
  assert.match(serviceVan("winter_check", "תפעולי רטוב").needs!, /חברה גדולה/);
  assert.deepEqual(serviceVan("winter_check", "השכרה", "single").steps, ["פותחים ניידת שירות שלנו", "רושמים לה: בדיקת חורף"]);
  const c = serviceVan("winter_check", "תפעולי רטוב", "company");
  assert.match(c.how!, /קצין בטיחות/);
  assert.ok(c.steps!.some((s) => s.includes("מנהל תיק הלקוח")));
  assert.ok(c.steps!.some((s) => s.includes("האחראי על ניידות השירות"))); // role only without private contacts
});

test("winter check: only wet and rental; unknown deal is asked", () => {
  assert.equal(serviceVan("winter_check", "תפעולי יבש", "company").eligible, false);
  assert.equal(serviceVan("winter_check", "תפעולי יבש ללא אחזקה").eligible, false);
  assert.match(serviceVan("winter_check").needs!, /סוג העסקה/);
});
