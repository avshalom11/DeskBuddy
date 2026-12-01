import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cardStatus, dealEntitlements, dealKind } from "../src/rules/deals.ts";
import { routeWithUnknowns } from "../src/rules/scenarios.ts";
import type { CoverageEntry } from "../src/rules/types.ts";

const coverage: CoverageEntry[] = JSON.parse(
  readFileSync(new URL("../data/solo-coverage.json", import.meta.url), "utf-8"),
);
const TODAY = new Date("2026-11-29");

test("deal kind is read from the deal name", () => {
  assert.equal(dealKind("תפעולי רטוב משומש צמוד מדד"), "wet");
  assert.equal(dealKind("השכרה לטווח ארוך"), "rental");
  assert.equal(dealKind("תפעולי יבש + רישוי + ביטוח"), "dry");
  assert.equal(dealKind("תפעולי יבש פרימיום + ביטוח + רישוי"), "dry");
  assert.equal(dealKind("אולמות פרימיום פלוס"), "dry");
  assert.equal(dealKind("משהו אחר"), null);
});

test("wet and rental: everything, including transport", () => {
  for (const name of ["תפעולי רטוב", "השכרה"]) {
    const d = dealEntitlements(name);
    assert.equal(d.has_transport, true);
    assert.match(d.entitlements["טסט"], /אנחנו משלמים/);
    assert.equal(d.verify_steps, undefined);
  }
});

test("dry: no transport, test paid by customer, steps to check נספח א'", () => {
  const d = dealEntitlements("תפעולי יבש + רישוי + ביטוח");
  assert.equal(d.has_transport, false);
  assert.match(d.entitlements["טסט"], /הלקוח.*משלם/);
  assert.match(d.entitlements["טיפולים"], /נספח א'/);
  assert.ok(d.verify_steps!.some((s) => s.includes("נספח א'")));
});

test("one topic only", () => {
  const d = dealEntitlements("תפעולי יבש", "שינוע");
  assert.deepEqual(Object.keys(d.entitlements), ["שינוע"]);
});

test("unknown deal: says so and gives the steps", () => {
  const d = dealEntitlements("ליסינג מיוחד");
  assert.equal(d.found, false);
  assert.ok(d.verify_steps!.length > 0);
});

test("card colours: whole window, alert, or just highlights inside", () => {
  assert.equal(cardStatus("צהוב", "", "whole_window").action, "להעביר לאפטר סייל");
  assert.equal(cardStatus("אדום", "", "alert_on_open").action, "להעביר למוקד של חברת האם");
  assert.match(cardStatus("צהוב", "", "inside_card").action, /שלנו/);
  assert.match(cardStatus("ורוד", "", "inside_card").action, /שלנו/);
});

test("card colours", () => {
  assert.equal(cardStatus("צהוב").action, "להעביר לאפטר סייל");
  assert.equal(cardStatus("אדום", "הרכב משויך לחברה אחרת בקבוצה").action, "להעביר למוקד של חברת האם");
  assert.equal(cardStatus("כחול").found, false);
});

const oldCar = { make: "טויוטה", powertrain: "ice" as const, road_date: "2019-05", odometer_km: 150_000, job_kind: "other" as const, customer_city: "נתניה" };

test("dry deal + fault: authorized, no transport", () => {
  const r = routeWithUnknowns({ ...oldCar, deal_name: "תפעולי יבש", visit: "fault" }, coverage, TODAY);
  assert.equal(r.conditional, false);
  if (r.conditional) return;
  assert.equal(r.garage.target, "authorized");
  assert.equal(r.transport.provider, "none");
});

test("dry deal + maintenance: garage by the usual rules, no transport", () => {
  const r = routeWithUnknowns({ ...oldCar, deal_name: "תפעולי יבש", visit: "maintenance" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.garage.target, "non_authorized");
  assert.equal(r.transport.provider, "none");
});

test("wet deal: routing unchanged", () => {
  const r = routeWithUnknowns({ ...oldCar, deal_name: "תפעולי רטוב", visit: "fault" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.garage.target, "non_authorized");
  assert.equal(r.transport.provider, "solo");
});

import { decideAccident } from "../src/rules/accidents.ts";
import { decideFault } from "../src/rules/faults.ts";

test("dry without maintenance: recognised before plain dry, nothing is due", () => {
  assert.equal(dealKind("תפעולי יבש ללא אחזקה"), "dry_no_maintenance");
  const d = dealEntitlements("תפעולי יבש ללא אחזקה");
  assert.equal(d.self_managed, true);
  assert.ok(Object.values(d.entitlements).every((v) => v.startsWith("לא מגיע")));
});

test("dry without maintenance: routing, faults and accidents all say self-managed", () => {
  const deal = "תפעולי יבש ללא אחזקה";
  const r = routeWithUnknowns({ ...oldCar, deal_name: deal, visit: "fault" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.garage.target, "self_managed");
  assert.equal(r.transport.provider, "none");
  const f = decideFault("engine_temp_light", deal);
  assert.ok(f.self_managed);
  assert.equal(f.tow_orders, undefined);
  const a = decideAccident({ at_fault: "customer", deal_name: deal, drivable: false });
  assert.ok(a.self_managed);
  assert.equal(a.list, undefined);
});
