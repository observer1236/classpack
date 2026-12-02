import {equal} from "../migrations/patches.mjs";
import {source} from "../migrations/feature-variants.mjs";
import {MODULE_ID, log} from "./utils.mjs";

const feature = "Compendium.dnd5e_classpack.class-abilityphb.Item.";
export const superiorityPoolUuid = feature + "etA1oLtnnD27jna2";
export const battleMasterUuid = "Compendium.dnd5e_classpack.subclass.Item.NOdNl8paEppqJs02";
export const superioritySources = new Map([
  [feature + "SU3RYIYcwg1MmRGV", "combat-superiority"],
  ["Compendium.dnd5e_classpack.feats-all.Item.TwtHsbSo6b7vZAwB", "martial-adept"],
  ["Compendium.dnd5e_classpack.extra-ability.Item.XDsHOwUjo6dJSK4b", "fighting-style-superior-technique"],
  [superiorityPoolUuid, "superiority-dice"]
]);
const bonusSources = new Map([...superioritySources]
  .filter(([, identifier]) => ["martial-adept", "fighting-style-superior-technique"].includes(identifier))
  .map(([uuid, identifier]) => [identifier, uuid]));
const bonusAdvancementId = "SuperiorityAdd01";
const bonusEffectId = "SuperiorityPlus1";
const tracked = new Set([...superioritySources.values(), "battle-master", "fighter"]);
const recovery = [{period: "sr", type: "recoverAll"}, {period: "lr", type: "recoverAll"}];
const jobs = new WeakMap();
const poolDieId = "SuperiorityDie01";
const cprDieEffectId = "ClasspackCPRDie1";
const standaloneDie = {number: 1, faces: 6, modifiers: []};

function identifier(item) {
  return superioritySources.get(source(item)) ?? item.system?.identifier;
}

function isClasspackManeuver(item) {
  return item.type === "feat" && item.system.type?.subtype === "maneuver"
    && source(item)?.startsWith(`Compendium.${MODULE_ID}.`);
}

function needsSharedPool(item) {
  const uuid = source(item);
  return superioritySources.has(uuid) || uuid === battleMasterUuid || isClasspackManeuver(item);
}

const spentUses = item => Number(item.toObject(true).system.uses.spent ?? 0);

export function legacySuperioritySpent(actor) {
  const items = actor.items.contents;
  if (!items.some(needsSharedPool)) return;
  return items.filter(item => item.type === "feat" && item.system.source?.rules !== "2024"
    && (identifier(item) === "superiority-dice" || bonusSources.has(identifier(item))))
    .reduce((total, item) => total + spentUses(item), 0);
}

function cprPoolEffect(effect) {
  return effect.flags?.cat?.identifier === "martial-adept-pool";
}

function cprCapacityEffect(effect) {
  if (!cprPoolEffect(effect) || effect.system.changes.length !== 1) return false;
  const [change] = effect.system.changes;
  return change.key === "system.uses.max" && /^\{\}\s*\+\s*\d+$/.test(change.value);
}

async function ensureBonusUpgrade(pool, feature, applied, assertWriter) {
  const path = `system.advancement.${bonusAdvancementId}`;
  const data = feature.toObject(true);
  const previous = data.system.advancement?.[bonusAdvancementId];
  let advancement = previous;
  let effect = data.effects.find(effect => effect._id === bonusEffectId);
  if (!effect || !advancement) {
    const template = (await fromUuid(bonusSources.get(identifier(feature)))).toObject(true);
    if (!effect) {
      const {_key, ...copy} = template.effects.find(effect => effect._id === bonusEffectId);
      assertWriter();
      await feature.createEmbeddedDocuments("ActiveEffect", [copy], {keepId: true, classpackSuperiority: true});
      effect = copy;
    }
    advancement ??= template.system.advancement[bonusAdvancementId];
  }

  if (!applied) {
    // A standalone feat can finish its upgrade before the pool has been created.
    // Attach the same enchantment and record it in the native advancement's value.
    const {_id, _key, ...copy} = effect;
    copy.flags.dnd5e = {advancementOrigin: `${feature.id}.${bonusAdvancementId}`, sourceId: `${feature.uuid}.ActiveEffect.${bonusEffectId}`};
    copy.system.origin = {item: feature.uuid};
    copy.transfer = true;
    assertWriter();
    [applied] = await pool.createEmbeddedDocuments("ActiveEffect", [copy], {classpackSuperiority: true});
  }

  const modified = advancement.value.modified ?? [];
  const entry = modified.find(record => record.item === pool.id && record.change === bonusEffectId);
  if (entry?.effect !== applied.id) {
    advancement = {...advancement, value: {modified: [
      ...modified.filter(record => record !== entry), {change: bonusEffectId, effect: applied.id, item: pool.id, riders: []}
    ]}};
  }
  if (!equal(advancement, previous)) {
    assertWriter();
    await feature.update({[path]: advancement}, {classpackSuperiority: true});
  }
  return applied.id;
}

async function syncBonusUpgrades(pool, sources, assertWriter) {
  const owners = new Map();
  for (const item of sources) if (!owners.has(identifier(item))) owners.set(identifier(item), item);
  const effects = pool.effects.contents;
  const native = effects.filter(effect => effect.flags?.[MODULE_ID]?.superiorityBonus);
  const kept = new Set();
  for (const feature of owners.values()) {
    const origin = `${feature.id}.${bonusAdvancementId}`;
    const applied = native.find(effect => effect.flags?.dnd5e?.advancementOrigin === origin);
    kept.add(await ensureBonusUpgrade(pool, feature, applied, assertWriter));
  }
  const obsolete = [...native.filter(effect => !kept.has(effect.id)), ...effects.filter(cprCapacityEffect)];
  if (obsolete.length) {
    assertWriter();
    await pool.deleteEmbeddedDocuments("ActiveEffect", obsolete.map(effect => effect.id), {classpackSuperiority: true});
  }
}

function superiorityCapacity(battleMaster, nativeScale) {
  if (!battleMaster) return "0";
  return nativeScale ? "@scale.battle-master.superiority-dice-count"
    : "4 + clamp(floor((@classes.fighter.levels + 1) / 8), 0, 2)";
}

function poolDie(actor, battleMaster, defaultDie) {
  if (!battleMaster) return defaultDie;
  const scales = actor.system.scale?.["battle-master"];
  const die = scales?.["superiority-die"] ?? scales?.["combat-superiority-die"];
  if (!die?.faces) return;
  return {number: die.number ?? 1, faces: die.faces, modifiers: [...(die.modifiers ?? [])]};
}

async function getPoolTemplate() {
  return (await fromUuid(superiorityPoolUuid)).toObject(true);
}

async function preparePoolUpdates(actor, pool, battleMaster, template, patch) {
  const system = pool.toObject(true).system;
  const advancement = system.advancement ?? {};
  const existing = Object.values(advancement).find(entry => entry.type === "ScaleValue"
    && entry.configuration.identifier === "superiority-die");
  const base = existing ?? (template ?? await getPoolTemplate()).system.advancement[poolDieId];
  let die = poolDie(actor, battleMaster, standaloneDie);
  if (!die) {
    // Older imports can still own Combat Superiority without a subclass advancement on the actor.
    const subclass = await fromUuid(battleMasterUuid);
    const level = Math.max(3, actor.classes?.fighter?.system.levels ?? 0);
    const fallback = subclass.advancement.byType.ScaleValue
      .find(entry => entry.identifier === "superiority-die").valueForLevel(level);
    die = {number: fallback.number ?? 1, faces: fallback.faces, modifiers: [...fallback.modifiers]};
  }
  const configured = {...base, configuration: {...base.configuration, scale: {0: die}}};
  if (!equal(configured, existing)) patch[`system.advancement.${base._id}`] = configured;

  const activity = system.activities.dnd5eactivity000;
  if (source(pool) === superiorityPoolUuid && activity && !activity.flags?.cat?.genericConfig?.["chris-premades"]?.attackRider?.ownsTag) {
    const binding = (template ?? await getPoolTemplate()).system.activities.dnd5eactivity000.flags.cat;
    const {macros = {}, genericConfig = {}} = activity.flags?.cat ?? {};
    const roll = (macros.roll ?? []).filter(macro => macro.identifier !== "attackRider" || macro.source !== "chris-premades");
    const cpr = {...genericConfig["chris-premades"], ...binding.genericConfig["chris-premades"]};
    patch[`system.activities.${activity._id}.flags.cat.macros.roll`] = [...roll, ...binding.macros.roll];
    patch[`system.activities.${activity._id}.flags.cat.genericConfig.chris-premades`] = cpr;
  }
}

export async function syncSuperiorityPool(actor, assertWriter, preservedSpent) {
  const items = actor.items.contents;
  if (!items.some(needsSharedPool)) return;
  const pools = items.filter(item => item.type === "feat" && identifier(item) === "superiority-dice");
  if (pools.length > 1 || pools.some(pool => pool.system.source?.rules === "2024")) {
    return "角色有多份卓越骰资源，或持有 2024 版同名资源";
  }
  const sources = items.filter(item => item.type === "feat" && bonusSources.has(identifier(item))
    && item.system.source?.rules !== "2024");
  const subclass = items.find(item => item.type === "subclass" && identifier(item) === "battle-master"
    && item.system.source?.rules !== "2024");
  let [pool] = pools;
  const hasBattleMaster = Boolean(subclass || items.some(item => identifier(item) === "combat-superiority"
    && item.system.source?.rules !== "2024"));
  const battleMaster = hasBattleMaster || Boolean(pool && !pool.flags?.[MODULE_ID]?.sharedSuperiority && !sources.length);
  const nativeScale = Object.values(subclass?.toObject(true).system.advancement ?? {})
    .some(advancement => advancement.type === "ScaleValue" && advancement.configuration.identifier === "superiority-dice-count");
  if (!battleMaster && !sources.length && !pool) return;
  let template;
  if (!pool) {
    template = await getPoolTemplate();
    const data = structuredClone(template);
    const die = poolDie(actor, battleMaster, standaloneDie);
    if (die) data.system.advancement[poolDieId].configuration.scale[0] = die;
    delete data._id;
    data._stats.compendiumSource = superiorityPoolUuid;
    data.flags.dnd5e ??= {};
    data.flags.dnd5e.sourceId = superiorityPoolUuid;
    data.flags[MODULE_ID] = {...data.flags[MODULE_ID], sharedSuperiority: true};
    data.system.uses.max = superiorityCapacity(battleMaster, nativeScale);
    assertWriter();
    [pool] = await actor.createEmbeddedDocuments("Item", [data], {classpackSuperiority: true});
  }

  const current = pool.toObject(true).system.uses;
  const updates = sources.flatMap(item => {
    const {max, spent, recovery} = item.toObject(true).system.uses;
    if (!max && !spent && !recovery.length) return [];
    return [{_id: item.id, "system.uses.max": "", "system.uses.spent": 0, "system.uses.recovery": []}];
  });
  // Clear the old counters in the same embedded-document batch that adds them to the pool.
  const spent = preservedSpent ?? Number(current.spent ?? 0) + sources.reduce((sum, item) => sum + spentUses(item), 0);
  const max = superiorityCapacity(battleMaster, nativeScale);
  const poolUpdate = {_id: pool.id};
  if (hasBattleMaster && source(pool) === superiorityPoolUuid && !pool.flags?.[MODULE_ID]?.sharedSuperiority) {
    poolUpdate[`flags.${MODULE_ID}.sharedSuperiority`] = true;
  }
  if (current.max !== max) poolUpdate["system.uses.max"] = max;
  if (Number(current.spent ?? 0) !== spent) poolUpdate["system.uses.spent"] = spent;
  if (!equal(current.recovery, recovery)) poolUpdate["system.uses.recovery"] = recovery;
  await preparePoolUpdates(actor, pool, battleMaster, template, poolUpdate);
  if (Object.keys(poolUpdate).length > 1) updates.push(poolUpdate);
  if (updates.length) {
    assertWriter();
    await actor.updateEmbeddedDocuments("Item", updates, {classpackSuperiority: true});
  }
  await syncBonusUpgrades(pool, sources, assertWriter);
  if (!pool.effects.has(cprDieEffectId)) {
    const { _key, ...effect } = (template ?? await getPoolTemplate()).effects.find(effect => effect._id === cprDieEffectId);
    assertWriter();
    await pool.createEmbeddedDocuments("ActiveEffect", [effect], {keepId: true, classpackSuperiority: true});
  }
}

export function queueSuperiorityPool(actor, assertWriter, preservedSpent) {
  const job = (jobs.get(actor) ?? Promise.resolve()).catch(() => {}).then(() => syncSuperiorityPool(actor, assertWriter, preservedSpent));
  jobs.set(actor, job);
  return job.finally(() => { if (jobs.get(actor) === job) jobs.delete(actor); });
}

export function registerSuperiorityPool() {
  const activeGM = () => game.users.activeGM?.id === game.user.id;
  function schedule(actor) {
    void queueSuperiorityPool(actor, () => {
      if (!activeGM()) throw new Error("当前 active GM 已改变");
    }).then(skipped => { if (skipped) log("warn", "卓越骰资源暂未合并", actor.uuid, skipped); })
      .catch(error => log("warn", "卓越骰资源同步失败", actor.uuid, error));
  }
  function changed(item, options) {
    if (!item.actor || (!tracked.has(identifier(item)) && !isClasspackManeuver(item))
      || options.classpackSuperiority || !activeGM()) return;
    schedule(item.actor);
  }
  Hooks.on("createActor", actor => { if (activeGM()) schedule(actor); });
  Hooks.on("createItem", changed);
  Hooks.on("deleteItem", changed);
  Hooks.on("updateItem", (item, changes, options) => {
    if (changes.system?.levels !== undefined || changes.system?.advancement || changes.system?.uses?.max !== undefined
      || changes.flags?.cat || (changes.effects && identifier(item) === "superiority-dice")) changed(item, options);
  });
  function changedEffect(effect, options) {
    if (options.classpackSuperiority || !activeGM()) return;
    const item = effect.parent;
    if (item?.documentName === "Item" && identifier(item) === "superiority-dice"
      && (cprPoolEffect(effect) || effect.flags?.[MODULE_ID]?.superiorityBonus)) return changed(item, options);
    if (effect.system.changes.some(change => change.key.startsWith("system.scale.battle-master."))) {
      const actor = effect.parent?.documentName === "Actor" ? effect.parent : effect.parent?.actor;
      if (actor) schedule(actor);
    }
  }
  Hooks.on("createActiveEffect", changedEffect);
  Hooks.on("deleteActiveEffect", changedEffect);
  Hooks.on("updateActiveEffect", (effect, _changes, options) => changedEffect(effect, options));
}
