import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { routeWithUnknowns } from "../src/rules/scenarios.ts";
import { runTool } from "../src/ai/tools.ts";
import type { CoverageEntry } from "../src/rules/types.ts";

const coverage: CoverageEntry[] = JSON.parse(
  readFileSync(new URL("../data/solo-coverage.json", import.meta.url), "utf-8"),
);
const TODAY = new Date("2026-11-29");
const base = { make: "טויוטה", powertrain: "ice" as const, job_kind: "other" as const, customer_city: "נתניה" };

test("year only, on the 3-year boundary year: splits by month", () => {
  const r = routeWithUnknowns({ ...base, road_date: "2023", odometer_km: 150_000 }, coverage, TODAY);
  assert.equal(r.conditional, true);
  if (!r.conditional) return;
  assert.equal(r.scenarios.length, 2);
  const solo = r.scenarios.find((s) => s.garage.target === "non_authorized")!;
  const auth = r.scenarios.find((s) => s.garage.target === "authorized")!;
  assert.deepEqual(solo.conditions, ["עלה לכביש עד 10/2023 (כולל)"]);
  assert.deepEqual(auth.conditions, ["עלה לכביש מ-11/2023 ואילך"]);
  assert.equal(solo.transport.provider, "solo");
  assert.equal(auth.transport.provider, "branch_driver");
});

test("year only, clearly old: one answer, month does not matter", () => {
  const r = routeWithUnknowns({ ...base, road_date: "2019", odometer_km: 150_000 }, coverage, TODAY);
  assert.equal(r.conditional, false);
  if (r.conditional) return;
  assert.equal(r.garage.target, "non_authorized");
  assert.deepEqual(r.unknown_but_irrelevant, ["חודש העלייה לכביש"]);
});

test("year only, clearly young: one answer", () => {
  const r = routeWithUnknowns({ ...base, road_date: "2025", odometer_km: 150_000 }, coverage, TODAY);
  assert.equal(r.conditional, false);
  if (!r.conditional) assert.equal(r.garage.target, "authorized");
});

test("own brand: no split even with year only and no km", () => {
  const r = routeWithUnknowns({ ...base, make: "רנו", road_date: "2023" }, coverage, TODAY);
  assert.equal(r.conditional, false);
  if (r.conditional) return;
  assert.equal(r.garage.target, "authorized");
  assert.deepEqual(r.unknown_but_irrelevant, ["חודש העלייה לכביש", "הקילומטראז'"]);
});

test("odometer unknown on an old car: splits by 100,000 km", () => {
  const r = routeWithUnknowns({ ...base, road_date: "2019-05" }, coverage, TODAY);
  assert.equal(r.conditional, true);
  if (!r.conditional) return;
  const solo = r.scenarios.find((s) => s.garage.target === "non_authorized")!;
  assert.deepEqual(solo.conditions, ['נסע 100,000 ק"מ או יותר']);
});

test("month and km both unknown: split by date only, km as one note", () => {
  const r = routeWithUnknowns({ ...base, road_date: "2023" }, coverage, TODAY);
  assert.equal(r.conditional, true);
  if (!r.conditional) return;
  assert.equal(r.scenarios.length, 2);
  assert.deepEqual(r.scenarios.find((s) => s.garage.target === "non_authorized")!.conditions, ["עלה לכביש עד 10/2023 (כולל)"]);
  assert.deepEqual(r.scenarios.find((s) => s.garage.target === "authorized")!.conditions, ["עלה לכביש מ-11/2023 ואילך"]);
  assert.ok(r.scenarios.every((s) => s.conditions.every((c) => !c.includes('ק"מ'))));
  assert.equal(r.note, 'רכב שנסע פחות מ-100,000 ק"מ נכנס תמיד למורשה');
});

test("full data still gives a plain answer through the tool", () => {
  const out = JSON.parse(
    runTool("route_vehicle", { ...base, road_date: "2021-03", odometer_km: 130_000 }, { coverage, today: TODAY }),
  );
  assert.equal(out.conditional, false);
  assert.equal(out.garage.target, "non_authorized");
  assert.deepEqual(out.unknown_but_irrelevant, []);
});

test("brakes on a non-brand car: month and km do not matter", () => {
  const r = routeWithUnknowns({ ...base, job_kind: "brakes_or_service", road_date: "2024" }, coverage, TODAY);
  assert.equal(r.conditional, false);
  if (r.conditional) return;
  assert.equal(r.garage.target, "non_authorized");
});
