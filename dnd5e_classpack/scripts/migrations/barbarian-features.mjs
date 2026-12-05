import { actorsForFeatureMigration, canonical, favoritesUpdate, migratedId, usesAsSource } from "./feature-variants.mjs";
import { equal, fieldState } from "./patches.mjs";
import { migrateStormHeralds } from "./storm-herald.mjs";

const MODULE_ID = "dnd5e_classpack";
const SETTING = "barbarianFeaturesMigrated";
const STORM_SETTING = "stormHeraldItemChoiceMigrated";
const phb = "Compendium.dnd5e_classpack.class-abilityphb.Item.";
const extra = "Compendium.dnd5e_classpack.extra-ability.Item.";
const subclass = "Compendium.dnd5e_classpack.subclass.Item.";
const rage = phb + "gLNFWGL05O0FUNTD";
const reckless = phb + "eHoAjddNTEm1m6Gn";
const totem = subclass + "XjAPBLTyScoKwt02";
const defaultAction = "dnd5eactivity000";
const migrationFlag = `flags.${MODULE_ID}.barbarianMergedItems`;
const bear = phb + "n7dN7hjEmseimrlG";
const elk = phb + "kdqPBake9e7HUzEs";
const eagle = phb + "3W1p2XL9RIybIbDH";
const giant = extra + "m3TuVkhkiRr9zHai";
const abandon = extra + "QzZhaAWQvPYyGE6Z";
const charge = extra + "wLvqmpb18BmQrxPK";
const armor = extra + "IVYt0wRd4gXpDjxW";
const retribution = extra + "K1uqnxIh9uueqWon";
const grappleDamage = "dnd5eactivity200";
const useCondition = { useConditionText: "", "consumption.spellSlot": true };
const features = new Map([
  [bear, { effects: ["cpRageBearTotem1"] }],
  [elk, { effects: ["cpRageElkTotem01"] }],
  [eagle, { effects: ["cpRageEagleOAT01", "cpRageEagleMod01"],
    activities: { cpRageEagleDash1: useCondition }, advancement: "cpRageEagleAdv01" }],
  [abandon, { cat: ["roll", "effect"], activities: {
    [defaultAction]: { ...useCondition, "target.affects.type": "" }
  } }],
  [charge, { activities: {
    [defaultAction]: { ...useCondition, name: "", "target.affects.type": "", "target.prompt": true }
  } }],
  [armor, { cat: ["roll"], activities: {
    [defaultAction]: useCondition,
    [grappleDamage]: { ...useCondition, "activation.type": "bonus", "activation.value": 1 }
  } }],
  [retribution, { cat: ["roll"], activities: {
    [defaultAction]: { ...useCondition, "target.affects.type": "", "target.affects.count": "",
      "range.value": "", "range.units": "self" }
  } }],
  [phb + "uSp4goRELXnh5A02", { cat: ["roll"] }],
  [extra + "Q7NJcwdlXiX4SPFC", { cat: ["effect"] }]
]);
const variants = new Map([
  [phb + "KqnyhdUgt836YXZt", { base: rage, feature: bear, parent: totem, advancement: "a45q9n3p2hjfvfvz" }],
  [phb + "zTth7qbQzE58dg26", { base: rage, feature: elk, parent: totem, advancement: "a45q9n3p2hjfvfvz" }],
  [phb + "O7ER2TyUYmMSZLdd", {
    base: rage, feature: phb + "IMNQiRjEY8Y3qObW", parent: totem, advancement: "sf086i2niszava2o"
  }],
  [extra + "ZzK9hwSovHEvT9Vr", {
    base: rage, feature: giant, parent: subclass + "v3w8rjyz5i66kc7l", advancement: "LfItRz0maJpXE0Sf"
  }],
  [phb + "wfcPaOM6uEXZO9TD", {
    base: reckless, feature: abandon, parent: subclass + "XjAPBLTyScoKwt06", advancement: "hqjx4r95b4az2jqi"
  }]
]);

function sources(item) {
  return [item.flags.dnd5e?.sourceId, item._stats.compendiumSource, item.flags.core?.sourceId]
    .map(canonical).filter(Boolean);
}

function variantOf(item) {
  return sources(item).map(uuid => variants.get(uuid)).find(Boolean);
}

function findItem(actor, uuid) {
  return actor.items.find(item => sources(item).includes(uuid));
}

function matchingCprFeature(actor, data, excluded = []) {
  return actor?.items.find(item => !excluded.includes(item) && item.type === data.type
    && item.system.identifier === data.system.identifier
    && item.system.source?.rules === data.system.source.rules
    && item.flags.cat?.automation?.source === "chris-premades");
}

function externallyAutomated(item) {
  const provider = item.flags.cat?.automation?.source;
  return provider && provider !== "dnd5e_classpack" && provider !== "classpack-automation";
}

function grantUpdates(item, replacements = new Map()) {
  const updates = {};
  for (const [id, grant] of Object.entries(item.toObject(true).system.advancement ?? {})) {
    if (grant.type !== "ItemGrant") continue;
    const entries = grant.configuration.items;
    const configured = entries.filter(entry => !variants.has(canonical(entry.uuid)));
    if (entries.length !== configured.length) updates[`system.advancement.${id}.configuration.items`] = configured;
    for (const [embeddedId, uuid] of Object.entries(grant.value?.added ?? {})) {
      if (!variants.has(canonical(uuid))) continue;
      updates[`system.advancement.${id}.value.added.-=${embeddedId}`] = null;
      const replacement = replacements.get(embeddedId);
      if (replacement && replacement.id !== embeddedId && !grant.value.added[replacement.id]) {
        updates[`system.advancement.${id}.value.added.${replacement.id}`] = replacement.uuid;
      }
    }
  }
  return updates;
}

async function restoreFeature(actor, old, spec, template, assertWriter) {
  const current = findItem(actor, spec.feature);
  if (current) return { id: current.id, uuid: spec.feature };
  const data = structuredClone(await template(spec.feature));
  const cprFeature = matchingCprFeature(actor, data);
  if (cprFeature) return { id: cprFeature.id, uuid: spec.feature };
  const parent = findItem(actor, spec.parent);
  data._id = await migratedId(parent?.id ?? old.id, spec.feature);
  data.flags.dnd5e ??= {};
  data.flags.dnd5e.sourceId = spec.feature;
  if (parent?.system.advancement?.has(spec.advancement)) {
    data.flags.dnd5e.advancementOrigin = `${parent.id}.${spec.advancement}`;
  }
  assertWriter();
  const [created] = await actor.createEmbeddedDocuments("Item", [data], { keepId: true });
  if (!created) throw new Error(`无法从 ${old.uuid} 恢复职业特性`);
  return { id: created.id, uuid: spec.feature };
}

async function updateFeature(item, spec, data, assertWriter) {
  if (externallyAutomated(item) || matchingCprFeature(item.actor, data)) return;
  const effects = (spec.effects ?? []).filter(id => !item.effects.has(id))
    .map(id => data.effects.find(effect => effect._id === id));
  if (effects.length) {
    assertWriter();
    await item.createEmbeddedDocuments("ActiveEffect", effects, { keepId: true });
  }
  const changes = {};
  for (const event of spec.cat ?? []) {
    const binding = data.flags.cat.macros[event][0];
    const current = item.flags.cat?.macros?.[event] ?? [];
    if (!current.some(entry => entry.source === binding.source && entry.identifier === binding.identifier)) {
      changes[`flags.cat.macros.${event}`] = [...current, binding];
    }
  }
  if (data.flags.cat?.automation && !item.flags.cat?.automation) changes["flags.cat.automation"] = data.flags.cat.automation;
  const activities = item.toObject(true).system.activities;
  for (const [id, fields] of Object.entries(spec.activities ?? {})) {
    const path = "system.activities." + id;
    const next = data.system.activities[id];
    const current = activities?.[id];
    if (!current) {
      changes[path] = next;
      continue;
    }
    for (const [field, oldValue] of Object.entries(fields)) {
      const nextValue = fieldState(next, field).value;
      const value = fieldState(current, field).value;
      if (equal(value, nextValue) || (!equal(value, oldValue) && !(value == null && oldValue === ""))) continue;
      changes[path + "." + field] = nextValue;
    }
    if (id === grappleDamage && current.damage?.parts[0] && !current.damage.parts[0].types?.length) {
      const parts = structuredClone(current.damage.parts);
      parts[0].types = next.damage.parts[0].types;
      changes[path + ".damage.parts"] = parts;
    }
  }
  if (spec.advancement && !item.system.advancement.has(spec.advancement)) {
    changes[`system.advancement.${spec.advancement}`] = data.system.advancement[spec.advancement];
  }
  if (Object.keys(changes).length) {
    assertWriter();
    await item.update(changes);
  }
}

async function prepareBase(item, data, assertWriter) {
  if (!item || externallyAutomated(item) || data.system.identifier !== "rage") return;
  const changes = {};
  if (item.toObject(true).system.uses.max === "1") changes["system.uses.max"] = data.system.uses.max;
  const effect = item.effects.get("gHVr8Rjfy69bsjZy");
  const active = item.actor?.effects.filter(effect => effect.active && !effect.flags.cat?.identifier
    && (effect.system.origin?.item === item.uuid
      || effect.origin === item.uuid || effect.flags.dae?.itemUuid === item.uuid)) ?? [];
  const rageChange = data.effects[0].system.changes.find(change => change.key === "flags.dnd5e_classpack.raging");
  for (const candidate of [effect, ...active].filter(Boolean)) {
    const current = candidate.system.toObject().changes;
    if (current.some(change => change.key === rageChange.key)) continue;
    assertWriter();
    await candidate.update({ "system.changes": [...current, rageChange] });
  }
  if (Object.keys(changes).length) {
    assertWriter();
    await item.update(changes);
  }
}

async function merge(actor, uuid, legacy, template, assertWriter) {
  let base = actor.items.find(item => !legacy.includes(item) && sources(item).includes(uuid));
  const interrupted = actor.items.some(item => item.flags[MODULE_ID]?.barbarianMergedItems?.length);
  if (!legacy.length && !base && !interrupted) return 0;
  const data = await template(uuid);
  base ??= matchingCprFeature(actor, data, legacy);
  if (!base) {
    if (!legacy.length) return 0;
    const adopted = legacy.find(externallyAutomated);
    const primary = adopted ?? legacy[0];
    const original = adopted?.toObject(true) ?? data;
    const newBase = structuredClone(original);
    newBase.name = data.name;
    newBase.flags.dnd5e ??= {};
    newBase.flags.dnd5e.sourceId = uuid;
    delete newBase.flags.dnd5e.advancementOrigin;
    newBase._stats = { ...newBase._stats, compendiumSource: uuid };
    newBase.system.uses.spent = primary.system.uses.spent ?? 0;
    newBase.flags[MODULE_ID] ??= {};
    newBase.flags[MODULE_ID].barbarianMergedItems = [primary.id];
    const parent = findItem(actor, "Compendium.dnd5e_classpack.classes-new.Item.G7wdU2tyYDn9b527");
    newBase._id = await migratedId(parent?.id ?? primary.id, uuid);
    const advancement = uuid === rage ? "9jifq5yodvjzempj" : "3aow14yyrlcnfulx";
    if (parent?.system.advancement?.has(advancement)) newBase.flags.dnd5e.advancementOrigin = `${parent.id}.${advancement}`;
    assertWriter();
    [base] = await actor.createEmbeddedDocuments("Item", [newBase], { keepId: true });
    if (!base) throw new Error(`无法创建基础职业特性 ${uuid}`);
    if (newBase.flags.dnd5e.advancementOrigin) {
      assertWriter();
      await parent.update({ [`system.advancement.${advancement}.value.added.${base.id}`]: uuid });
    }
  }
  await prepareBase(base, data, assertWriter);
  const counted = base.flags[MODULE_ID]?.barbarianMergedItems ?? [];
  if (!legacy.length) {
    if (counted.length) {
      assertWriter();
      await base.unsetFlag(MODULE_ID, "barbarianMergedItems");
    }
    return 0;
  }
  const pending = legacy.filter(item => !counted.includes(item.id));
  if (pending.length) {
    const changes = { [migrationFlag]: [...counted, ...pending.map(item => item.id)] };
    if (uuid === rage) {
      changes["system.uses.spent"] = pending.reduce((spent, item) => spent + (item.system.uses.spent ?? 0),
        base.system.uses.spent ?? 0);
    }
    assertWriter();
    await base.update(changes);
  }
  const favorites = favoritesUpdate(actor, legacy.map(item => ({
    entry: {
      oldPaidAction: item.system.activities.get(defaultAction)?.id ?? item.system.activities.contents[0]?.id,
      paidAction: base.system.activities.get(defaultAction)?.id ?? base.system.activities.contents[0]?.id ?? defaultAction
    }, destination: base.id, paid: item.id
  })));
  if (favorites) {
    assertWriter();
    await actor.update({ "system.favorites": favorites });
  }
  assertWriter();
  await actor.deleteEmbeddedDocuments("Item", legacy.map(item => item.id));
  assertWriter();
  await base.unsetFlag(MODULE_ID, "barbarianMergedItems");
  return legacy.length;
}

export async function migrateBarbarianFeatures(assertWriter) {
  const templates = new Map();
  const report = { merged: 0, deferred: [] };
  const template = async uuid => {
    if (!templates.has(uuid)) {
      const item = await fromUuid(uuid);
      if (!item) throw new Error(`找不到新版职业特性 ${uuid}`);
      templates.set(uuid, item.toObject(true));
    }
    return templates.get(uuid);
  };
  for (const actor of actorsForFeatureMigration()) {
    const legacy = actor.items.filter(variantOf);
    if (legacy.some(item => usesAsSource(actor, item, effect => effect.active))) {
      report.deferred.push({ uuid: actor.uuid, reason: "旧变体仍有生效中的效果" });
      continue;
    }
    if (legacy.some(item => !externallyAutomated(item) && item.system.activities.contents.some(activity => activity.id !== defaultAction))) {
      report.deferred.push({ uuid: actor.uuid, reason: "旧变体包含自定义行动" });
      continue;
    }
    const replacements = new Map();
    for (const item of legacy) replacements.set(item.id, await restoreFeature(actor, item, variantOf(item), template, assertWriter));
    for (const [uuid, spec] of features) {
      const item = findItem(actor, uuid);
      if (item) await updateFeature(item, spec, await template(uuid), assertWriter);
    }
    for (const item of actor.items.contents) {
      const changes = grantUpdates(item, replacements);
      if (Object.keys(changes).length) {
        assertWriter();
        await item.update(changes);
      }
    }
    for (const uuid of [rage, reckless]) report.merged += await merge(actor, uuid,
      legacy.filter(item => variantOf(item).base === uuid), template, assertWriter);
  }
  for (const item of game.items.contents) {
    const uuid = sources(item).find(uuid => features.has(uuid) || uuid === rage);
    if (features.has(uuid)) await updateFeature(item, features.get(uuid), await template(uuid), assertWriter);
    else if (uuid === rage) await prepareBase(item, await template(uuid), assertWriter);
    const changes = grantUpdates(item);
    if (Object.keys(changes).length) {
      assertWriter();
      await item.update(changes);
    }
  }
  return report;
}

export function registerBarbarianMigrationSetting() {
  for (const setting of [SETTING, STORM_SETTING]) {
    game.settings.register(MODULE_ID, setting, { scope: "world", config: false, type: Boolean, default: false });
  }
}

export function barbarianMigrationPending() {
  return [SETTING, STORM_SETTING].some(setting => !game.settings.get(MODULE_ID, setting));
}

let running = false;
export async function migrateBarbarianOnReady() {
  if (running || !game.user?.isGM || Number(game.release?.generation) !== 14
    || game.system?.id !== "dnd5e" || !/^6\.1\./.test(game.system.version)) return;
  const activeGM = () => game.users.activeGM ?? game.users.find(user => user.isGM && user.active);
  if (activeGM()?.id !== game.user.id || !barbarianMigrationPending()) return;
  const assertWriter = () => {
    if (activeGM()?.id !== game.user.id) throw new Error("Active GM changed during barbarian feature migration");
  };
  running = true;
  try {
    const report = {};
    for (const [setting, migrate] of [[SETTING, migrateBarbarianFeatures], [STORM_SETTING, migrateStormHeralds]]) {
      if (game.settings.get(MODULE_ID, setting)) continue;
      const result = report[setting] = await migrate(assertWriter);
      if (result.deferred.length) console.info("Classpack | 部分野蛮人特性等待迁移", result.deferred);
      else {
        assertWriter();
        await game.settings.set(MODULE_ID, setting, true);
      }
    }
    return report;
  } catch (error) {
    console.error("Classpack | Barbarian feature migration will retry on the next startup", error);
    return { error };
  } finally {
    running = false;
  }
}
