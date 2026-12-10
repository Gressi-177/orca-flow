import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CATALOG } from "../site/data.js";
import { KIT_ROOT, KIT_VERSION, parseFrontmatter } from "../src/config.mjs";
import { discoverKitSkills } from "../src/install.mjs";
import { startSiteServer } from "../src/site-server.mjs";

test("all 11 skills and 4 checklists exist at v1.6.0 with portable paths and correct invocation mode", () => {
  assert.equal(KIT_VERSION, "1.6.0");
  const skills = discoverKitSkills(KIT_ROOT);
  assert.equal(skills.length, 11);

  const modelInvoked = skills.filter((s) => s.modelInvoked).map((s) => s.name).sort();
  assert.deepEqual(modelInvoked, ["architecture", "build-ticket", "debug", "verify-app"]);

  for (const s of skills) {
    const body = readFileSync(join(s.dir, "SKILL.md"), "utf8");
    const fm = parseFrontmatter(body);
    assert.equal(fm.version, "1.6.0", `Skill ${s.name} should be version 1.6.0`);
    assert.doesNotMatch(body, /\/Users\/|\/home\/[a-z]/i, `Hardcoded user home path in ${s.name}`);
  }

  for (const file of ["security.md", "migrations.md", "performance.md", "ui-a11y.md"]) {
    assert.equal(existsSync(join(KIT_ROOT, "references", "checklists", file)), true);
  }
});

test("landing page has 38 catalog entries, zero CDN scripts, serves seal-lab.js, and has complete EN/VI translations", async () => {
  assert.equal(CATALOG.length, 38);
  const html = readFileSync(join(KIT_ROOT, "site", "index.html"), "utf8");
  assert.doesNotMatch(html, /cdn\.jsdelivr\.net/i, "Landing page should not depend on external CDN scripts");
  const i18nJs = readFileSync(join(KIT_ROOT, "site", "i18n.js"), "utf8");
  const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 25);

  const enBlock = i18nJs.slice(i18nJs.indexOf("en: {"), i18nJs.indexOf("vi: {"));
  const viBlock = i18nJs.slice(i18nJs.indexOf("vi: {"));

  for (const k of keys) {
    assert.equal(enBlock.includes(`"${k}"`), true, `Missing EN key: ${k}`);
    assert.equal(viBlock.includes(`"${k}"`), true, `Missing VI key: ${k}`);
  }

  const { server, url } = await startSiteServer({ port: 0 });
  try {
    const homeRes = await fetch(url);
    assert.equal(homeRes.status, 200);
    const labRes = await fetch(`${url}seal-lab.js`);
    assert.equal(labRes.status, 200);
    assert.match(await labRes.text(), /SEAL_SCENARIOS/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
