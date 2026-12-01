import { test } from "node:test";
import assert from "node:assert/strict";
import { multimedia } from "../src/rules/multimedia.ts";

test("multimedia: unknown install -> check the card, both options", () => {
  const r = multimedia();
  assert.match(r.check!, /ספק חיצוני/);
  assert.deepEqual(r.options.map((o) => o.target), ["external_supplier", "authorized"]);
});

test("multimedia: external supplier -> order the supplier, no garage", () => {
  const r = multimedia({ external_install: true, deal_name: "תפעולי רטוב" });
  assert.equal(r.check, undefined);
  assert.deepEqual(r.options.map((o) => o.target), ["external_supplier"]);
});

test("multimedia: original -> authorized; transport by deal", () => {
  assert.match(multimedia({ external_install: false, deal_name: "תפעולי רטוב" }).options[0].transport!, /נהג של הסניף/);
  assert.match(multimedia({ external_install: false, deal_name: "תפעולי יבש" }).options[0].transport!, /בעצמו/);
  assert.equal(multimedia({ deal_name: "תפעולי יבש ללא אחזקה" }).options.length, 0);
});
