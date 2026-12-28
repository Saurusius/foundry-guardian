import { GUARDIAN_ID } from "./access-policy.mjs";

export const SCOPE_LABELS = { client: "Client", user: "Utilisateur", world: "Monde (non délégable)" };

function namespaceFor(id) {
  const dot = id.indexOf(".");
  return dot > 0 ? id.slice(0, dot) : "";
}

export function buildCatalog(game) {
  const packages = new Map([["core", { id: "core", title: "Foundry VTT", source: "core" }]]);
  if (game.system?.id && game.system.id !== GUARDIAN_ID) {
    packages.set(game.system.id, { id: game.system.id, title: game.system.title ?? game.system.id, source: "system" });
  }
  for (const module of game.modules.values()) {
    if (module.active && module.id !== GUARDIAN_ID) {
      packages.set(module.id, { id: module.id, title: module.title ?? module.id, source: "module" });
    }
  }
  const entries = [];
  for (const [id, data] of game.settings.settings) {
    const ns = namespaceFor(id);
    const pkg = packages.get(ns);
    if (!pkg || data.config !== true || !["client", "user", "world"].includes(data.scope)) continue;
    entries.push({ id, namespace: ns, key: id.slice(ns.length + 1), kind: "setting",
      active: true, source: pkg.source, config: true, scope: data.scope, data });
  }
  for (const [id, data] of game.settings.menus) {
    const ns = namespaceFor(id);
    const pkg = packages.get(ns);
    if (!pkg || typeof data.type !== "function") continue;
    entries.push({ id, namespace: ns, key: id.slice(ns.length + 1), kind: "menu",
      active: true, source: pkg.source, restricted: data.restricted !== false, data });
  }
  return { packages: [...packages.values()], entries };
}

export function entryFor(catalog, id, kind) {
  return catalog.entries.find(entry => entry.id === id && entry.kind === kind);
}

export function isDelegable(entry) {
  return entry.kind === "setting" ? ["client", "user"].includes(entry.scope) : !entry.restricted;
}
