import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS, decideFault } from "../src/rules/faults.ts";
import { TOOLS, runTool } from "../src/ai/tools.ts";

test("catalog ids are unique", () => {
  const ids = FAULTS.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("every category in the catalog is a known one", () => {
  for (const f of FAULTS) assert.ok([null, "drive_urgent", "tow_urgent", "exception", "scheduled"].includes(f.category), f.id);
});

const expected: Record<string, string | null> = {
  engine_temp_light: "tow_urgent",
  smoke_from_engine: "tow_urgent",
  check_engine_red: "tow_urgent",
  check_engine_orange_no_change: "scheduled",
  check_engine_orange_up_to_60: "tow_urgent",
  check_engine_orange_drives_above_60: "drive_urgent",
  right_mirror_cracked: "drive_urgent",
  right_mirror_missing: "tow_urgent",
  left_mirror_cracked_or_missing: "tow_urgent",
  passenger_seatbelt_faulty: "drive_urgent",
  driver_seatbelt_faulty: "tow_urgent",
  doors_wont_open: "drive_urgent",
  driver_door_wont_open_from_inside: "tow_urgent",
  headlight_or_taillight_broken: "drive_urgent",
  light_cracked: "scheduled",
  tpms_light_stays_on: "scheduled",
  brakes_noise_customer_ok: "exception",
  brakes_noise_customer_worried: "drive_urgent",
  multimedia_not_working: "scheduled",
  multimedia_ac_by_screen_summer: "drive_urgent",
  multimedia_ac_by_screen_customer_cant_cope: "drive_urgent",
  multimedia_ac_by_screen_not_summer: "scheduled",
};
for (const [id, cat] of Object.entries(expected)) {
  test(`${id} -> ${cat}`, () => assert.equal(decideFault(id).category, cat));
}

test("notes are passed to the rep", () => {
  assert.ok(decideFault("passenger_seatbelt_faulty").instructions.some((i) => i.includes("ניידת")));
  assert.ok(decideFault("wheel_four_nuts").instructions.some((i) => i.includes("למחרת")));
});

test("check-engine light: no change in driving is by availability; a change splits at 60 km/h", () => {
  assert.equal(decideFault("check_engine_orange_no_change").category, "scheduled");
  assert.equal(decideFault("check_engine_orange_drives_above_60").category, "drive_urgent");
  assert.equal(decideFault("check_engine_orange_up_to_60").category, "tow_urgent");
  assert.equal(decideFault("check_engine_orange_no_change", undefined, "10:00", { category: "drive_urgent" }).category, "scheduled");
});

test("unknown id -> not found, consult technical", () => {
  const d = decideFault("unknown");
  assert.equal(d.found, false);
  assert.ok(d.instructions[0].includes("טכנית"));
});

test("classify_fault tool is exposed with every id plus unknown", () => {
  const t = TOOLS.find((x) => x.name === "classify_fault")!;
  const ids = (t.input_schema.properties as any).fault_id.enum as string[];
  assert.equal(ids.length, FAULTS.length + 1);
  assert.ok(ids.includes("unknown"));
  assert.equal(JSON.parse(runTool("classify_fault", { fault_id: "smoke_from_engine" }, { coverage: [] })).category, "tow_urgent");
});

test("unknown fault: the bot's estimate is used and marked; exception has a booking window", () => {
  const d = decideFault("unknown", undefined, "10:00", { category: "exception", window: "within_week", reason: "רעש מטריד" });
  assert.equal(d.category, "exception");
  assert.equal(d.categoryLabel, "חריגה");
  assert.equal(d.estimated, true);
  assert.match(d.window!, /שבוע/);
  assert.ok(d.instructions.some((i) => i.includes("הערכה של הבוט")));
});

test("an estimate never overrides the procedure; undefined procedure entries take it", () => {
  assert.equal(decideFault("engine_temp_light", undefined, "10:00", { category: "scheduled" }).category, "tow_urgent");
  assert.equal(decideFault("unknown", undefined, "10:00", { category: "drive_urgent" }).estimated, true);
  const tow = decideFault("unknown", "תפעולי רטוב", "10:00", { category: "tow_urgent" });
  assert.equal(tow.tow_orders!.length, 2);
});

test("unknown without estimate asks the model to classify", () => {
  assert.match(decideFault("unknown").instructions[0], /estimate/);
});

test("brakes: tow only when the car does not brake; noise is a one-week exception; dry deals check Appendix A", () => {
  assert.equal(decideFault("brakes_not_braking").category, "tow_urgent");
  const noise = decideFault("brakes_noise_customer_ok");
  assert.equal(noise.category, "exception");
  assert.match(noise.window ?? noise.instructions.join(" "), /שבוע/);
  assert.equal(decideFault("brakes_noise_customer_worried").category, "drive_urgent");
  assert.match(decideFault("brakes_noise_customer_ok", "תפעולי יבש + רישוי + ביטוח").deal_check ?? "", /נספח א'/);
  assert.match(decideFault("brakes_not_braking", "תפעולי יבש פרימיום + ביטוח + רישוי").deal_check ?? "", /נספח א'/);
  assert.equal(decideFault("brakes_noise_customer_ok", "תפעולי רטוב").deal_check, undefined);
});
