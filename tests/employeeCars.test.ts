import { test } from "node:test";
import assert from "node:assert/strict";
import { employeeCars, findEmployeeGroup } from "../src/rules/employeeCars.ts";

test("parent-company admin: service at the nearest centre, by the employee, no replacement", () => {
  const r = employeeCars({ group: "parent", topic: "service" });
  assert.match(r.garage!, /הכי קרוב/);
  assert.ok(r.steps.some((s) => s.includes("אין רכב חלופי")));
});

test("parent-company admin accident: company-owned centres only", () => {
  assert.match(employeeCars({ group: "parent", topic: "accident", time: "10:00", disabled: false }).garage!, /ראשון לציון, חיפה או ירושלים/);
});

test("replacement: vehicle officer in hours; call centre out of hours with a disabled car", () => {
  assert.match(employeeCars({ group: "parent", topic: "fault", time: "10:00", disabled: false }).steps[0], /ישירות לקצין הרכב/);
  const night = employeeCars({ group: "parent", topic: "fault", time: "21:00", disabled: true });
  assert.match(night.steps[0], /המוקד מתפעל/);
  assert.ok(night.steps.some((s) => s.includes("בלו פרימיום")));
  assert.match(employeeCars({ group: "parent", topic: "fault", time: "10:00", disabled: false }, { vehicle_officer: "X" }).steps[0], /קצין הרכב \(X\)/);
});

test("tow: phone to Blue Premium, no system order, update email", () => {
  const t = employeeCars({ group: "parent", topic: "tow" }).steps.join(" ");
  assert.match(t, /בלו פרימיום/);
  assert.match(t, /לא פותחים הזמנת גרירה/);
  assert.match(t, /tow-desk@company\.example/);
});

test("branch-company employees: regular process; group detection", () => {
  assert.match(employeeCars({ group: "branches", topic: "tow" }).steps[0], /ספק הגרירות הרגיל/);
  assert.equal(findEmployeeGroup("רכב של חברת האם מנהלה"), "parent");
  assert.equal(findEmployeeGroup("עובד חברת הסניפים"), "branches");
  assert.ok(employeeCars({}).needs);
});

test("disabled in hours: tow per procedure + vehicle officer; after hours driving: urgent-drive with transport if needed", () => {
  const a = employeeCars({ group: "parent", topic: "fault", time: "11:00", disabled: true });
  assert.match(a.steps[0], /גוררים ופועלים לפי הנוהל/);
  assert.ok(a.steps.some((x) => x.includes("בלו פרימיום")));
  const b = employeeCars({ group: "parent", topic: "fault", time: "20:00", disabled: false });
  assert.match(b.steps[0], /בלת"ם בנסיעה עם שינוע/);
});

test("three different types: demo cars get garage rules, a tow when needed, no replacement", () => {
  const d = employeeCars({ group: "demo", topic: "fault", disabled: true, time: "21:00" });
  assert.ok(!JSON.stringify(d).includes("בלו פרימיום"));
  assert.ok(d.steps.some((x) => x.includes("גוררים")));
  assert.ok(d.steps.some((x) => x.includes("אין רכב חלופי")));
  assert.match(employeeCars({ group: "demo", topic: "accident" }).garage!, /ראשון לציון/);
  assert.equal(findEmployeeGroup("רכב הדגמה"), "demo");
  assert.match(employeeCars({}).needs!, /שלושה סוגים/);
});
