import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { addBusinessDays, appConnection } from "../src/rules/apps.ts";

test("Lynk & Co: its form + company form, 7 business days", () => {
  const r = appConnection({ brand: "לינק אנד קו" });
  assert.deepEqual(r.forms!.map((f) => f.id), ["app_lynkco", "app_company"]);
  assert.equal(r.expected, "7 ימי עסקים מקבלת הטפסים");
  assert.ok(r.steps!.some((s) => s.includes("apps@company.example")));
});

test("Tesla, Xpeng, Seres: company form only", () => {
  for (const b of ["טסלה", "Xpeng", "סרס"]) assert.deepEqual(appConnection({ brand: b }).forms!.map((f) => f.id), ["app_company"]);
});

test("BYD 21 days; Geely counts from link approval", () => {
  assert.match(appConnection({ brand: "BYD" }).expected!, /^21/);
  const g = appConnection({ brand: "גילי EX5" });
  assert.match(g.expected!, /אישור הלינק/);
  assert.match(g.extra!, /לינק/);
});

test("Changan pending, Chery none, unknown brand", () => {
  assert.equal(appConnection({ brand: "צ'אנגן" }).status, "pending");
  assert.equal(appConnection({ brand: "צ'רי" }).status, "none");
  assert.equal(appConnection({ brand: "מאזדה" }).found, false);
});

test("business days skip Friday and Saturday", () => {
  // Thu 2026-12-03 + 1 business day = Sun 2026-12-06
  assert.equal(addBusinessDays(new Date("2026-12-03T12:00:00"), 1).getDate(), 6);
  assert.equal(appConnection({ brand: "זיקר", start_date: "2026-12-01" }).expected_by, "10/12/2026");
});

test("every form file exists", () => {
  for (const b of ["BYD", "גילי", "זיקר", "לינק אנד קו"]) for (const f of appConnection({ brand: b }).forms!) assert.ok(existsSync(f.file), f.file);
});
