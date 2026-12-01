import { test } from "node:test";
import assert from "node:assert/strict";
import { findBrand, warningLights } from "../src/rules/warningLights.ts";

test("finds common lights from the rep's words", () => {
  assert.equal(warningLights({ query: "נדלקה לו נורת שמן אדומה" }).matches[0].id, "oil_pressure");
  assert.equal(warningLights({ query: "נורה של צב" }).matches[0].id, "power_limited");
  assert.equal(warningLights({ query: "נורת לחץ אוויר בצמיגים" }).matches[0].id, "tpms");
  assert.equal(warningLights({ query: "צ'ק אנג'ין כתום" }).matches[0].id, "check_engine");
});

test("lights point to the fault procedure, never decide urgency themselves", () => {
  const oil = warningLights({ query: "שמן" }).matches[0];
  assert.match(oil.procedure, /estimate/);
  assert.match(warningLights({ query: "כרית אוויר" }).matches[0].procedure, /airbag_red_light/);
  assert.match(warningLights().rule, /classify_fault/);
});

test("brand-specific lights", () => {
  assert.match(warningLights({ brand: "סקודה" }).brand!.specific[0].name, /EPC/);
  assert.match(warningLights({ brand: "פיג'ו 2008" }).brand!.specific[0].name, /STOP/);
  assert.equal(findBrand("יונדאי איוניק 5")!.id, "hyundai_kia");
  assert.equal(findBrand("ג'ילי")!.specific.length, 0);
  assert.equal(warningLights({ brand: "למבורגיני" }).brand_not_found, "למבורגיני");
});

test("no match returns a short list of names, not everything", () => {
  const r = warningLights({ query: "משהו מוזר" });
  assert.equal(r.matches.length, 0);
  assert.ok(r.other_lights!.length > 20);
  assert.ok(Buffer.byteLength(JSON.stringify(warningLights({ brand: "טסלה", query: "חום סוללה צב מצבר" }))) < 32000);
});

test("brand-specific light names are found without a brand", () => {
  const r = warningLights({ query: "נורת EPC דולקת" });
  assert.match(r.brand_lights![0].brands.join(), /סקודה/);
});
