import { test } from "node:test";
import assert from "node:assert/strict";
import { theftProcedure } from "../src/rules/theft.ts";

test("report stage: system form, Word form, police in person, email, call, no replacement yet", () => {
  const t = theftProcedure({ stage: "report", deal_name: "תפעולי רטוב" });
  assert.match(t.steps[0], /בלי צד ג'.*רכב גנוב.*מי שמדווח/);
  assert.match(t.steps[1], /וורד/);
  assert.match(t.steps[2], /פיזית במשטרה \(לא מקוונת\).*לצלם/);
  assert.match(t.steps[3], /SecurityDis.*stolencar.*מנהל תיק הלקוח/);
  assert.match(t.steps[4], /להתקשר לאחד הקב"טים/);
  assert.match(t.steps[5], /לא מאושר רכב חלופי/);
});

test("email goes to the rental branch for a rental car", () => {
  const t = theftProcedure({ deal_name: "השכרה" });
  assert.ok(t.email_to!.includes("סניף ההשכרה"));
  assert.ok(!t.email_to!.includes("מנהל תיק הלקוח של העסקה"));
});

test("police forms received: same email, call for approval, never without approval", () => {
  const t = theftProcedure({ stage: "police_forms_received", deal_name: "תפעולי יבש" });
  assert.match(t.steps[0], /באותו מייל/);
  assert.match(t.steps[1], /לבקש אישור/);
  assert.match(t.steps[2], /אין לספק רכב חלופי בלי אישור קב"ט/);
});

test("replacement after approval: branch delivers in wet/rental, customer picks up in dry", () => {
  assert.match(theftProcedure({ deal_name: "השכרה" }).replacement, /הסניף משנע/);
  assert.match(theftProcedure({ deal_name: "תפעולי רטוב" }).replacement, /הסניף משנע/);
  assert.match(theftProcedure({ deal_name: "אולמות פרימיום פלוס" }).replacement, /הלקוח מגיע בעצמו.*בשעות הפעילות בלבד/);
});

test("email recipients are roles and department lists only", () => {
  assert.deepEqual(theftProcedure({ deal_name: "תפעולי רטוב" }).email_to, [
    'שני הקב"טים',
    "מנהלת המוקד",
    "מחלקת ביטחון (SecurityDis)",
    "מחלקת רכב גנוב (stolencar)",
    "מנהל תיק הלקוח של העסקה",
  ]);
});

test("report stage includes the 22 fields of the Word form", () => {
  const t = theftProcedure({ stage: "report" });
  assert.equal(t.word_form_fields!.length, 22);
  assert.ok(t.word_form_fields!.some((f) => f.includes("איתורן")));
  assert.equal(theftProcedure({ stage: "police_forms_received" }).word_form_fields, undefined);
});

test("dry without maintenance: the customer deals with his own insurer", () => {
  const t = theftProcedure({ deal_name: "תפעולי יבש ללא אחזקה" });
  assert.match(t.self_managed!, /הביטוח שלו/);
  assert.equal(t.steps.length, 0);
});
