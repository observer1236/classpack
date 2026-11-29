import { MODULE_ID, log, sleep } from "../api/utils.mjs";
import { canonicalUuid } from "../content-sources/policy.mjs";
import { equal } from "../migrations/patches.mjs";

const SETTING = "autoApplyImportedAutomation";
const CPR = "chris-premades";
const GPS = "gambits-premades";
const REQUEST = "applyImportedAutomation";
const RULES = "2014";

// CAT replaces activities and effects. Only reviewed Classpack sources can opt in.
const reviewed = new Map([
  ["spell.Item.6EjLIIN4ug7eSp4P", ["shield", CPR]],
  ["spell.Item.q0FYQJX9EBseJ9KN", ["magic-missile", CPR]],
  ["spell.Item.GnufPimtOtp06irY", ["frost-fingers", CPR]],
  ["spell.Item.Y7NbrJlvdfWKm57j", ["circle-of-power", CPR]],
  ["extra-ability.Item.w7YF2HtdcugREsx4", ["gift-of-the-protectors", CPR]]
]);
const reviewedSources = [...new Set([...reviewed.values()].flatMap(entry => entry.slice(1)))];
const pending = new Map();
const newSpellCaches = new WeakSet();

function hasAutomationModules() {
  return game.modules.get("midi-qol")?.active && game.modules.get("cat")?.active
    && reviewedSources.some(source => game.modules.get(source)?.active);
}

function enabledSources(providers) {
  const settings = game.settings.get("cat", "automationSources");
  return providers.filter(source => game.modules.get(source)?.active && settings?.[source]?.enabled !== false);
}

function provenance(item) {
  return canonicalUuid(item?._stats?.compendiumSource ?? item?.flags?.dnd5e?.sourceId ?? item?._stats?.duplicateSource);
}

function candidate(item) {
  if (!hasAutomationModules() || !globalThis.cat?.utils?.automationUtils
    || !game.settings.get(MODULE_ID, SETTING)) return;
  if (item?.documentName !== "Item" || item.inCompendium || item.pack) return;
  const flags = item.flags;
  if (flags.cat?.automation || flags.cat?.ignoreItem || flags["chris-premades"]?.info
    || flags[GPS]?.gpsUuid || flags.dae?.macro?.command || flags["midi-qol"]?.onUseMacroName) return;
  if (item.system.source?.rules !== RULES) return;

  const cachedFor = flags.dnd5e?.cachedFor;
  const cast = cachedFor ? item.system.linkedActivity : null;
  const linkedUuid = canonicalUuid(cast?.spell?.uuid);
  if (cachedFor && (cast?.type !== "cast" || cast.relativeUUID !== cachedFor || !linkedUuid
    || linkedUuid !== canonicalUuid(item._stats?.compendiumSource))) return;

  let source = provenance(item);
  if (cast && !linkedUuid.startsWith("Compendium.")) source = provenance(fromUuidSync(linkedUuid));
  const prefix = "Compendium." + MODULE_ID + ".";
  if (!source?.startsWith(prefix)) return;
  const entry = reviewed.get(source.slice(prefix.length));
  if (!entry || item.system.identifier !== entry[0]) return;
  return { source, providers: enabledSources(entry.slice(1)), cast };
}

function comparableEffects(effects, omitId) {
  return effects.filter(effect => effect._id !== omitId).map(effect => {
    const { _stats, ownership, ...data } = effect;
    return data;
  });
}

async function apply(item) {
  const match = candidate(item);
  if (!match?.providers.length) return;
  const template = await fromUuid(match.source);
  if (template?.type !== item.type) return;

  const enchantmentId = match.cast?.constructor.ENCHANTMENT_ID;
  const enchantment = enchantmentId ? item.effects.get(enchantmentId) : null;
  if (match.cast && !enchantment) return;
  const data = item.toObject(), original = template.toObject();
  if (!equal(data.system.activities, original.system.activities)
    || !equal(comparableEffects(data.effects, enchantmentId), comparableEffects(original.effects))) return;

  // CPR and GPS register asynchronously after catReady. Keep CPR first while it loads.
  const deadline = Date.now() + 2000;
  let provider;
  do {
    const available = globalThis.cat?.utils?.automationUtils?.getAvailableAutomations(item, { rules: RULES }) ?? [];
    provider = match.providers.find(source => available.some(automation =>
      automation.source === source && automation.rules === RULES));
    if (provider === match.providers[0]) break;
    if (Date.now() >= deadline) break;
    await sleep(50);
  } while (true);

  const utils = globalThis.cat?.utils?.automationUtils;
  const current = candidate(item);
  if (!current?.providers.includes(provider) || current.source !== match.source
    || current.cast?.uuid !== match.cast?.uuid) return;
  if (item.actor && item.actor.items.get(item.id) !== item) return;
  if (!item.actor && game.items.get(item.id) !== item) return;
  // A macro or another module could have edited the item while CAT registered.
  const latest = item.toObject();
  if (!equal(latest.system.activities, data.system.activities) || !equal(latest.effects, data.effects)) return;

  await utils.updateItem(item, { source: provider, rules: RULES });
  if (item.flags.cat?.automation?.source === provider) return provider;
}

function applyOnce(item) {
  const previous = pending.get(item?.uuid);
  if (previous) return previous;
  if (!candidate(item)?.providers.length) return Promise.resolve();
  const applyTask = apply(item).catch(error => {
    log("warn", "Could not apply imported automation:", item.uuid, error);
  }).finally(() => pending.delete(item.uuid));
  pending.set(item.uuid, applyTask);
  return applyTask;
}

/** Wait for the same update that the createItem hook starts. Accepts an Item or its UUID. */
export async function prepareImportedItem(item) {
  if (typeof item === "string") item = await fromUuid(item);
  const gm = game.users?.activeGM;
  if (!gm) return;
  if (gm.id === game.user.id) return applyOnce(item);
  if (!candidate(item)?.providers.length) return;
  if (!item.isOwner) return;
  try {
    return await globalThis.dnd5eClasspack?.socket?.executeAsUser(REQUEST, gm.id, item.uuid);
  } catch (error) {
    log("warn", "Could not request imported automation:", item.uuid, error);
  }
}

export async function applyImportedAutomationOnGM(uuid) {
  if (game.users.activeGM?.id !== game.user.id) return;
  const requester = game.users.get(this?.socketdata?.userId);
  if (!requester || typeof uuid !== "string") return;
  const item = await fromUuid(uuid);
  if (item?.documentName !== "Item" || !item.testUserPermission(requester, "OWNER")) return;
  return applyOnce(item);
}

export function registerImportedAutomation() {
  if (!hasAutomationModules()) return;
  game.settings.register(MODULE_ID, SETTING, {
    name: "Classpack.ImportAutomation.Name",
    hint: "Classpack.ImportAutomation.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  const onCreate = item => {
    if (item.type === "spell" && item.flags.dnd5e?.cachedFor && candidate(item)?.providers.length) {
      newSpellCaches.add(item);
    }
    if (game.users.activeGM?.id === game.user.id) void applyOnce(item);
  };
  Hooks.on("createItem", onCreate);
  Hooks.on("createActor", actor => {
    if (!actor.inCompendium && !actor.pack) for (const item of actor.items) onCreate(item);
  });
}

export function installImportedSpellUse() {
  if (!hasAutomationModules()) return;
  globalThis.libWrapper?.register(MODULE_ID, "CONFIG.Item.documentClass.prototype.use",
    async function (wrapped, ...args) {
      // CastActivity.use calls this after persisting the cache, before choosing/using a spell activity.
      if (this.isOwner && newSpellCaches.has(this)) await prepareImportedItem(this);
      return wrapped(...args);
    }, "WRAPPER");
}
