import { test } from "node:test";
import assert from "node:assert/strict";
import { lostKey } from "../src/rules/lostKey.ts";
import { rongad } from "../src/rules/rongad.ts";

test("always a damage report first, no third party", () => {
  const r = lostKey({ has_spare: true, deal_name: "תפעולי רטוב" });
  assert.match(r.damage_report[0], /גם כשיש רזרבי/);
  assert.ok(r.damage_report.some((x) => x.includes('"אבד מפתח"')));
  assert.ok(r.damage_report.some((x) => x.includes("צד ג': לא רושמים כלום")));
  assert.match(r.damage_report.at(-1)!, /לחתימה/);
});

test("with a spare: order to the key supplier, contact within 2 business days", () => {
  const r = lostKey({ has_spare: true });
  assert.equal(r.supplier.name, "אבי מנעולים");
  assert.equal(r.supplier.system_name, "אומנות הפריצה");
  assert.match(r.steps[1], /שני ימי עסקים/);
  assert.equal(r.transport, undefined);
});

test("without a spare, wet or rental: on-site check, otherwise towed as urgent tow", () => {
  for (const deal of ["תפעולי רטוב", "השכרה"]) {
    const r = lostKey({ has_spare: false, deal_name: deal });
    assert.ok(r.steps.some((x) => x.includes("הצילינדר בשטח")));
    assert.match(r.transport!, /גוררים/);
  }
});

test("spare unknown: ask", () => {
  assert.match(lostKey({}).needs!, /רזרבי/);
});

test("dry without maintenance: nothing", () => {
  assert.ok(lostKey({ has_spare: true, deal_name: "תפעולי יבש ללא אחזקה" }).self_managed);
});

test("Rongad garage service: customer may come himself, otherwise the branch", () => {
  assert.match(rongad({ service: "garage", deal_name: "השכרה" }).transport!, /עצמאית.*הסניף/);
  assert.match(rongad({ service: "garage", deal_name: "תפעולי יבש" }).transport!, /בעצמו/);
});

test("without a spare: tow after signing, two orders, replacement car", () => {
  const wet = lostKey({ has_spare: false, deal_name: "תפעולי רטוב" });
  assert.deepEqual(wet.tow_orders!.map((o) => o.type), ["שינוע גרירה", "שינוע נהג סניף"]);
  assert.match(wet.tow_orders![0].landing_page!, /אבי מנעולים, פלוטיצקי 17/);
  assert.match(wet.transport!, /אחרי חתימה.*הסניף משנע/);
  const dry = lostKey({ has_spare: false, deal_name: "תפעולי יבש" });
  assert.match(dry.transport!, /אחרי חתימה.*גוררים.*הלקוח מגיע לסניף/);
  assert.match(dry.tow_orders![1].goes_to, /מספק את הרכב החלופי/);
});

test("supplier address and on-site note", () => {
  const r = lostKey({ has_spare: true });
  assert.equal(r.supplier.address, "פלוטיצקי 17, ראשון לציון");
  assert.match(r.supplier.area_note, /לברר איתו/);
});
