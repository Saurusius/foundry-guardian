import test from "node:test";
import assert from "node:assert/strict";
import { normalizePolicy, indexRules, setRule, canAccessEntry, commitPolicy, AUDIT_LIMIT } from "../scripts/access-policy.mjs";
import { buildCatalog, entryFor, isDelegable } from "../scripts/settings-catalog.mjs";

const player = { id: "p1", role: 1 };
const gm = { id: "gm", role: 4 };
const entry = { id: "dice.skin", namespace: "dice", kind: "setting", scope: "client", config: true, source: "module", active: true };
const menu = { id: "dice.configure", namespace: "dice", kind: "menu", restricted: false, source: "module", active: true };
const rule = (subjectType, subjectId, kind, target, access) => ({ subjectType, subjectId, kind, target, access });
const policy = (...rules) => indexRules(normalizePolicy({ version: 1, rules }).rules);
const can = (rules = new Map(), item = entry, user = player, opts = {}) => canAccessEntry({ rules, user, entry: item, ...opts });

test("migration: no policy preserves the closed default for modules, allows native personal preferences", () => {
  for (const raw of ["", null, "{}", "{invalid", '{"version":2,"rules":[]}']) {
    const rules = indexRules(normalizePolicy(raw).rules);
    assert.equal(can(rules), false);
    assert.equal(can(rules, { ...entry, source: "core" }), true);
    assert.equal(can(rules, { ...entry, source: "system", scope: "user" }), true);
    assert.equal(can(rules, { ...entry, source: "core", scope: "world" }), false);
  }
});

test("explicit role allow applies to personal scope only and role deny overrides defaults", () => {
  const rules = policy(
    rule("role", "1", "namespace", "dice", "allow"),
    rule("role", "1", "namespace", "core", "deny")
  );
  assert.equal(can(rules), true);
  assert.equal(can(rules, { ...entry, scope: "user" }), true);
  assert.equal(can(rules, { ...entry, scope: "world" }), false);
  assert.equal(can(rules, { ...entry, scope: "unknown" }), false);
  assert.equal(can(rules, { ...entry, source: "core", namespace: "core", id: "core.zoom" }), false);
  assert.equal(can(rules, entry, gm), false);
});

test("exact setting overrides role namespace; individual overrides role; individual exact overrides its namespace", () => {
  const rules = policy(rule("role", "1", "namespace", "dice", "allow"),
    rule("role", "1", "setting", "dice.skin", "deny"));
  assert.equal(can(rules), false);
  setRule(rules, rule("user", "p1", "namespace", "dice"), "allow");
  assert.equal(can(rules), true);
  setRule(rules, rule("user", "p1", "setting", "dice.skin"), "deny");
  assert.equal(can(rules), false);
  setRule(rules, rule("user", "p1", "setting", "dice.skin"), "inherit");
  assert.equal(can(rules), true);
  assert.equal(can(rules, entry, { id: "other", role: 1 }), false);
  setRule(rules, rule("user", "p1", "namespace", "dice"), "deny");
  assert.equal(can(rules), false);
});

test("menus require a precise allow, cannot grant a restricted menu, individual namespace deny overrides role grant", () => {
  const rules = policy(rule("role", "1", "namespace", "dice", "allow"));
  assert.equal(can(rules, menu), false);
  setRule(rules, rule("role", "1", "menu", "dice.configure"), "allow");
  assert.equal(can(rules, menu), true);
  assert.equal(can(rules, { ...menu, restricted: true }), false);
  setRule(rules, rule("user", "p1", "namespace", "dice"), "deny");
  assert.equal(can(rules, menu), false);
  setRule(rules, rule("user", "p1", "menu", "dice.configure"), "allow");
  assert.equal(can(rules, menu), true);
});

test("GM without Guardian access gets the same granular scope; admin and disabled protection preserve native paths", () => {
  assert.equal(can(new Map(), entry, gm), false);
  assert.equal(can(new Map(), entry, gm, { authorized: true }), true);
  assert.equal(can(new Map(), menu, gm, { authorized: true }), true);
  assert.equal(can(new Map(), { ...entry, scope: "world" }, gm, { authorized: true }), false);
  assert.equal(can(new Map(), entry, player, { protectedSettings: false }), true);
  assert.equal(can(new Map(), { ...menu, restricted: true }, player, { protectedSettings: false }), false);
});

test("hidden, inactive, unknown, blocked and Guardian entries cannot be delegated", () => {
  const rules = policy(rule("role", "1", "namespace", "dice", "allow"),
    rule("role", "1", "namespace", "foundry-guardian", "allow"));
  assert.equal(can(rules, { ...entry, active: false }), false);
  assert.equal(can(rules, { ...entry, config: false }), false);
  assert.equal(canAccessEntry({ rules, user: player, entry: undefined }), false);
  assert.equal(can(rules, entry, { id: "blocked", role: 0 }), false);
  assert.equal(can(rules, { ...entry, namespace: "foundry-guardian" }), false);
});

test("invalid policy data is discarded and duplicate rules normalize deterministically", () => {
  const parsed = normalizePolicy({ version: 1, rules: [
    null, { access: "allow" }, rule("role", "99", "namespace", "dice", "allow"),
    rule("role", "1", "namespace", "dice", "allow"), rule("role", "1", "namespace", "dice", "deny")
  ] });
  assert.equal(parsed.rules.length, 1);
  assert.equal(parsed.rules[0].access, "deny");
  assert.deepEqual(normalizePolicy(JSON.stringify(parsed)), parsed);
});

test("audit is atomic with policy, records grants, changes, revocations and no-op saves", () => {
  let prev = normalizePolicy(null);
  let rules = indexRules(prev.rules);
  const identity = rule("role", "1", "namespace", "dice");
  setRule(rules, identity, "allow");
  let next = commitPolicy(prev, rules, "admin", "2026-12-28T00:00:00Z");
  assert.deepEqual(next.audit[0].changes[0], { subjectType: "role", subjectId: "1", kind: "namespace", target: "dice", from: "inherit", to: "allow" });
  assert.equal(next.audit[0].actor, "admin");
  assert.equal(commitPolicy(next, indexRules(next.rules), "admin"), next);
  prev = next;
  setRule(rules, identity, "deny");
  next = commitPolicy(prev, rules, "admin");
  assert.equal(next.audit.at(-1).changes[0].from, "allow");
  setRule(rules, identity, "inherit");
  next = commitPolicy(next, rules, "admin");
  assert.deepEqual(next.rules, []);
  assert.equal(next.audit.at(-1).changes[0].to, "inherit");
});

test("audit history is bounded", () => {
  let current = normalizePolicy(null);
  const rules = new Map();
  for (let i = 0; i < AUDIT_LIMIT + 10; i++) {
    setRule(rules, rule("role", "1", "namespace", "dice"), i % 2 ? "deny" : "allow");
    current = commitPolicy(current, rules, "admin", String(i));
  }
  assert.equal(current.audit.length, AUDIT_LIMIT);
  assert.equal(current.audit[0].at, "10");
});

test("catalog uses live active modules, scopes and registered menus, excludes internal settings", () => {
  class Menu {}
  const game = {
    system: { id: "pf2e", title: "PF2e" },
    modules: new Map([
      ["dice", { id: "dice", active: true, title: "Dice" }],
      ["old", { id: "old", active: false }], ["foundry-guardian", { id: "foundry-guardian", active: true }]
    ]),
    settings: { settings: new Map([
      ["dice.skin", { config: true, scope: "client" }], ["dice.global", { config: true, scope: "world" }],
      ["dice.secret", { config: false, scope: "client" }], ["pf2e.display", { config: true, scope: "user" }],
      ["old.option", { config: true, scope: "client" }], ["unknown.option", { config: true, scope: "client" }],
      ["foundry-guardian.accessPolicy", { config: true, scope: "world" }]
    ]), menus: new Map([
      ["dice.menu", { restricted: false, type: Menu }], ["dice.admin", { restricted: true, type: Menu }],
      ["old.menu", { restricted: false, type: Menu }], ["dice.unknown", { type: Menu }]
    ]) }
  };
  const catalog = buildCatalog(game);
  assert.deepEqual(catalog.packages.map(p => p.id), ["core", "pf2e", "dice"]);
  assert.deepEqual(catalog.entries.map(e => e.id), ["dice.skin", "dice.global", "pf2e.display", "dice.menu", "dice.admin", "dice.unknown"]);
  assert.equal(isDelegable(entryFor(catalog, "dice.skin", "setting")), true);
  assert.equal(isDelegable(entryFor(catalog, "dice.global", "setting")), false);
  assert.equal(isDelegable(entryFor(catalog, "dice.admin", "menu")), false);
  assert.equal(isDelegable(entryFor(catalog, "dice.unknown", "menu")), false);
  assert.equal(entryFor(catalog, "dice.menu", "setting"), undefined);
  game.modules.get("dice").active = false;
  assert.equal(entryFor(buildCatalog(game), "dice.skin", "setting"), undefined);
});
