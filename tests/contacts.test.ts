import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPrivateContacts } from "../src/data/contacts.ts";
import { serviceVan } from "../src/rules/serviceVans.ts";
import { tires } from "../src/rules/tires.ts";
import { rongad } from "../src/rules/rongad.ts";
import { employeeCars } from "../src/rules/employeeCars.ts";
import { testDriveInspector } from "../src/rules/testDrive.ts";

// Made-up people: the real ones live only in data/raw.
const dir = mkdtempSync(join(tmpdir(), "contacts-"));
writeFileSync(join(dir, "p.json"), JSON.stringify({ vehicle_officer: "פלוני", test_drive_approver: "אלמוני", test_drive_cc: "ישראלה", winter_check_van_coordinator: "רכז" }));
writeFileSync(join(dir, "s.json"), JSON.stringify({ hatzav_whatsapp: { name: "נציג", phone: "050-0000000" }, "רונגד": [{ name: "א", phone: "050-1111111" }] }));
const c = loadPrivateContacts(join(dir, "p.json"), join(dir, "s.json"));

test("private contacts are merged from both files", () => {
  assert.equal(c.hatzav_whatsapp!.name, "נציג");
  assert.equal(c.rongad_staff!.length, 1);
  assert.deepEqual(loadPrivateContacts(join(dir, "none.json"), join(dir, "none2.json")), {});
});

test("every procedure with a person uses the real name when the private file exists", () => {
  assert.ok(serviceVan("winter_check", "תפעולי רטוב", "company", c).steps!.some((s) => s.includes("(רכז)")));
  assert.match(tires({ deal_name: "השכרה", saturday: true, flat: true }, c).saturday!.whatsapp_to[1], /נציג מחצב, 050-0000000/);
  assert.equal(rongad({ service: "van", deal_name: "תפעולי רטוב" }, c).staff![0].phone, "050-1111111");
  assert.match(employeeCars({ group: "parent", topic: "fault", time: "10:00", disabled: false }, c).steps[0], /קצין הרכב \(פלוני\)/);
  assert.match(testDriveInspector({ time: "10:00" }, c).steps[0], /מאלמוני/);
  assert.match(testDriveInspector({ time: "10:00" }, c).steps[6], /ישראלה/);
});

test("without the private file: roles only", () => {
  assert.ok(serviceVan("winter_check", "תפעולי רטוב", "company").steps!.some((s) => s.includes("האחראי על ניידות השירות") && !s.includes("(")));
  assert.match(tires({ deal_name: "השכרה", saturday: true, flat: true }).saturday!.whatsapp_to[1], /הנציג של חצב/);
  assert.equal(rongad({ service: "van", deal_name: "תפעולי רטוב" }).staff, undefined);
});
