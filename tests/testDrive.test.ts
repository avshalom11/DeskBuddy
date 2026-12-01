import { test } from "node:test";
import assert from "node:assert/strict";
import { testDriveInspector } from "../src/rules/testDrive.ts";

test("eight mandatory steps; roles only unless private contacts are given", () => {
  const r = testDriveInspector({ shift: "day", car_number: "12-345-67" });
  assert.equal(r.steps.length, 8);
  assert.match(r.steps[0], /הנציג הטכני שמייעץ במשרד/);
  assert.match(r.steps[4], /נסיעת מבחן 12-345-67/);
  assert.match(r.steps[7], /2 ימי עסקים/);
  const named = testDriveInspector({ shift: "day" }, { test_drive_approver: "X", test_drive_cc: "Y" });
  assert.match(named.steps[0], /מX/);
  assert.match(named.steps[6], /במייל: Y$/);
});

test("evening shift: approval from the region's technical person", () => {
  assert.match(testDriveInspector({ shift: "evening" }).steps[0], /משמרת ערב.*הטכני של האזור/);
  assert.match(testDriveInspector().steps[0], /במשמרת ערב/);
});

test("the time decides the shift: from 17:00 the region's technical person approves", () => {
  assert.match(testDriveInspector({ time: "17:00" }).steps[0], /^משמרת ערב/);
  assert.match(testDriveInspector({ time: "16:59" }).steps[0], /הנציג הטכני/);
});

test("no-maintenance deals do not get it; the email goes to the regional group", () => {
  assert.equal(testDriveInspector({ deal_name: "תפעולי יבש ללא אחזקה" }).entitled, false);
  assert.equal(testDriveInspector({ deal_name: "תפעולי יבש" }).steps.length, 8);
  assert.match(testDriveInspector().steps[4], /מייל הקבוצתי/);
  assert.match(testDriveInspector().steps[6], /המנהלת/);
});
