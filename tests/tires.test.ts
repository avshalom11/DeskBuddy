import { test } from "node:test";
import assert from "node:assert/strict";
import { tireGrade, tires } from "../src/rules/tires.ts";

test("wet: tyre shop, check the size first, order עצמי + חצב מנוי צמיגים", () => {
  const r = tires({ deal_name: "תפעולי רטוב" });
  assert.equal(r.entitled, true);
  assert.ok(r.steps.some((s) => s.includes("מידת הצמיג")));
  assert.deepEqual(r.order, { transport: "עצמי", supplier: "חצב מנוי צמיגים" });
});

test("rental, flat tyre: technician first, then the shop", () => {
  const r = tires({ deal_name: "השכרה", flat: true });
  assert.match(r.steps[0], /טכנאי.*ערכת ניפוח.*רזרבי/);
  assert.match(r.steps[1], /חוזר אלינו/);
});

test("wet, customer insists on transport: by availability only", () => {
  assert.ok(tires({ deal_name: "תפעולי רטוב", wants_transport: true }).steps.some((s) => s.includes("לפי זמינות בלבד")));
});

test("dry: check the vehicle card first", () => {
  assert.match(tires({ deal_name: "תפעולי יבש + ביטוח + רישוי" }).needs!, /מרכיב צמיגים/);
});

test("dry, ticked, wear: covered, order עצמי + חצב לא מנוי", () => {
  const r = tires({ deal_name: "תפעולי יבש + ביטוח + רישוי", tire_component_checked: true, cause: "wear" });
  assert.equal(r.entitled, true);
  assert.deepEqual(r.order, { transport: "עצמי", supplier: "חצב לא מנוי" });
});

test("dry, ticked, damage: not covered", () => {
  const r = tires({ deal_name: "תפעולי יבש", tire_component_checked: true, cause: "damage" });
  assert.equal(r.entitled, false);
  assert.match(r.note!, /על נזקים לא פותחים הזמנה/);
});

test("dry, not ticked: no tyres from us", () => {
  assert.equal(tires({ deal_name: "תפעולי יבש", tire_component_checked: false }).entitled, false);
});

test("dry without maintenance: nothing; unknown deal: ask", () => {
  assert.equal(tires({ deal_name: "תפעולי יבש ללא אחזקה" }).entitled, false);
  assert.match(tires({}).needs!, /סוג העסקה/);
});

test("upgraded tyres for listed clients, regular otherwise; stock is never relied on", () => {
  assert.equal(tireGrade("תנובה")!.grade, "משודרג (אירופאי)");
  assert.equal(tireGrade("סנפרוסט")!.grade, "משודרג (אירופאי)");
  assert.equal(tireGrade("קופת חולים מאוחדת")!.grade, "משודרג (אירופאי)");
  assert.equal(tireGrade("חברה אחרת")!.grade, "רגיל (סיני)");
  assert.match(tireGrade("ישקר")!.note, /לברר מול הפנצ'רייה/);
  assert.equal(tireGrade(undefined), null);
  assert.equal(tires({ deal_name: "תפעולי רטוב", client_company: "נמל חיפה" }).tire_grade!.grade, "משודרג (אירופאי)");
});

test("Saturday: wear is not handled, only damage", () => {
  assert.equal(tires({ deal_name: "תפעולי רטוב", saturday: true, cause: "wear" }).entitled, false);
  assert.match(tires({ deal_name: "תפעולי רטוב", saturday: true }).needs!, /בשבת רק נזק/);
});

test("Saturday damage in wet: Saturday shops, call first, Hatzav order and WhatsApp, Hatzav call centre", () => {
  const r = tires({ deal_name: "השכרה", saturday: true, flat: true });
  assert.equal(r.shops_source, "פנצ'ריות שבת");
  assert.ok(r.steps.some((s) => s.includes("לחייג לפנצ'רייה ישירות")));
  assert.equal(r.saturday!.hatzav_call_center, "1700-506-030");
  assert.match(r.saturday!.whatsapp_to[1], /^הנציג של חצב/); // role only: the real number lives in data/raw
});

test("Saturday damage in dry: nothing (dry covers wear only)", () => {
  assert.equal(tires({ deal_name: "תפעולי יבש", tire_component_checked: true, cause: "damage", saturday: true }).entitled, false);
});
