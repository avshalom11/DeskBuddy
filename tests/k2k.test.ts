import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dealEntitlements, replacementType } from "../src/rules/deals.ts";
import { routeWithUnknowns } from "../src/rules/scenarios.ts";
import type { CoverageEntry } from "../src/rules/types.ts";

const coverage: CoverageEntry[] = JSON.parse(readFileSync(new URL("../data/solo-coverage.json", import.meta.url), "utf-8"));
const TODAY = new Date("2026-11-30");
// a non-brand car with a periodic service in Netanya (Solo covers Netanya)
const car = { make: "טויוטה", powertrain: "ice" as const, road_date: "2025-01", odometer_km: 20_000, job_kind: "brakes_or_service" as const, customer_city: "נתניה" };

test("replacement type from the deal name; rental is like K2K", () => {
  assert.equal(replacementType("תפעולי רטוב K2K"), "k2k");
  assert.equal(replacementType("תפעולי רטוב מפתח תמורת מפתח"), "k2k");
  assert.equal(replacementType("תפעולי רטוב סוף יום"), "end_of_day");
  assert.equal(replacementType("השכרה"), "k2k");
  assert.equal(replacementType("תפעולי רטוב"), null);
  assert.equal(replacementType("תפעולי רטוב", "end_of_day"), "end_of_day");
});

test("K2K: Solo/general garage allowed, but the branch transports", () => {
  const r = routeWithUnknowns({ ...car, deal_name: "תפעולי רטוב", deal_subtype: "k2k" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.garage.target, "non_authorized");
  assert.equal(r.transport.provider, "branch_driver");
  assert.match(r.transport.reasons[0], /K2K: אין שינוע ספק/);
});

test("rental: like K2K, branch transport", () => {
  const r = routeWithUnknowns({ ...car, deal_name: "השכרה" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.transport.provider, "branch_driver");
  assert.match(r.transport.reasons[0], /השכרה/);
});

test("end of day: Solo transport stays", () => {
  const r = routeWithUnknowns({ ...car, deal_name: "תפעולי רטוב סוף יום" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.transport.provider, "solo");
});

test("wet, sub-type unknown: Solo with a check for K2K", () => {
  const r = routeWithUnknowns({ ...car, deal_name: "תפעולי רטוב" }, coverage, TODAY);
  if (r.conditional) return assert.fail("not conditional");
  assert.equal(r.transport.provider, "solo");
  assert.equal(r.transport.needsConfirmation, true);
  assert.match(r.transport.check!, /K2K/);
});

test("entitlements spell out the replacement rule", () => {
  assert.match(dealEntitlements("תפעולי רטוב סוף יום").entitlements["רכב חלופי"], /17:00/);
  assert.match(dealEntitlements("תפעולי רטוב K2K").entitlements["רכב חלופי"], /מפתח תמורת מפתח/);
  const both = dealEntitlements("תפעולי רטוב").entitlements["רכב חלופי"];
  assert.ok(both.includes("K2K") && both.includes("סוף יום"));
  assert.match(dealEntitlements("השכרה").entitlements["שינוע"], /רק על ידי הסניף/);
});
