import { test } from "node:test";
import assert from "node:assert/strict";
import { rongad } from "../src/rules/rongad.ts";
import { decideFault } from "../src/rules/faults.ts";

test("wet: system order, email and WhatsApp", () => {
  const r = rongad({ service: "van", deal_name: "תפעולי רטוב" });
  assert.match(r.how, /72 שעות/);
  assert.match(r.steps[0], /ניידת שירות חיצונית.*רונגד/);
  assert.ok(r.steps.some((s) => s.includes("Rongad@gmail.com")));
  assert.ok(r.steps.some((s) => s.includes("וואטסאפ") && s.includes("054-7077990")));
});

test("dry: the customer calls and orders himself", () => {
  const r = rongad({ service: "van", deal_name: "תפעולי יבש + ביטוח + רישוי" });
  assert.equal(r.steps.length, 2);
  assert.match(r.steps[1], /דרך החברה שלנו.*עצמאית/);
});

test("Eilat is outside the van area", () => {
  assert.match(rongad({ service: "van", customer_city: "אילת", deal_name: "השכרה" }).out_of_area!, /מחוץ לאזור/);
  assert.equal(rongad({ service: "van", customer_city: "חיפה" }).out_of_area, undefined);
});

test("garage service: key coding and Skoda / Seat electrics in Rishon LeZion", () => {
  const r = rongad({ service: "garage", deal_name: "תפעולי רטוב" });
  assert.match(r.how, /ראשון לציון/);
  assert.ok(r.covers.some((c) => c.includes("קידוד מפתחות")));
});

test("dry without maintenance: nothing", () => {
  assert.ok(rongad({ deal_name: "תפעולי יבש ללא אחזקה" }).self_managed);
});

test("radar and reverse-camera faults point to Rongad", () => {
  assert.ok(decideFault("radar_sensors").instructions.some((i) => i.includes("רונגד")));
  assert.ok(decideFault("reverse_sensors_or_camera").instructions.some((i) => i.includes("רונגד")));
});

test("the only phone in the public data is the order line", () => {
  const all = JSON.stringify(rongad({ service: "van" })) + JSON.stringify(rongad({ service: "garage" }));
  const phones = [...new Set(all.match(/0\d{1,2}-?\d{7}/g) ?? [])];
  assert.deepEqual(phones, ["054-7077990"]);
});
