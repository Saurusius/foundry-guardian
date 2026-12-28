import test from "node:test";
import assert from "node:assert/strict";

class ApplicationV2 {
  async _prepareContext() { return {}; }
  async render() { this.context = await this._prepareContext({}); return this; }
  async close() { this.closed = true; this._onClose?.({}); }
  _onClose() {}
}
class DiceMenu extends ApplicationV2 {}
class AdminMenu extends ApplicationV2 {}
class UnknownApp extends ApplicationV2 {}
globalThis.foundry = { applications: { api: { ApplicationV2, HandlebarsApplicationMixin: base => base } } };
globalThis.ui = { notifications: { warn() {}, info() {}, error() {} } };

const { createSettingsAccess } = await import("../scripts/settings-access.mjs");
let raw;
let admin;
let protectedSettings;
let deniedCalls;
function setup() {
  raw = JSON.stringify({ version: 1, rules: [], audit: [] });
  admin = false;
  protectedSettings = true;
  deniedCalls = 0;
  const player = { id: "p1", name: "Player", role: 1 };
  globalThis.game = {
    user: player, users: new Map([["p1", player]]), i18n: { lang: "fr", localize: x => x },
    system: { id: "pf2e", title: "PF2e" },
    modules: new Map([["dice", { id: "dice", active: true, title: "Dice" }]]),
    settings: { get: () => raw, settings: new Map([
      ["core.performance", { config: true, scope: "client", name: "Performance" }],
      ["dice.skin", { config: true, scope: "user", name: "Skin" }],
      ["dice.global", { config: true, scope: "world", name: "Global" }]
    ]), menus: new Map([
      ["dice.menu", { restricted: false, type: DiceMenu, name: "Dice" }],
      ["dice.adminMenu", { restricted: true, type: AdminMenu, name: "Admin" }]
    ]) }
  };
  return createSettingsAccess({ isAuthorized: () => admin, isProtected: () => protectedSettings, notifyDenied: () => { deniedCalls++; } });
}
function grant(...targets) {
  raw = JSON.stringify({ version: 1, audit: [], rules: targets.map(([kind, target]) =>
    ({ subjectType: "role", subjectId: "1", kind, target, access: "allow" })) });
}

test("actual settings-access API displays only permitted, registered settings", async () => {
  const access = setup();
  const app = await access.openPersonal();
  assert.deepEqual(app.context.groups.flatMap(group => group.entries.map(entry => entry.id)), ["core.performance"]);
  grant(["namespace", "dice"], ["menu", "dice.menu"], ["setting", "dice.global"]);
  await app.render();
  assert.deepEqual(app.context.groups.flatMap(group => group.entries.map(entry => entry.id)).sort(), ["core.performance", "dice.menu", "dice.skin"]);
  assert.equal(access.canAccess("dice.global"), false);
  assert.equal(access.canAccess("dice.menu", "menu"), true);
  assert.equal(access.canAccess("dice.missing"), false);
  game.modules.get("dice").active = false;
  assert.equal(access.canAccess("dice.skin"), false);
  assert.equal(access.canAccess("dice.menu", "menu"), false);
});

test("detailed admin panel refuses non-admins and builds role matrix for an authorized GM", async () => {
  const access = setup();
  assert.equal(access.openPolicy(), undefined);
  assert.equal(deniedCalls, 1);
  admin = true;
  // Foundry's Collection iterates values, unlike a native Map.
  game.users[Symbol.iterator] = game.users.values;
  const app = await access.openPolicy();
  assert.equal(app.context.matrix.length, 3);
  assert.equal(app.context.matrix[0].cells.length, 4);
  assert.equal(app.context.subjects.length, 5);
  assert.equal(app.context.audit.length, 0);
});

test("registered menus cannot open through direct rendering or remain open after revocation", async () => {
  const access = setup();
  const personal = new DiceMenu();
  assert.equal(access.isMenuDenied(personal), true);
  grant(["menu", "dice.menu"], ["menu", "dice.adminMenu"]);
  assert.equal(access.isMenuDenied(personal), false);
  assert.equal(access.isMenuDenied(new AdminMenu()), true);
  assert.equal(access.isMenuDenied(new UnknownApp()), false);
  grant();
  access.refreshAccess();
  assert.equal(personal.closed, true);
});

test("disabled legacy protection never elevates permissions inside personal settings", () => {
  const access = setup();
  protectedSettings = false;
  assert.equal(access.canAccess("dice.skin"), true);
  assert.equal(access.canAccess("dice.global"), false);
  assert.equal(access.canAccess("dice.adminMenu", "menu"), false);
});

test("every write rechecks live policy and registration, delegates only to the native setter", async () => {
  const access = setup();
  const writes = [];
  game.settings.set = async (...args) => { writes.push(args); };
  const entry = game.settings.settings.get("dice.skin");
  const world = game.settings.settings.get("dice.global");
  assert.equal(await access.savePersonalSetting("dice.skin", entry, "red"), false);
  assert.deepEqual(writes, []);
  grant(["namespace", "dice"], ["setting", "dice.global"]);
  assert.equal(await access.savePersonalSetting("dice.skin", entry, "red"), true);
  assert.deepEqual(writes, [["dice", "skin", "red"]]);
  assert.equal(await access.savePersonalSetting("dice.global", world, "changed"), false);
  // A stale form may retain old data after a module deactivation or policy change.
  grant();
  assert.equal(await access.savePersonalSetting("dice.skin", entry, "blue"), false);
  grant(["namespace", "dice"]);
  game.settings.settings.set("dice.skin", { ...entry });
  assert.equal(await access.savePersonalSetting("dice.skin", entry, "blue"), false);
  game.modules.get("dice").active = false;
  assert.equal(await access.savePersonalSetting("dice.skin", game.settings.settings.get("dice.skin"), "blue"), false);
  assert.equal(writes.length, 1);
});
