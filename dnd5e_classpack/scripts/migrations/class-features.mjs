import {MODULE_ID, log} from "../api/utils.mjs";
import {battleMasterUuid, superiorityPoolUuid, queueSuperiorityPool, legacySuperioritySpent} from "../api/superiority-dice.mjs";
import {actorsForFeatureMigration, canonical, favoritesUpdate, source, usesAsSource} from "./feature-variants.mjs";
import {moveTrait, removeLegacyGrants, traitMoves} from "./feature-traits.mjs";
import {equal} from "./patches.mjs";

const SETTING = "classFeatureGroupsMigration";
const oldActivity = "dnd5eactivity000";
const advancementPath = "system.advancement.";
const phb = "Compendium.dnd5e_classpack.class-abilityphb.Item.";
export const kiUuid = phb + "2N9lOBZ0UerzDM55";
export const openHandUuid = phb + "TW6ka5woO73clsGX";
const monkStrikeUuid = "Compendium.dnd5e_classpack.itempack.Item.4F88CDFD627BADD4";
export const flurryId = "JAOibfCQHHt4TPtL";
export const openHandActions = ["oY9fnLAvpFnPMzlu", "OGIFRy1GqUjy0p5D", "fA8C3DfWNfShzZi4"];
const openHandOnHit = "OpenHandOnHit001";
const groups = [
  {main: kiUuid, parent: "Compendium.dnd5e_classpack.classes-new.Item.JNX3agrVFrpJYqca", moves: [
    {old: "vLuoFN1x3tRWTPdm", actions: [flurryId]},
    {old: "wsvuM0qXEMnmo6bk", actions: ["utilityPaDeclNe1"]},
    {old: "gLPcfpXUf336nV4G", actions: ["utilitySOTWclNe2", "dIxlVXtFrdcfcpaf"]}
  ]},
  {main: openHandUuid, parent: "Compendium.dnd5e_classpack.subclass.Item.UdiF2PfBvmVstQ01", moves: openHandActions
    .map((id, index) => ({old: id, actions: [id], effect: ["iTCmdeXd7SYshlvb", null, "Vwfq1WoGEy0CZzhu"][index]}))}
];
const legacyDie = /(?:1?@scale\.battle-master\.superiority-die|@flags\.dnd5e_classpack\.superiorityDie)(?![.\w]|-\w)/g;
const sharedDie = "@scale.superiority-dice.superiority-die";
const formerLinks = new Map(groups.flatMap(group => group.moves.map(move => [move.old, {item: group.main, actions: move.actions}])));
const legacyLinks = new RegExp(`@UUID\\[Compendium\\.dnd5e_classpack\\.class-abilityphb\\.(?:Item\\.)?(${[...formerLinks.keys()].join("|")})\\](?:\\{([^}]*)\\})?`, "g");

function replaceLinks(value) {
  return value.replace(legacyLinks, (_link, id, label) => {
    const {item, actions} = formerLinks.get(id);
    const [first, second] = actions.map(activity => `@UUID[${item}.Activity.${activity}]`);
    if (second) return `${label || "飞檐走壁"}（${first}{疾走}或${second}{撤离}）`;
    return label === undefined ? first : `${first}{${label}}`;
  });
}

function migrateGrant(item, retired, updatedMoves = []) {
  const patch = {};
  for (const advancement of Object.values(item.toObject(true).system.advancement ?? {})) {
    if (advancement.type !== "ItemGrant") continue;
    const prefix = advancementPath + advancement._id;
    const entries = advancement.configuration.items;
    const items = entries.filter(entry => !retired.has(canonical(entry.uuid)));
    if (entries.length !== items.length) patch[prefix + ".configuration.items"] = items;
    for (const [id, uuid] of Object.entries(advancement.value?.added ?? {})) {
      if (!retired.has(canonical(uuid))) continue;
      patch[prefix + ".value.added.-=" + id] = null;
      const move = updatedMoves.find(move => move.paid === id);
      if (move) patch[prefix + ".value.added." + move.destination] = move.main;
    }
  }
  return patch;
}

function spellOrMacro(item) {
  const flags = item.flags ?? {};
  return flags.dae?.macro?.command || flags.itemacro?.macro?.command || flags["midi-qol"]?.onUseMacroName
    || flags.cat?.automation || flags.cat?.macros || flags["chris-premades"]?.info || flags["gambits-premades"]?.gpsUuid;
}

async function mergeMonkActivities(item, originals, group, template, assertWriter) {
  const current = item.toObject(true);
  const updates = {};
  const effects = [];
  for (const [index, move] of group.moves.entries()) {
    const original = originals[index]?.toObject(true);
    for (const id of move.actions) {
      const desired = template.system.activities[id];
      const existing = current.system.activities[id];
      if (existing) {
        if (desired.macroData?.command && !existing.macroData?.command) updates[`system.activities.${id}.macroData`] = desired.macroData;
        continue;
      }
      const activity = structuredClone(original?.system.activities[oldActivity] ?? desired);
      for (const field of ["_id", "name", "activation", "consumption", "effects", "sort"]) activity[field] = desired[field];
      if (group.main === kiUuid) activity.target = desired.target;
      activity.img ||= desired.img;
      if (desired.macroData?.command && !activity.macroData?.command) activity.macroData = desired.macroData;
      activity.description.value = replaceLinks(activity.description.value || original?.system.description.value || desired.description.value);
      if (id === flurryId) activity.midiProperties = {...activity.midiProperties, identifier: "flurry-of-blows"};
      updates["system.activities." + id] = activity;
    }
    if (move.effect && !item.effects.has(move.effect)) {
      const effect = structuredClone(template.effects.find(effect => effect._id === move.effect));
      delete effect._key;
      effects.push(effect);
    }
  }
  if (group.main === kiUuid && !current.system.uses.recovery.length) {
    updates["system.uses.recovery"] = template.system.uses.recovery;
  }
  const onUseMacro = template.flags["midi-qol"].onUseMacroName;
  const bindings = (current.flags["midi-qol"]?.onUseMacroName ?? "").split(",").filter(Boolean);
  if (!bindings.includes(onUseMacro)) updates["flags.midi-qol.onUseMacroName"] = [...bindings, onUseMacro].join(",");
  if (group.main === openHandUuid) {
    const macro = template.flags.dae.macro;
    const currentCommand = current.flags.dae?.macro?.command;
    if (!currentCommand) updates["flags.dae.macro"] = macro;
    if ((!currentCommand || currentCommand === macro.command) && !item.effects.has(openHandOnHit)) {
      const {_key, ...effect} = template.effects.find(effect => effect._id === openHandOnHit);
      effects.push(effect);
    }
  }
  if (effects.length) {
    assertWriter();
    await item.createEmbeddedDocuments("ActiveEffect", effects, {keepId: true});
  }
  if (Object.keys(updates).length) {
    assertWriter();
    await item.update(updates);
  }
}

function compatibleVariant(item, move, template) {
  if (spellOrMacro(item) || usesAsSource(item.actor, item)) return false;
  const data = item.toObject(true);
  const activities = Object.values(data.system.activities);
  if (activities.length !== 1 || activities[0]._id !== oldActivity
    || activities[0].type !== template.system.activities[move.actions[0]].type || data.system.uses.max) return false;
  if (!move.effect) return data.effects.length === 0;
  const [effect] = data.effects;
  return data.effects.length === 1 && effect._id === move.effect && !effect.disabled && !effect.system.changes.length;
}

async function mergeMonk(actor, group, template, assertWriter, report) {
  const children = actor.items.contents;
  const main = children.filter(item => source(item) === group.main);
  const variants = group.moves.map(move => children.filter(item => source(item) === phb + move.old));
  if (!main.length && variants.every(items => !items.length)) return;
  if (main.length !== 1 || variants.some((items, index) => items.length > 1
    || (items.length && !compatibleVariant(items[0], group.moves[index], template)))) {
    report.skipped.push({uuid: actor.uuid, reason: "主物品缺失、存在重复副本，或旧选项已自定义／被效应引用"});
    return;
  }
  const [item] = main;
  const old = variants.map(items => items[0]);
  await mergeMonkActivities(item, old, group, template, assertWriter);
  const moves = old.flatMap((variant, index) => variant ? [{main: group.main, destination: item.id, paid: variant.id,
    entry: {paidAction: group.moves[index].actions[0]}}] : []);
  const sources = new Set(group.moves.map(move => phb + move.old));
  for (const parent of children.filter(item => source(item) === group.parent)) {
    const patch = migrateGrant(parent, sources, moves);
    if (Object.keys(patch).length) {
      assertWriter();
      await parent.update(patch);
    }
  }
  const favorites = favoritesUpdate(actor, moves);
  if (favorites) {
    assertWriter();
    await actor.update({"system.favorites": favorites});
  }
  if (moves.length) {
    assertWriter();
    await actor.deleteEmbeddedDocuments("Item", moves.map(move => move.paid));
    report.removed += moves.length;
  }
}

function remapDie(value) {
  if (typeof value === "string") return value.replaceAll(legacyDie, sharedDie);
  if (Array.isArray(value)) return value.map(remapDie);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, value]) => [key, remapDie(value)]));
  return value;
}

async function updateReferences(item, assertWriter) {
  const uuid = source(item);
  if (!uuid?.startsWith("Compendium.dnd5e_classpack.")) return;
  const data = item.toObject(true);
  const updates = {};
  if (uuid === monkStrikeUuid && data.system.identifier === "unarmed-strike-monk") updates["system.identifier"] = "unarmed-strike";
  const updateDescription = (description, path) => {
    for (const field of ["value", "chat"]) {
      const text = description?.[field];
      if (!text) continue;
      const updated = replaceLinks(text);
      if (updated !== text) updates[path + field] = updated;
    }
  };
  updateDescription(data.system.description, "system.description.");
  if (uuid === battleMasterUuid) Object.assign(updates, migrateGrant(item, new Set([superiorityPoolUuid])));
  const effects = [];
  const activities = Object.values(data.system.activities ?? {});
  for (const activity of activities) updateDescription(activity.description, `system.activities.${activity._id}.description.`);
  const isManeuver = uuid === superiorityPoolUuid || activities.some(activity => activity.consumption?.targets?.some(target => target.type === "itemUses"
    && ["feat:superiority-dice", superiorityPoolUuid].includes(canonical(target.target))));
  if (isManeuver) {
    for (const old of activities) {
      const updated = remapDie(old);
      for (const target of updated.consumption?.targets ?? []) {
        if (target.type === "itemUses" && canonical(target.target) === superiorityPoolUuid) target.target = "feat:superiority-dice";
      }
      if (!equal(updated, old)) updates["system.activities." + old._id] = updated;
    }
    for (const effect of data.effects) {
      const changes = remapDie(effect.system.changes);
      if (!equal(changes, effect.system.changes)) effects.push({_id: effect._id, "system.changes": changes});
    }
  }
  if (Object.keys(updates).length) {
    assertWriter();
    await item.update(updates);
  }
  if (effects.length) {
    assertWriter();
    await item.updateEmbeddedDocuments("ActiveEffect", effects);
  }
}

export function registerClassFeatureMigrationSetting() {
  game.settings.register(MODULE_ID, SETTING, {name: "职业特性迁移", scope: "world", config: false, type: Object, default: {}});
}

export function classFeatureMigrationPending() {
  return !game.settings.get(MODULE_ID, SETTING)?.complete;
}

let running = false;
export async function migrateClassFeaturesOnReady() {
  const activeGM = () => game.users.activeGM ?? game.users.find(user => user.isGM && user.active);
  if (!game.user?.isGM || game.release?.generation !== 14 || game.system.id !== "dnd5e" || !/^6\.1\./.test(game.system.version)
    || activeGM()?.id !== game.user.id || running || !classFeatureMigrationPending()) return;
  const assertWriter = () => {
    if (activeGM()?.id !== game.user.id) throw new Error("当前 active GM 已改变");
  };
  const report = {traits: 0, removed: 0, skipped: []};
  running = true;
  try {
    const state = structuredClone(game.settings.get(MODULE_ID, SETTING) ?? {});
    const actors = actorsForFeatureMigration();
    if (!state.syntheticSpent) {
      // Capture token deltas before their base actors change. Persist only until this migration finishes.
      state.syntheticSpent = Object.fromEntries(actors.filter(actor => actor.isToken).flatMap(actor => {
        const spent = legacySuperioritySpent(actor);
        return spent === undefined ? [] : [[actor.uuid, spent]];
      }));
      assertWriter();
      await game.settings.set(MODULE_ID, SETTING, state);
    }
    const available = new Set([...actors.flatMap(actor => actor.items.contents), ...game.items.contents].map(source));
    const templates = new Map();
    for (const uuid of [...groups.map(group => group.main), ...traitMoves.map(spec => spec.uuid)]) {
      const group = groups.find(group => group.main === uuid);
      if (available.has(uuid) || group?.moves.some(move => available.has(phb + move.old))) {
        const template = await fromUuid(uuid);
        if (!template) throw new Error("找不到新版特性：" + uuid);
        templates.set(uuid, template.toObject(true));
      }
    }

    async function processActorFeatures(actor) {
      for (const group of groups) if (templates.has(group.main)) await mergeMonk(actor, group, templates.get(group.main), assertWriter, report);
      const migrated = [];
      for (const spec of traitMoves) {
        const copies = actor.items.contents.filter(item => source(item) === spec.uuid);
        if (copies.length > 1) report.skipped.push({uuid: actor.uuid, reason: "同一来源有多份特质"});
        if (copies.length === 1 && await moveTrait(copies[0], spec, templates.get(spec.uuid), assertWriter, report)) migrated.push(spec);
      }
      for (const item of actor.items.contents) {
        await removeLegacyGrants(item, migrated, assertWriter);
        await updateReferences(item, assertWriter);
      }
    }

    async function processActorPool(actor) {
      const skipped = await queueSuperiorityPool(actor, assertWriter, state.syntheticSpent[actor.uuid]);
      if (skipped) {
        report.skipped.push({uuid: actor.uuid, reason: skipped});
        return;
      }
      if (Object.hasOwn(state.syntheticSpent, actor.uuid)) {
        delete state.syntheticSpent[actor.uuid];
        assertWriter();
        await game.settings.set(MODULE_ID, SETTING, state);
      }
    }

    // Read token-specific item and favorite overrides before deleting variants from their base actor.
    for (const actor of actors) await processActorFeatures(actor);
    for (const actor of actors.filter(actor => !actor.isToken)) await processActorPool(actor);
    for (const actor of actorsForFeatureMigration().filter(actor => actor.isToken)) await processActorPool(actor);
    for (const item of game.items.contents) {
      const uuid = source(item);
      const spec = traitMoves.find(spec => spec.uuid === uuid);
      if (spec) await moveTrait(item, spec, templates.get(uuid), assertWriter, report);
      const group = groups.find(group => group.main === uuid || group.parent === uuid);
      if (group && group.main === uuid) await mergeMonkActivities(item, [], group, templates.get(uuid), assertWriter);
      if (group && group.parent === uuid) {
        const changes = migrateGrant(item, new Set(group.moves.map(move => phb + move.old)));
        if (Object.keys(changes).length) {
          assertWriter();
          await item.update(changes);
        }
      }
      await removeLegacyGrants(item, traitMoves, assertWriter);
      await updateReferences(item, assertWriter);
    }
    if (!report.skipped.length) {
      assertWriter();
      await game.settings.set(MODULE_ID, SETTING, {complete: true});
    }
    log(report.skipped.length ? "warn" : "info", "职业特性迁移", report);
    return report;
  } catch (error) {
    log("error", "职业特性迁移中止，下次启动会重试", report, error);
    return {...report, error};
  } finally { running = false; }
}
