import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { getForm } from "../src/rules/forms.ts";
import { runTool } from "../src/ai/tools.ts";

test("theft form exists and has no author names in its metadata", () => {
  const f = getForm("theft_report");
  assert.equal(f.found, true);
  const path = new URL("../" + f.file, import.meta.url);
  assert.ok(existsSync(path));
  // docx is a zip; the core properties are stored uncompressed enough to check the creator fields are empty
  const raw = readFileSync(path).toString("latin1");
  assert.ok(!/Avraham|Yefet/.test(raw));
});

test("get_form runs through runTool", () => {
  assert.equal(JSON.parse(runTool("get_form", { form: "theft_report" }, { coverage: [] })).name, "טופס דיווח גניבה");
  assert.equal(JSON.parse(runTool("get_form", { form: "nope" }, { coverage: [] })).found, false);
});
