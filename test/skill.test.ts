import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readOnlyTools, signingTools } from "../src/tools/index.js";

const ROOT = join(import.meta.dirname, "..", "..");
const skill = readFileSync(join(ROOT, "skills", "quantum-check", "SKILL.md"), "utf8");

test("SKILL.md has a name and a description in its front matter", () => {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(skill);
  assert.ok(m, "front matter");
  assert.match(m[1], /^name: quantum-check$/m);
  const d = /^description: (.+)$/m.exec(m[1]);
  assert.ok(d && d[1].length > 50 && d[1].length < 1024);
});

test("the skill names every tool the server has", () => {
  for (const t of [...readOnlyTools, ...signingTools]) assert.ok(skill.includes("`" + t.name + "`"), t.name);
});

test("the skill keeps the honest framing", () => {
  assert.match(skill, /No computer today can break these keys/);
  assert.match(skill, /beta and not audited/);
  assert.match(skill, /Never ask for, accept, repeat or store a recovery phrase/);
  for (const line of skill.split("\n")) {
    if (/quantum-proof|unbreakable/i.test(line)) assert.match(line, /Do not call|not "quantum-proof"/, line);
  }
});
