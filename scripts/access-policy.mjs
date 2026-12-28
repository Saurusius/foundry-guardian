/** Pure access-policy functions, shared by Guardian and the Node test suite. */
export const POLICY_VERSION = 1;
export const GUARDIAN_ID = "foundry-guardian";
export const AUDIT_LIMIT = 100;
export const ROLES = [1, 2, 3, 4]; // Foundry: PLAYER, TRUSTED, ASSISTANT, GAMEMASTER
const SUBJECTS = new Set(["role", "user"]);
const KINDS = new Set(["namespace", "setting", "menu"]);
const DECISIONS = new Set(["allow", "deny"]);

export function ruleKey({ subjectType, subjectId, kind, target }) {
  return JSON.stringify([subjectType, String(subjectId), kind, target]);
}

function validRule(r) {
  return r && SUBJECTS.has(r.subjectType) && KINDS.has(r.kind) &&
    typeof r.subjectId === "string" && r.subjectId.length > 0 &&
    (r.subjectType !== "role" || ROLES.includes(Number(r.subjectId))) &&
    typeof r.target === "string" && r.target.length > 0 && DECISIONS.has(r.access);
}

export function normalizePolicy(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
  }
  const rules = new Map();
  if (parsed?.version === POLICY_VERSION && Array.isArray(parsed.rules)) {
    for (const rule of parsed.rules) {
      if (!validRule(rule)) continue;
      const clean = {
        subjectType: rule.subjectType, subjectId: rule.subjectId,
        kind: rule.kind, target: rule.target, access: rule.access
      };
      rules.set(ruleKey(clean), clean);
    }
  }
  return {
    version: POLICY_VERSION,
    rules: [...rules.values()],
    audit: parsed?.version === POLICY_VERSION && Array.isArray(parsed.audit)
      ? parsed.audit.filter(a => a && typeof a.at === "string" && typeof a.actor === "string" &&
        Array.isArray(a.changes)).slice(-AUDIT_LIMIT).map(a => ({
          actor: a.actor, at: a.at,
          changes: a.changes.filter(c => c && SUBJECTS.has(c.subjectType) &&
            typeof c.subjectId === "string" && KINDS.has(c.kind) && typeof c.target === "string" &&
            ["inherit", "allow", "deny"].includes(c.from) && ["inherit", "allow", "deny"].includes(c.to))
        })) : []
  };
}

export function indexRules(rules) {
  return new Map(rules.map(rule => [ruleKey(rule), rule]));
}

export function setRule(rules, identity, access) {
  const key = ruleKey(identity);
  if (access === "inherit") { rules.delete(key); return; }
  const rule = { ...identity, access };
  if (validRule(rule)) rules.set(key, rule);
}

function lookup(rules, subjectType, subjectId, kind, target) {
  return rules.get(ruleKey({ subjectType, subjectId, kind, target }))?.access;
}

/**
 * Entry descriptors are built exclusively from the live Foundry registries.
 * No global setting or restricted submenu is delegated. Menus are opt-in
 * individually: a namespace allow is never a grant to arbitrary custom UI.
 */
export function canAccessEntry({ rules, user, entry, authorized = false, protectedSettings = true }) {
  if (!user || !ROLES.includes(Number(user.role)) || !entry?.active ||
      entry.namespace === GUARDIAN_ID) return false;
  const isSetting = entry.kind === "setting";
  if (isSetting && (!entry.config || !["client", "user", "world"].includes(entry.scope))) return false;
  if (!isSetting && (entry.kind !== "menu" || entry.restricted)) return false;
  // This is the personal settings interface: world settings always stay in
  // Foundry's native configuration window, even for an administrator.
  if (isSetting && !["client", "user"].includes(entry.scope)) return false;
  if (authorized || !protectedSettings) return true;
  for (const [type, id] of [["user", user.id], ["role", user.role]]) {
    const exact = lookup(rules, type, id, entry.kind, entry.id);
    if (exact) return exact === "allow";
    const namespace = lookup(rules, type, id, "namespace", entry.namespace);
    if (namespace === "deny") return false;
    if (namespace === "allow" && isSetting) return true;
  }
  return isSetting && (entry.source === "core" || entry.source === "system");
}

export function commitPolicy(previous, nextRules, actor, at = new Date().toISOString()) {
  const before = indexRules(previous.rules);
  const after = indexRules(normalizePolicy({ version: POLICY_VERSION, rules: [...nextRules.values()] }).rules);
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key);
    const next = after.get(key);
    if (old?.access === next?.access) continue;
    const { subjectType, subjectId, kind, target } = next ?? old;
    changes.push({ subjectType, subjectId, kind, target,
      from: old?.access ?? "inherit", to: next?.access ?? "inherit" });
  }
  if (!changes.length) return previous;
  return { version: POLICY_VERSION, rules: [...after.values()],
    audit: [...previous.audit, { actor, at, changes }].slice(-AUDIT_LIMIT) };
}
