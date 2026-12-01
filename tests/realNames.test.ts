import { test } from "node:test";
import assert from "node:assert/strict";
import { withRealNames } from "../src/app/setup.ts";
import { buildSystemPrompt, SYSTEM_PROMPT } from "../src/ai/system-prompt.ts";

const names = { "חברת האם": "Parent Ltd", "apps@company.example": "apps@real.example" };

test("real names go back into tool results; nothing changes without the private file", () => {
  assert.equal(withRealNames("עובד חברת האם, מייל apps@company.example", names), "עובד Parent Ltd, מייל apps@real.example");
  assert.equal(withRealNames("עובד חברת האם"), "עובד חברת האם");
});

test("system prompt gets a name glossary only when real names are loaded (emails left out)", () => {
  assert.equal(buildSystemPrompt([], {}), SYSTEM_PROMPT);
  const p = buildSystemPrompt([], names);
  assert.match(p, /"Parent Ltd" = "חברת האם"/);
  assert.doesNotMatch(p, /apps@real/);
});
