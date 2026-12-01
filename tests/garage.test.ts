import { test } from "node:test";
import assert from "node:assert/strict";
import { decideGarage, isYoungerThan } from "../src/rules/garage.ts";
import type { Vehicle } from "../src/rules/types.ts";

const TODAY = new Date("2026-11-29");
const OLD = new Date("2020-01-15"); // ~7 years on the road

const car = (over: Partial<Vehicle>): Vehicle => ({
  make: "טויוטה",
  powertrain: "ice",
  roadDate: OLD,
  odometerKm: 150_000,
  ...over,
});

test("old, high-mileage regular car can go to Solo", () => {
  assert.equal(decideGarage(car({}), "other", TODAY).target, "non_authorized");
});

test("under 3 years on the road -> authorized, even with high mileage", () => {
  const d = decideGarage(car({ roadDate: new Date("2024-06-01") }), "other", TODAY);
  assert.equal(d.target, "authorized");
});

test("under 100,000 km -> authorized, even when old", () => {
  assert.equal(decideGarage(car({ odometerKm: 99_999 }), "other", TODAY).target, "authorized");
});

test("exactly 100,000 km and exactly 3 years -> Solo", () => {
  const d = decideGarage(car({ odometerKm: 100_000, roadDate: new Date("2023-11-29") }), "other", TODAY);
  assert.equal(d.target, "non_authorized");
});

test("3-year boundary: one day short is still authorized", () => {
  assert.equal(isYoungerThan(new Date("2023-11-30"), 3, TODAY), true);
  assert.equal(isYoungerThan(new Date("2023-11-29"), 3, TODAY), false);
});

for (const make of ["רנו", "ניסאן", "ניסן", "דאצ'יה", "צ'רי", "אקספנג", "Renault", "XPENG"]) {
  test(`own brand ${make} -> always authorized`, () => {
    assert.equal(decideGarage(car({ make }), "other", TODAY).target, "authorized");
  });
}

test("full EV -> always authorized", () => {
  assert.equal(decideGarage(car({ make: "סיטרואן", powertrain: "ev" }), "other", TODAY).target, "authorized");
});

test("plug-in, simple job (brakes) -> Solo", () => {
  assert.equal(decideGarage(car({ make: "סיטרואן", powertrain: "plugin" }), "other", TODAY).target, "non_authorized");
});

test("plug-in, hybrid system job -> authorized", () => {
  assert.equal(decideGarage(car({ powertrain: "plugin" }), "hybrid_system", TODAY).target, "authorized");
});

test("regular hybrid follows the same rule as plug-in", () => {
  assert.equal(decideGarage(car({ powertrain: "hybrid" }), "other", TODAY).target, "non_authorized");
  assert.equal(decideGarage(car({ powertrain: "hybrid" }), "hybrid_system", TODAY).target, "authorized");
});

test("all reasons are reported, not just the first", () => {
  const d = decideGarage(car({ make: "רנו", powertrain: "ev", odometerKm: 20_000 }), "other", TODAY);
  assert.equal(d.reasons.length, 3);
});

test("non-brand car under warranty: brakes or service may go to Solo / general", () => {
  const young = car({ roadDate: new Date("2025-01-01"), odometerKm: 20_000 });
  const d = decideGarage(young, "brakes_or_service", TODAY);
  assert.equal(d.target, "non_authorized");
  assert.match(d.reasons[0], /גם כשהרכב באחריות/);
});

test("non-brand car under warranty: any other fault goes only to the authorized garage", () => {
  const young = car({ roadDate: new Date("2025-01-01"), odometerKm: 20_000 });
  assert.equal(decideGarage(young, "other", TODAY).target, "authorized");
});

test("own brand stays authorized even for brakes", () => {
  assert.equal(decideGarage(car({ make: "רנו", roadDate: new Date("2025-01-01") }), "brakes_or_service", TODAY).target, "authorized");
});

test("full EV stays authorized even for brakes", () => {
  assert.equal(decideGarage(car({ powertrain: "ev" }), "brakes_or_service", TODAY).target, "authorized");
});
