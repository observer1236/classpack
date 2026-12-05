import { MODULE_ID, log, sleep } from "../api/utils.mjs";
import { canonicalUuid } from "../content-sources/policy.mjs";
import { equal } from "../migrations/patches.mjs";
import { gambitsOverrides } from "./imported-automation-gambits-overrides.mjs";
import { CPR, GPS, automationBindings, builtInAutomation, hasExternalAutomation, isPortent, supportedRules } from "./imported-automation-policy.mjs";

const SETTING = "autoApplyImportedAutomation";
const REQUEST = "applyImportedAutomation";
const sources = [CPR, GPS];
// CPR 2.1.12 writes these two features to effectData.changes instead of system.changes.
const nativeRageTotems = new Set(["totem-spirit-bear", "totem-spirit-eagle"]);
const pending = new Map();
const newSpellCaches = new WeakSet();
let registrationDeadline = 0;

function hasAutomationModules() {
  return game.modules.get("midi-qol")?.active && game.modules.get("cat")?.active
    && sources.some(source => game.modules.get(source)?.active);
}

function enabledSources(gambitsSetting) {
  const settings = game.settings.get("cat", "automationSources");
  return sources.filter(source => game.modules.get(source)?.active && settings?.[source]?.enabled !== false
    && (source !== GPS || !gambitsSetting || game.settings.get(GPS, gambitsSetting)));
}

function provenance(item) {
  return canonicalUuid(item?._stats?.compendiumSource ?? item?.flags?.dnd5e?.sourceId ?? item?._stats?.duplicateSource);
}

function itemProvenance(item) {
  const source = provenance(item);
  if (source) return source;
  const actorSource = provenance(item?.actor);
  if (actorSource?.startsWith(`Compendium.${MODULE_ID}.`) && /\.Actor\.[^.]+$/.test(actorSource)) {
    return actorSource + ".Item." + item.id;
  }
}

function candidate(item) {
  if (!hasAutomationModules() || !globalThis.cat?.utils?.automationUtils
    || !game.settings.get(MODULE_ID, SETTING)) return;
  if (item?.documentName !== "Item" || item.inCompendium || item.pack) return;
  const flags = item.flags;
  const { identifier, source: itemSource } = item.system;
  const rules = itemSource?.rules;
  if (!identifier || !supportedRules.has(rules) || isPortent(item)
    || hasExternalAutomation(item) || flags.cat?.ignoreItem) return;

  const cachedFor = flags.dnd5e?.cachedFor;
  const cast = cachedFor ? item.system.linkedActivity : null;
  const linkedUuid = canonicalUuid(cast?.spell?.uuid);
  if (cachedFor && (cast?.type !== "cast" || cast.relativeUUID !== cachedFor || !linkedUuid
    || linkedUuid !== canonicalUuid(item._stats?.compendiumSource))) return;

  let source = itemProvenance(item);
  if (cast && !linkedUuid.startsWith("Compendium.")) source = itemProvenance(fromUuidSync(linkedUuid));
  const prefix = "Compendium." + MODULE_ID + ".";
  if (!source?.startsWith(prefix)) return;
  const override = gambitsOverrides.get(source.slice(prefix.length));
  const gambitsOverride = override?.identifier === identifier && override.rules === rules ? override : null;
  const useNativeTotem = rules === "2014" && nativeRageTotems.has(identifier)
    && game.modules.get(CPR)?.version === "2.1.12";
  const providers = enabledSources(gambitsOverride?.setting).filter(provider => provider !== CPR || !useNativeTotem);
  return { source, rules, providers, gambitsOverride, cast };
}

function comparableEffects(effects, omitId) {
  return effects.filter(effect => effect._id !== omitId).map(effect => {
    const { _stats, ownership, ...data } = effect;
    return data;
  });
}

function uniqueProvider(utils, item, rules, providers) {
  const available = utils.getAvailableAutomations(item, { rules });
  return providers.find(source => {
    const matches = available.filter(automation => automation.source === source
      && (automation.rules === rules || automation.rules === "all"));
    return matches.length === 1 && (item.type !== "feat" || !matches[0].featType
      || !item.system.type?.value || matches[0].featType === item.system.type.value);
  });
}

async function apply(item) {
  const match = candidate(item);
  if (!match?.providers.length) return;
  const template = await fromUuid(match.source);
  if (template?.documentName !== "Item" || template.type !== item.type || template.flags.cat?.ignoreItem
    || template.system.identifier !== item.system.identifier || template.system.source?.rules !== match.rules
    || (item.type === "feat" && template.system.type?.value !== item.system.type?.value)) return;

  const enchantmentId = match.cast?.constructor.ENCHANTMENT_ID;
  const enchantment = enchantmentId ? item.effects.get(enchantmentId) : null;
  if (match.cast && !enchantment) return;
  const data = item.toObject(), original = template.toObject();
  if (!equal(data.system.activities, original.system.activities)
    || !equal(comparableEffects(data.effects, enchantmentId), comparableEffects(original.effects))
    || !equal(automationBindings(data), automationBindings(original)) || hasExternalAutomation(original)) return;
  const hasBuiltIn = builtInAutomation(original).length > 0;
  const providers = match.providers.filter(source => source !== GPS || !hasBuiltIn || match.gambitsOverride);
  if (!providers.length) return;

  // CAT builds its compendium indexes before notifying CPR and Gambits.
  const registry = globalThis.cat.lib?.constants?.automations;
  const startupDeadline = Date.now() + 60_000;
  while (registry?.ready === false && Date.now() < startupDeadline) await sleep(100);

  // CPR and Gambits may still be registering their packs when CAT becomes ready.
  const deadline = registrationDeadline || Date.now() + 2000;
  let provider;
  do {
    provider = uniqueProvider(globalThis.cat.utils.automationUtils, item, match.rules, providers);
    if (provider === providers[0]) break;
    if (Date.now() >= deadline) break;
    await sleep(50);
  } while (true);

  const utils = globalThis.cat?.utils?.automationUtils;
  const current = candidate(item);
  if (!current?.providers.includes(provider) || current.source !== match.source
    || current.rules !== match.rules || current.cast?.uuid !== match.cast?.uuid
    || uniqueProvider(utils, item, current.rules, [provider]) !== provider) return;
  if (item.actor && item.actor.items.get(item.id) !== item) return;
  if (!item.actor && game.items.get(item.id) !== item) return;
  // A macro or another module could have edited the item while CAT registered.
  const latest = item.toObject();
  if (!equal(latest.system.activities, data.system.activities) || !equal(latest.effects, data.effects)
    || !equal(automationBindings(latest), automationBindings(data))) return;

  await utils.updateItem(item, { source: provider, rules: match.rules });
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

  const waitForProviders = () => { registrationDeadline = Date.now() + 2000; };
  Hooks.once("catReady", waitForProviders);
  Hooks.on("updateSetting", setting => {
    if (setting.key === "cat.automationSources") waitForProviders();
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
