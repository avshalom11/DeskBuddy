import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideTransport } from "../src/rules/transport.ts";
import type { CoverageEntry, GarageDecision } from "../src/rules/types.ts";

const coverage: CoverageEntry[] = JSON.parse(
  readFileSync(new URL("../data/solo-coverage.json", import.meta.url), "utf-8"),
);
const SOLO: GarageDecision = { target: "non_authorized", reasons: [] };
const AUTH: GarageDecision = { target: "authorized", reasons: [] };

test("authorized garage -> branch driver transport", () => {
  assert.equal(decideTransport(AUTH, "תל אביב", coverage).provider, "branch_driver");
});

test("city in Solo list -> Solo", () => {
  const d = decideTransport(SOLO, "נתניה", coverage);
  assert.equal(d.provider, "solo");
  assert.equal(d.needsConfirmation, false);
});

test("alias with slash: חצור הגלילית -> Solo", () => {
  assert.equal(decideTransport(SOLO, "חצור הגלילית", coverage).provider, "solo");
});

test("split cell: באר יעקב -> Solo", () => {
  assert.equal(decideTransport(SOLO, "באר יעקב", coverage).provider, "solo");
});

test("within 10 km of Haifa (with distance data) -> Solo", () => {
  const dist = (from: string, to: string) => (from === "נשר" && to === "חיפה" ? 6 : null);
  assert.equal(decideTransport(SOLO, "נשר", coverage, dist).provider, "solo");
});

test("more than 10 km from every center -> branch driver", () => {
  const dist = () => 40;
  const d = decideTransport(SOLO, "אילת", coverage, dist);
  assert.equal(d.provider, "branch_driver");
  assert.equal(d.needsConfirmation, false);
});

test("unknown city without distance data -> asks the rep to verify", () => {
  const d = decideTransport(SOLO, "נשר", coverage);
  assert.equal(d.needsConfirmation, true);
});

test("settlement from the second block -> Solo", () => {
  const d = decideTransport(SOLO, "מבשרת ציון", coverage);
  assert.equal(d.provider, "solo");
  assert.equal(d.needsConfirmation, false);
});

test("moshav up to 10 km from Ashkelon -> Solo", () => {
  const dist = (from: string, to: string) => (from === "ניצן" && to === "אשקלון" ? 8 : null);
  assert.equal(decideTransport(SOLO, "ניצן", coverage, dist).provider, "solo");
});

test("the typo cell 'כב' is not treated as a city", () => {
  assert.equal(decideTransport(SOLO, "כב", coverage).provider, "branch_driver");
});

test("Nes Ziona is in Solo coverage (Autoworks transports from there too)", () => {
  const d = decideTransport(SOLO, "נס ציונה", coverage);
  assert.equal(d.provider, "solo");
  assert.equal(d.needsConfirmation, false);
});
