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

const fontOfMagicUuid = phb + "NOMp4AVrFi5GaTCb";
const legacySorceryPointsUuid = phb + "Q3AW3csi2dBTMvPm";
const elementalAffinityUuid = phb + "U5Qd4JBsnqhBC4Vv";
const fontOfMagicTarget = "feat:font-of-magic";
const legacyAffinitySelector = `const points = actor.items.find(item => item.system.identifier === "sorcery-points"
  || item._stats?.compendiumSource?.endsWith(".Q3AW3csi2dBTMvPm"));`;
const affinitySelector = 'const points = actor.identifiedItems.get("feat:font-of-magic")?.first();';

export async function mergeSorceryPoints(actor, getTemplate, assertWriter) {
  const items = actor.items.contents;
  const features = items.filter(item => item.type === "feat");
  const fonts = features.filter(item => item.system.identifier === "font-of-magic");
  const classpackFonts = fonts.filter(item => source(item) === fontOfMagicUuid);
  const otherFonts = fonts.filter(item => source(item) !== fontOfMagicUuid);
  const [classpackFont] = classpackFonts;
  const [otherFont] = otherFonts;
  const isCprFont = source(otherFont ?? {})?.startsWith("Compendium.chris-premades.")
    || otherFont?.flags.cat?.automation?.source === "chris-premades";
  const oldPools = features.filter(item => item.system.identifier === "sorcery-points" && item.system.source?.rules !== "2024"
    && (source(item) === legacySorceryPointsUuid || item.id === "Q3AW3csi2dBTMvPm"));
  if (!oldPools.length && !classpackFont && !isCprFont) return;
  if (fonts.some(item => item.system.source?.rules === "2024") || oldPools.length > 1
    || classpackFonts.length > 1 || otherFonts.length > 1 || (classpackFont && otherFont && !isCprFont)) {
    throw new Error("发现多份术法点资源，需要先确认要保留的魔力泉涌。");
  }
  const [oldPool] = oldPools;
  const retired = [oldPool, otherFont && classpackFont].filter(Boolean);
  if (retired.some(item => item.effects.size || spellOrMacro(item) || usesAsSource(actor, item)
    || Object.keys(item.toObject(true).system.advancement ?? {}).length)) {
    throw new Error("旧术法点或重复的魔力泉涌含自定义自动化或效应，需要手动合并。");
  }
  if (oldPool?.system.activities.size) throw new Error("旧术法点含自定义行动，需要手动合并。");
  let template;
  if (!fonts.length || (classpackFont && otherFont)) {
    template = await getTemplate();
    if (!template) throw new Error("找不到 Classpack 的魔力泉涌。");
  }
  if (classpackFont && otherFont && !equal(classpackFont.toObject(true).system.activities, template.system.activities)) {
    throw new Error("两份魔力泉涌包含不同的自定义行动，需要手动合并。");
  }

  let pool = otherFont ?? classpackFont;
  if (!pool) {
    const {_id, _key, ...data} = structuredClone(template);
    data._stats.compendiumSource = fontOfMagicUuid;
    data.flags.dnd5e ??= {};
    data.flags.dnd5e.sourceId = fontOfMagicUuid;
    assertWriter();
    [pool] = await actor.createEmbeddedDocuments("Item", [data]);
    if (!pool) throw new Error("无法创建魔力泉涌。");
  }

  const retiredIds = new Set(retired.map(item => item.id));
  const retiredSources = new Set([legacySorceryPointsUuid]);
  if (retired.includes(classpackFont)) retiredSources.add(fontOfMagicUuid);
  const uses = pool.toObject(true).system.uses;
  const oldUses = oldPool?.toObject(true).system.uses;
  const spent = Math.max(uses.spent ?? 0, ...retired.map(item => {
    const uses = item.toObject(true).system.uses;
    return uses.max ? uses.spent ?? 0 : 0;
  }));
  const poolPatch = {_id: pool.id};
  if (oldPool || classpackFont) {
    if (!uses.max) poolPatch["system.uses.max"] = oldUses?.max || "@classes.sorcerer.levels";
    if (!uses.recovery.length) poolPatch["system.uses.recovery"] = [{period: "lr", type: "recoverAll"}];
  }
  if (spent !== (uses.spent ?? 0)) poolPatch["system.uses.spent"] = spent;
  const previousGrant = [classpackFont, oldPool].find(item => item?.flags.dnd5e?.advancementOrigin);
  if (previousGrant && !pool.flags.dnd5e?.advancementOrigin) {
    const {advancementOrigin, advancementRoot} = previousGrant.flags.dnd5e;
    poolPatch["flags.dnd5e.advancementOrigin"] = advancementOrigin;
    if (advancementRoot) poolPatch["flags.dnd5e.advancementRoot"] = advancementRoot;
  }

  const updates = [poolPatch];
  for (const item of items) {
    if (retiredIds.has(item.id)) continue;
    const original = item.toObject(true);
    const patch = item === pool ? poolPatch : {_id: item.id};
    for (const activity of Object.values(original.system.activities ?? {})) {
      const targets = activity.consumption?.targets;
      if (!targets?.some(isRetiredCost)) continue;
      patch[`system.activities.${activity._id}.consumption.targets`] = targets.map(target =>
        isRetiredCost(target) ? {...target, target: fontOfMagicTarget} : target);
    }
    if (item.type === "class" && item.system.identifier === "sorcerer") {
      for (const advancement of Object.values(original.system.advancement ?? {})) {
        if (advancement.type !== "ItemGrant") continue;
        const prefix = advancementPath + advancement._id;
        const entries = advancement.configuration.items;
        const legacyGrant = entries.find(entry => canonical(entry.uuid) === legacySorceryPointsUuid);
        if (legacyGrant) {
          const remaining = entries.filter(entry => canonical(entry.uuid) !== legacySorceryPointsUuid);
          if (!remaining.some(entry => canonical(entry.uuid) === fontOfMagicUuid)) {
            remaining.push({...legacyGrant, uuid: fontOfMagicUuid});
          }
          patch[prefix + ".configuration.items"] = remaining;
        }
        const added = advancement.value?.added ?? {};
        for (const [id, uuid] of Object.entries(added)) {
          if (id === pool.id || (!retiredIds.has(id) && canonical(uuid) !== legacySorceryPointsUuid)) continue;
          patch[prefix + ".value.added.-=" + id] = null;
          if (!added[pool.id]) patch[prefix + ".value.added." + pool.id] = source(pool) ?? fontOfMagicUuid;
        }
      }
    }
    if (source(item) === elementalAffinityUuid) {
      const command = original.flags?.dae?.macro?.command;
      if (command?.includes(legacyAffinitySelector)) {
        patch["flags.dae.macro.command"] = command.replace(legacyAffinitySelector, affinitySelector);
      }
    }
    if (patch !== poolPatch && Object.keys(patch).length > 1) updates.push(patch);
  }

  const patches = updates.filter(patch => Object.keys(patch).length > 1);
  if (patches.length) {
    assertWriter();
    const saved = await actor.updateEmbeddedDocuments("Item", patches);
    if (saved.length !== patches.length) throw new Error("术法点消耗引用未完整保存。");
  }
  if (retired.length) {
    const favorites = favoritesUpdate(actor, retired.map(item => ({
      paid: item.id, destination: pool.id, entry: {paidAction: pool.system.activities.contents[0]?.id}
    })));
    if (favorites) {
      assertWriter();
      await actor.update({"system.favorites": favorites});
    }
    assertWriter();
    await actor.deleteEmbeddedDocuments("Item", [...retiredIds]);
  }

  function isRetiredCost(target) {
    return target.type === "itemUses" && (retiredSources.has(canonical(target.target)) || retiredIds.has(target.target));
  }
}

export async function migrateSorceryPointsOnReady() {
  if (game.users.activeGM?.id !== game.user.id || game.release?.generation !== 14
    || game.system.id !== "dnd5e" || !/^6\.1\./.test(game.system.version)) return;
  const assertWriter = () => {
    if (game.users.activeGM?.id !== game.user.id) throw new Error("当前 active GM 已改变");
  };
  let template;
  const getTemplate = () => template ??= fromUuid(fontOfMagicUuid).then(item => item?.toObject(true));
  for (const actor of actorsForFeatureMigration()) {
    if (game.users.activeGM?.id !== game.user.id) return;
    if (!actor.items.some(item => item.type === "feat"
      && ["sorcery-points", "font-of-magic"].includes(item.system.identifier))) continue;
    try {
      await mergeSorceryPoints(actor, getTemplate, assertWriter);
    } catch (error) {
      log("warn", `术法点迁移失败（${actor.name}）`, error);
    }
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
