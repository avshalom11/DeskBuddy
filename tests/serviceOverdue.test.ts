import { test } from "node:test";
import assert from "node:assert/strict";
import { serviceOverdue } from "../src/rules/serviceOverdue.ts";

test("wet deal, 1,501 km over: form, scheduling on operations with the note", () => {
  const r = serviceOverdue({ deal_name: "תפעולי רטוב", due_km: 15000, current_km: 16501, signed: true });
  assert.equal(r.applies, true);
  assert.equal(r.overdue_km, 1501);
  assert.ok(r.form!.fields.some((f) => f.value === 'חריגה של 1,501 ק"מ מטיפול 15,000'));
  assert.ok(r.form!.fields.some((f) => f.field === "פרטי צד ג'" && f.value === "אין צורך"));
  assert.equal(r.schedule!.date, "01.01.2027");
  assert.match(r.schedule!.notes, /^הלקוח בחריגה מטיפול, חתם על דוח נזק/);
  assert.equal(r.refused, undefined);
});

test("1,500 over is already an exception; 1,499 is not", () => {
  assert.equal(serviceOverdue({ deal_name: "השכרה", due_km: 15000, current_km: 16500 }).applies, true);
  assert.equal(serviceOverdue({ deal_name: "השכרה", due_km: 15000, current_km: 16499 }).applies, false);
});

test("refused to sign: same scheduling, note says not signed, warn the customer", () => {
  const r = serviceOverdue({ deal_name: "השכרה", due_km: 30000, current_km: 33000, signed: false });
  assert.match(r.schedule!.notes, /לא חתם/);
  assert.match(r.refused!.say_to_customer, /לא ישוחרר/);
  assert.match(r.refused!.example, /בוצה/);
});

test("dry deals: the procedure does not apply; missing km is asked", () => {
  assert.equal(serviceOverdue({ deal_name: "תפעולי יבש", due_km: 15000, current_km: 20000 }).applies, false);
  assert.equal(serviceOverdue({ deal_name: "תפעולי רטוב" }).needs!.length, 2);
});
