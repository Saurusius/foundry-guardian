import {
  GUARDIAN_ID, ROLES, normalizePolicy, indexRules, ruleKey, setRule, canAccessEntry, commitPolicy
} from "./access-policy.mjs";
import { buildCatalog, entryFor, isDelegable, SCOPE_LABELS } from "./settings-catalog.mjs";

export const POLICY_KEY = "accessPolicy";
const ROLE_NAMES = { 1: "Joueur", 2: "Joueur de confiance", 3: "Assistant MJ", 4: "MJ" };
const ACCESS_LABELS = { inherit: "Hériter", allow: "Autoriser", deny: "Refuser" };
const App = foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2);

function label(value, fallback = "") {
  return typeof value === "string" && value ? game.i18n.localize(value) : fallback;
}

function sortByName(a, b) { return a.title.localeCompare(b.title, game.i18n.lang); }

function choicesFor(access) {
  return Object.entries(ACCESS_LABELS).map(([value, name]) => ({ value, name, selected: value === access }));
}

function controlContext(rules, identity) {
  return { ...identity, options: choicesFor(rules.get(ruleKey(identity))?.access ?? "inherit") };
}

function entryLabel(entry) { return label(entry.data.name, entry.id); }

export function createSettingsAccess({ isAuthorized, isProtected, notifyDenied }) {
  const personalApps = new Set();
  const policyApps = new Set();
  const menuApps = new Set();
  let personalWindow;
  let policyWindow;

  const readRaw = () => game.settings.get(GUARDIAN_ID, POLICY_KEY);
  const getPolicy = () => normalizePolicy(readRaw());
  const getCatalog = () => buildCatalog(game);
  const allowed = (entry, rules = indexRules(getPolicy().rules)) => canAccessEntry({
    rules, user: game.user, entry, authorized: isAuthorized(), protectedSettings: isProtected("settings")
  });
  const denied = () => ui.notifications?.warn("Foundry Guardian : ce paramètre n'est pas autorisé.");
  const resolveEntry = (id, kind) => entryFor(getCatalog(), id, kind);

  async function savePersonalSetting(id, expectedData, value) {
    const current = resolveEntry(id, "setting");
    if (!allowed(current) || current.data !== expectedData) {
      denied();
      return false;
    }
    await game.settings.set(current.namespace, current.key, value);
    return true;
  }

  function isMenuDenied(app) {
    // Match registered menu types, including menus from inactive packages, but
    // ignore unknown unregistered applications. Ambiguous types fail closed.
    const matching = [...game.settings.menus].filter(([, data]) =>
      typeof data.type === "function" && app instanceof data.type);
    if (!matching.length) return false;
    menuApps.add(app);
    if (isAuthorized() || !isProtected("settings")) return false;
    return matching.some(([id]) => !allowed(resolveEntry(id, "menu")));
  }

  function buildInput(entry, value) {
    const data = entry.data;
    const type = data.type;
    if (typeof type?.clean === "function" && typeof type?.validate === "function") {
      const config = { name: "value", value };
      if (typeof data.input === "function") return { input: data.input(type, config), field: type };
      if (typeof type.toInput === "function" && type.hasFormSupport !== false) {
        return { input: type.toInput(config), field: type };
      }
    }
    // Legacy Foundry registration types still occur in existing modules.
    // Unknown/custom widgets must be opened through a specifically allowed menu.
    if (data.input || ![String, Number, Boolean].includes(type)) return null;
    let input;
    if (data.choices && typeof data.choices === "object") {
      input = document.createElement("select");
      for (const [key, name] of Object.entries(data.choices)) {
        const option = document.createElement("option");
        option.value = key;
        option.textContent = label(name, key);
        option.selected = String(value) === key;
        input.append(option);
      }
    } else {
      input = document.createElement("input");
      input.type = type === Boolean ? "checkbox" : type === Number ? "number" : "text";
      if (type === Boolean) input.checked = !!value;
      else input.value = value ?? "";
      if (type === Number) {
        input.step = data.range?.step ?? "any";
        if (data.range?.min != null) input.min = data.range.min;
        if (data.range?.max != null) input.max = data.range.max;
        input.required = true;
      }
    }
    input.name = "value";
    return { input, primitive: type };
  }

  function extractValue(form, widget) {
    if (widget.primitive) {
      const input = form.elements.namedItem("value");
      if (widget.primitive === Boolean) return input.type === "checkbox" ? input.checked : input.value === "true";
      if (widget.primitive === Number) {
        if (input.value.trim() === "" || !Number.isFinite(Number(input.value))) throw new Error("Nombre invalide.");
        return Number(input.value);
      }
      return input.value;
    }
    const FormDataExtended = foundry.applications.ux.FormDataExtended;
    const data = new FormDataExtended(form).object;
    if (!Object.hasOwn(data, "value")) throw new Error("Ce contrôle n'est pas compatible.");
    const value = widget.field.clean(data.value);
    const failure = widget.field.validate(value);
    if (failure) throw new Error("Valeur invalide.");
    return value;
  }

  class PersonalSettings extends App {
    static DEFAULT_OPTIONS = {
      id: "foundry-guardian-personal", classes: ["foundry-guardian", "fg-personal-window"], tag: "section",
      position: { width: 720, height: 650 },
      window: { title: "Foundry Guardian — Mes paramètres", icon: "fa-solid fa-sliders", resizable: true }
    };
    static PARTS = { body: { template: "modules/foundry-guardian/templates/personal-settings.hbs" } };

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const catalog = getCatalog();
      const rules = indexRules(getPolicy().rules);
      const entries = catalog.entries.filter(entry => allowed(entry, rules));
      const groups = catalog.packages.sort(sortByName).map(pkg => ({
        ...pkg,
        entries: entries.filter(e => e.namespace === pkg.id).map(entry => ({
          id: entry.id, title: entryLabel(entry), hint: label(entry.data.hint),
          menu: entry.kind === "menu", button: label(entry.data.label, "Ouvrir"),
          scope: SCOPE_LABELS[entry.scope] ?? "Menu autorisé"
        })).sort(sortByName)
      })).filter(pkg => pkg.entries.length);
      return { ...context, groups, hasGroups: groups.length > 0 };
    }

    _onRender(context, options) {
      super._onRender(context, options);
      personalApps.add(this);
      const root = this.element;
      if (!(root instanceof Element)) return;
      for (const form of root.querySelectorAll("form[data-setting-id]")) {
        const entry = resolveEntry(form.dataset.settingId, "setting");
        if (!allowed(entry)) { form.hidden = true; continue; }
        const target = form.querySelector(".fg-personal-input");
        const button = form.querySelector("button");
        let widget;
        try {
          widget = buildInput(entry, game.settings.get(entry.namespace, entry.key));
          if (widget) {
            const nodes = widget.input instanceof Node ? [widget.input] : Array.from(widget.input);
            if (!nodes.length) throw new Error("Contrôle vide");
            target.replaceChildren(...nodes);
          }
        } catch (error) {
          console.warn("Foundry Guardian | unsupported settings control", entry.id, error);
          widget = null;
        }
        if (!widget) {
          target.textContent = "Contrôle spécifique non pris en charge dans Guardian.";
          button.disabled = true;
          continue;
        }
        form.addEventListener("submit", async event => {
          event.preventDefault();
          event.stopPropagation();
          // Re-resolve the registry and permissions immediately before every write.
          const current = resolveEntry(form.dataset.settingId, "setting");
          if (!allowed(current) || current.data !== entry.data) { denied(); return; }
          if (button.disabled || !form.reportValidity()) return;
          button.disabled = true;
          try {
            const value = extractValue(form, widget);
            if (!await savePersonalSetting(current.id, current.data, value)) return;
            ui.notifications?.info("Foundry Guardian : préférence enregistrée.");
            if (current.data.requiresReload) await foundry.applications.settings.SettingsConfig.reloadConfirm({ world: false });
          } catch (error) {
            console.warn("Foundry Guardian | setting update failed", error);
            ui.notifications?.error("Foundry Guardian : impossible d'enregistrer ce paramètre.");
          } finally { button.disabled = false; }
        });
      }
      for (const button of root.querySelectorAll("button[data-menu-id]")) {
        button.addEventListener("click", async () => {
          const entry = resolveEntry(button.dataset.menuId, "menu");
          if (!allowed(entry)) return denied();
          try {
            const menu = new entry.data.type();
            menuApps.add(menu);
            await (menu instanceof foundry.applications.api.ApplicationV2 ? menu.render({ force: true }) : menu.render(true));
          } catch (error) {
            console.warn("Foundry Guardian | menu open failed", error);
            ui.notifications?.error("Foundry Guardian : impossible d'ouvrir ce menu.");
          }
        });
      }
      const search = root.querySelector(".fg-personal-search");
      search?.addEventListener("input", () => {
        const query = search.value.trim().toLocaleLowerCase();
        for (const group of root.querySelectorAll(".fg-personal-group")) {
          let count = 0;
          for (const row of group.querySelectorAll(".fg-personal-row")) {
            row.classList.toggle("fg-search-hidden", !!query && !row.textContent.toLocaleLowerCase().includes(query) &&
              !group.dataset.packageTitle.toLocaleLowerCase().includes(query));
            if (!row.classList.contains("fg-search-hidden")) count++;
          }
          group.hidden = !count;
          if (query && count) group.open = true;
        }
      });
    }

    _onClose(options) {
      personalApps.delete(this);
      if (personalWindow === this) personalWindow = null;
      super._onClose(options);
    }
  }

  class GuardianPolicy extends App {
    static DEFAULT_OPTIONS = {
      id: "foundry-guardian-policy", classes: ["foundry-guardian", "fg-policy-window"], tag: "section",
      position: { width: 900, height: 720 },
      window: { title: "Foundry Guardian — Autorisations détaillées", icon: "fa-solid fa-user-shield", resizable: true }
    };
    static PARTS = { body: { template: "modules/foundry-guardian/templates/access-policy.hbs" } };
    #baseline;
    #draft;
    #subjectType = "role";
    #subjectId = "1";
    #packageId = "core";
    #saving = false;

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      if (!isAuthorized()) {
        queueMicrotask(() => { this.close(); notifyDenied(); });
        return context;
      }
      if (!this.#draft) {
        this.#baseline = readRaw();
        this.#draft = indexRules(normalizePolicy(this.#baseline).rules);
      }
      const catalog = getCatalog();
      const packages = catalog.packages.sort(sortByName);
      if (!packages.some(pkg => pkg.id === this.#packageId)) this.#packageId = packages[0]?.id ?? "";
      const subjects = [
        ...ROLES.map(role => ({ type: "role", id: String(role), title: `Rôle : ${ROLE_NAMES[role]}` })),
        ...[...game.users].filter(user => ROLES.includes(user.role)).map(user =>
          ({ type: "user", id: user.id, title: `${user.name} — ${ROLE_NAMES[user.role]}` })).sort(sortByName)
      ].map(subject => ({ ...subject, selected: subject.type === this.#subjectType && subject.id === this.#subjectId }));
      if (!subjects.some(subject => subject.selected)) {
        this.#subjectType = "role"; this.#subjectId = "1"; subjects[0].selected = true;
      }
      const identity = { subjectType: this.#subjectType, subjectId: this.#subjectId };
      const matrix = packages.map(pkg => ({
        ...pkg, cells: ROLES.map(role => controlContext(this.#draft, {
          subjectType: "role", subjectId: String(role), kind: "namespace", target: pkg.id
        }))
      }));
      const detailed = catalog.entries.filter(e => e.namespace === this.#packageId).map(entry => ({
        title: entryLabel(entry), id: entry.id, scope: SCOPE_LABELS[entry.scope] ?? (entry.restricted ? "Menu MJ (non délégable)" : "Menu à autoriser individuellement"),
        locked: !isDelegable(entry), ...controlContext(this.#draft, { ...identity, kind: entry.kind, target: entry.id })
      })).sort(sortByName);
      const audit = normalizePolicy(this.#baseline).audit.slice().reverse().map(record => ({
        at: record.at, actor: game.users.get(record.actor)?.name ?? record.actor,
        count: record.changes.length,
        changes: record.changes.map(change => ({
          who: change.subjectType === "role" ? ROLE_NAMES[change.subjectId] : game.users.get(change.subjectId)?.name ?? change.subjectId,
          target: change.target, from: ACCESS_LABELS[change.from], to: ACCESS_LABELS[change.to]
        }))
      }));
      return {
        ...context, protectionEnabled: isProtected("settings"), matrix, subjects,
        packages: packages.map(pkg => ({ ...pkg, selected: pkg.id === this.#packageId })),
        namespaceRule: controlContext(this.#draft, { ...identity, kind: "namespace", target: this.#packageId }),
        detailed, audit
      };
    }

    _onRender(context, options) {
      super._onRender(context, options);
      policyApps.add(this);
      if (!isAuthorized()) return;
      const root = this.element;
      if (!(root instanceof Element)) return;
      const search = root.querySelector(".fg-matrix-search");
      search?.addEventListener("input", () => {
        const query = search.value.trim().toLocaleLowerCase();
        for (const row of root.querySelectorAll(".fg-matrix-row")) row.hidden = !row.dataset.title.toLocaleLowerCase().includes(query);
      });
      const subject = root.querySelector(".fg-policy-subject");
      subject?.addEventListener("change", () => {
        this.#subjectType = subject.selectedOptions[0].dataset.subjectType;
        this.#subjectId = subject.value;
        this.render({ force: true });
      });
      root.querySelector(".fg-policy-package")?.addEventListener("change", event => {
        this.#packageId = event.target.value;
        this.render({ force: true });
      });
      for (const select of root.querySelectorAll("select[data-rule-kind]")) {
        select.addEventListener("change", () => {
          const { subjectType, subjectId, ruleKind: kind, target } = select.dataset;
          const rule = { subjectType, subjectId, kind, target };
          setRule(this.#draft, rule, select.value);
          // The selected role's namespace may appear in both the matrix and details.
          for (const other of root.querySelectorAll("select[data-rule-kind]")) {
            const d = other.dataset;
            if (other !== select && ruleKey({ subjectType: d.subjectType, subjectId: d.subjectId, kind: d.ruleKind, target: d.target }) === ruleKey(rule)) {
              other.value = select.value;
            }
          }
        });
      }
      root.querySelector(".fg-policy-reset")?.addEventListener("click", () => {
        this.#baseline = readRaw();
        this.#draft = indexRules(normalizePolicy(this.#baseline).rules);
        this.render({ force: true });
      });
      root.querySelector(".fg-policy-save")?.addEventListener("click", async event => {
        if (!isAuthorized()) return notifyDenied();
        if (this.#saving) return;
        if (this.#baseline !== readRaw()) {
          return ui.notifications?.warn("Foundry Guardian : les règles ont changé. Rechargez la configuration avant d'enregistrer.");
        }
        const previous = normalizePolicy(this.#baseline);
        const next = commitPolicy(previous, this.#draft, game.user.id);
        if (previous === next) return ui.notifications?.info("Foundry Guardian : aucune modification.");
        this.#saving = true;
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const raw = JSON.stringify(next);
          await game.settings.set(GUARDIAN_ID, POLICY_KEY, raw);
          this.#baseline = readRaw();
          this.#draft = indexRules(normalizePolicy(this.#baseline).rules);
          ui.notifications?.info("Foundry Guardian : autorisations enregistrées.");
          await this.render({ force: true });
        } catch (error) {
          console.warn("Foundry Guardian | policy update failed", error);
          ui.notifications?.error("Foundry Guardian : enregistrement impossible.");
        } finally { this.#saving = false; button.disabled = false; }
      });
    }

    _onClose(options) {
      this.#draft = undefined;
      this.#baseline = undefined;
      policyApps.delete(this);
      if (policyWindow === this) policyWindow = null;
      super._onClose(options);
    }
  }

  function openPersonal() {
    personalWindow ??= new PersonalSettings();
    return personalWindow.render({ force: true });
  }
  function openPolicy() {
    if (!isAuthorized()) return notifyDenied();
    policyWindow ??= new GuardianPolicy();
    return policyWindow.render({ force: true });
  }

  function refreshAccess() {
    // Close instead of keeping stale forms and unsaved controls after revocation.
    for (const app of personalApps) app.close();
    for (const app of policyApps) if (!isAuthorized()) app.close();
    for (const app of menuApps) if (isMenuDenied(app)) app.close();
  }

  return {
    PersonalSettings, GuardianPolicy, getPolicy, openPersonal, openPolicy, isMenuDenied, refreshAccess, savePersonalSetting,
    canAccess: (id, kind = "setting") => allowed(resolveEntry(id, kind)),
    forgetApp: app => menuApps.delete(app)
  };
}
