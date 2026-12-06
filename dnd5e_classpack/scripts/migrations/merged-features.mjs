import {equal, referenceUpdates} from "./patches.mjs";
import {actorsForFeatureMigration, canonical, migratedId, source} from "./feature-variants.mjs";
import {kenseiGroups, migrateKenseiAdvancements} from "./kensei.mjs";

const MODULE = "dnd5e_classpack";
const SETTING = "mergedFeatureActivitiesMigrated";
const KENSEI_SETTING = "kenseiActivitiesMigrated";
const ASTRAL_ARMS_SETTING = "astralArmsActivitiesMigrated";
const UNWAVERING_MARK_SETTING = "unwaveringMarkActivitiesMigrated";
const DEFAULT = "dnd5eactivity000";
const SECOND = "dnd5eactivity100";
const phb = "Compendium.dnd5e_classpack.class-abilityphb.Item.";
const expanded = "Compendium.dnd5e_classpack.extra-ability.Item.";
const subclass = "Compendium.dnd5e_classpack.subclass.Item.";
const scale = "starryFormScale0";
const unwaveringMarkGroup = {
  pack: expanded, main: "LqBlv1BYu1IQVkgj", owner: "NOdNl8paEppqJs07", level: 3,
  variants: {g3kghdNQIYypDRIG: DEFAULT}, variantBaseOnly: true
};
const astralArms = "Qctmiuim4M9SfU1E";
const astralArmsAttack = "rhC5PiTqnzPHvDo8";
const astralArmsEffect = "6FVRjD5up1T80SJ5";
const astralVisage = "vimr3VI7xsnK1ydv";
const astralVisageEffect = "x8KUn9QtAhrUt90L";
const astralVisageSight = "token.detectionModes.devilsSight.range";
const astralAwakening = "V0GUfk7uwMz5sWiM";
const astralAwakeningEffect = "uccizkzfb6kIK7L1";
const astralBarrage = "astralBarrage000";
const astralEndingStatuses = ["incapacitated", "dead", "unconscious", "paralyzed", "petrified", "stunned"];
const astralArmsGroups = [{
  pack: expanded, main: astralArms, owner: "UdiF2PfBvmVstQ09", level: 3,
  mainActivities: {[SECOND]: DEFAULT},
  variants: {[astralArmsAttack]: "astralArmsAtk000"},
  variantActivities: {[astralArmsAttack]: {[DEFAULT]: "astralArmsAtk000", [SECOND]: "astralArmsAtk010"}}
}, {
  pack: expanded, main: "lG7lOXsvmj7RXhkk", owner: "UdiF2PfBvmVstQ09", level: 11,
  variants: {netuqZjIWaWRbWpJ: "astralDeflect000", K9VJGTVBvQ5PiwIW: "astralPower00000"}
}];
const groups = [
  {pack: phb, main: "0rjI9c9iLX50a2CN", owner: "UdiF2PfBvmVstQ01", level: 17, mainActivities: {[SECOND]: DEFAULT},
    variants: {uUIQb5UtAyYzbujL: "uUIQb5UtAyYzbujL"}},
  {pack: expanded, main: "YMjgmId32dyhNhY3", owner: "0nEK2U1jS5PETo05", level: 2,
    variants: {"3c678QuDLdblTLXm": "8SUE3D53lAgd7Fk7", qCQtq2qCdWT5wduu: "WTFzEKfRqH6RWshG", aiNtDThsxYEkpNr9: "Y1FRFgG6lyNjdP0R", oUEbHQuLJ2JZjAS5: null}},
  {pack: expanded, main: "dpOHLoQUpFbxl3Nj", owner: "uG6ifUuQoAoUOJ14", level: 3,
    variants: {"6dDa7y9Lgjt96Zf6": "6dDa7y9Lgjt96Zf6"}},
  {pack: expanded, main: "ZnFAn3aIHwhiCC09", owner: "POZt54TrGZBN4htN", level: 3,
    variants: {JMphzPi5BvfWMv38: "JMphzPi5BvfWMv38"}, activityCounters: {JMphzPi5BvfWMv38: "JMphzPi5BvfWMv38"}},
  {pack: expanded, main: "VDcmX8LlO92IGktH", owner: "POZt54TrGZBN4htN", level: 3,
    mainActivities: {[DEFAULT]: "breath-cone-ki", [SECOND]: "breath-cone-ki"},
    variants: {"48ZsVMmLPu4dZvJb": "48ZsVMmLPu4dZvJb", uTHPe07UXUplbpKF: "uTHPe07UXUplbpKF", DENXRbHTRUVxCGpA: "DENXRbHTRUVxCGpA",
      KrZMa6Lo5V8fuBqO: "KrZMa6Lo5V8fuBqO", yAdB802jzGraQppV: "breath-empowered-cone-ki"}},
  {pack: expanded, main: "G75MaegmHeuCUaFu", owner: "POZt54TrGZBN4htN", level: 11, mainActivities: {[DEFAULT]: "frightful-presence-ki"},
    variants: {EZ9JgsnCrXNyMKry: "EZ9JgsnCrXNyMKry", yeZclVcgJyLBWtav: "yeZclVcgJyLBWtav", L7RwOX6OBnhpMxit: "L7RwOX6OBnhpMxit"},
    activityCounters: {L7RwOX6OBnhpMxit: "L7RwOX6OBnhpMxit"}},
  {pack: expanded, main: "ha64OtoWa9nYmEzq", owner: "POZt54TrGZBN4htN", level: 6, variants: {}},
  {pack: expanded, main: "pAZgHzJITmplpYbQ", owner: "UdiF2PfBvmVstQ04", level: 17,
    variants: {eZNLQiCshSzpbczF: "eZNLQiCshSzpbczF"}}
];
const getId = uuid => uuid?.split(".").at(-1);
const spend = uses => Math.max(0, Number(uses?.spent) || 0);
const contents = collection => collection?.contents ?? [];
const matcher = /(?<![\w.])((?:Scene\.[\w-]+\.Token\.[\w-]+\.)?Actor\.[\w-]+\.Item\.[\w-]+|\.Item\.[\w-]+)(?:\.(Activity|ActiveEffect)\.([\w-]+))?/g;
const compendium = /Compendium\.dnd5e_classpack\.[\w-]+\.(?:Item\.)?([A-Za-z0-9]{16})(?:\.Activity\.([\w-]+))?/g;
const activityOf = (activities, id) => id && (activities[id]?._id ?? Object.values(activities).find(a => a.identifier === id)?._id);
const isActiveGM = () => game.user?.isGM && (game.users.activeGM ?? game.users.find?.(user => user.isGM && user.active))?.id === game.user.id;

function lookupContents(actor, group, bySource) {
  return contents(actor.items).filter(item => bySource.get(source(item)) === group);
}

function mapActivity(group, sourceId, oldId, activities) {
  const candidate = sourceId === group.main ? group.mainActivities?.[oldId]
    : group.variantActivities?.[sourceId]?.[oldId]
      ?? ((!group.variantBaseOnly || oldId === DEFAULT) ? group.variants[sourceId] : undefined);
  return activityOf(activities, candidate) ?? activityOf(activities, oldId);
}

function rewriteActorReferences(global, local, text) {
  const rewrite = (_match, from, type, id) => {
    const link = (from.startsWith(".") ? local : global).get(from);
    if (!link) return _match;
    const base = from.startsWith(".") ? ".Item." + link.anchor.id : link.anchor.uuid;
    const lookup = type === "Activity" ? link.activities : link.effects;
    const target = lookup?.get(id) ?? id;
    return type ? base + "." + type + "." + target : base;
  };
  return text.replace(matcher, rewrite);
}

function withEmbeddedReferences(doc, rewrite, effectSource) {
  const data = doc.toObject(true);
  delete data._stats;
  if (effectSource) return referenceUpdates({
    origin: data.origin, flags: data.flags, system: data.system
  }, rewrite);
  return referenceUpdates({system: data.system, flags: {dnd5e: {
    cachedFor: data.flags?.dnd5e?.cachedFor, dependents: data.flags?.dnd5e?.dependents
  }}}, rewrite);
}

async function prepare(actor, group, items, template) {
  const anchor = items.find(item => source(item) === group.pack + group.main) ?? items[0];
  const primary = anchor.toObject(true);
  const oldSource = getId(source(anchor));
  const applied = primary.flags?.[MODULE]?.mergedFeatureActivities === group.main;
  const managed = primary.flags?.cat?.automation?.source && primary.flags.cat.automation.source !== "classpack-automation";
  if (managed && oldSource !== group.main) return;
  const templateActivities = template.system.activities ?? {};
  const current = items.length === 1 && oldSource === group.main
    && primary.system.identifier === template.system.identifier && primary.system.uses?.max === template.system.uses?.max
    && Object.keys(templateActivities).every(id => primary.system.activities?.[id])
    && (template.effects ?? []).every(effect => primary.effects?.some(existing => existing._id === effect._id));
  if (current) return {group, anchor, aliases: [], updates: {}, additions: []};
  const activities = structuredClone(applied || managed ? primary.system.activities ?? {} : templateActivities);
  const effects = new Map((primary.effects ?? []).map(effect => [effect._id, structuredClone(effect)]));
  const templateEffects = new Map((template.effects ?? []).map(effect => [effect._id, effect]));
  const definitionIds = new Map();
  if (!applied && !managed) {
    for (const [id, effect] of templateEffects) {
      // Keep an already applied transfer effect and give the replacement definition its own ID.
      const current = effects.get(id);
      const newId = current?.transfer && !effect.transfer ? await migratedId(anchor.id, "new:" + id) : id;
      definitionIds.set(id, newId);
      if (!current || newId !== id) effects.set(newId, {...structuredClone(effect), _id: newId});
    }
    for (const activity of Object.values(activities)) for (const effect of activity.effects ?? []) {
      if (!effect.uuid) effect._id = definitionIds.get(effect._id) ?? effect._id;
    }
  }

  const aliases = [];
  for (const item of items) {
    const data = item.toObject(true);
    const sourceId = getId(source(item));
    const link = {actor, anchor, item, activities: new Map(), effects: new Map(), sourceId};
    for (const effect of data.effects ?? []) {
      const existing = effects.get(effect._id);
      // Prefer the compendium's matching definition if it already exists. Otherwise retain the
      // old definition under a deterministic ID so an active effect can still resolve its origin.
      let id = effect._id;
      if (item !== anchor && !templateEffects.has(id)) id = await migratedId(anchor.id, sourceId + ".ActiveEffect." + id);
      if (item !== anchor && !effects.has(id)) effects.set(id, {...structuredClone(effect), _id: id});
      if (item === anchor && existing) effects.set(id, existing);
      link.effects.set(effect._id, id);
    }
    for (const [oldId, oldActivity] of Object.entries(data.system.activities ?? {})) {
      const id = applied && item === anchor ? oldId : mapActivity(group, sourceId, oldId, activities);
      if (!id || !activities[id]) {
        if (managed) continue;
        const movedId = item === anchor ? oldId : await migratedId(anchor.id, sourceId + ".Activity." + oldId);
        const moved = structuredClone(oldActivity);
        moved._id = movedId;
        for (const effect of moved.effects ?? []) if (!effect.uuid) effect._id = link.effects.get(effect._id) ?? effect._id;
        activities[movedId] ??= moved;
        link.activities.set(oldId, movedId);
        continue;
      }
      link.activities.set(oldId, id);
      if (applied || managed) continue;
      const target = activities[id];
      if (oldActivity.img) target.img = oldActivity.img;
      if (oldActivity.macroData?.command) target.macroData = structuredClone(oldActivity.macroData);
      if (oldActivity.description?.value) target.description.value = oldActivity.description.value;
      if (target.uses) target.uses.spent = Math.max(spend(target.uses), spend(oldActivity.uses));
    }
    // The only remaining item can already have the new actions if a prior run stopped before rewriting favorites.
    for (const [oldId, id] of Object.entries(group.variantActivities?.[sourceId] ?? {})) {
      if (activities[id]) link.activities.set(oldId, id);
    }
    const counterId = group.activityCounters?.[sourceId];
    if (!applied && counterId && activities[counterId]?.uses) {
      const counter = activities[counterId].uses;
      counter.spent = Math.max(spend(counter), spend(data.system.uses));
    }
    aliases.push(link);
  }
  if (managed && aliases.some(link => link.item !== anchor &&
      [...Object.keys(link.item.toObject(true).system.activities ?? {})].some(id => !link.activities.has(id)))) return;

  const uses = structuredClone(managed ? primary.system.uses : template.system.uses);
  if (uses && !applied) {
    // Old shape variants already deducted from the shared item. Their incidental counters
    // can mirror that charge, so carry the highest count instead of adding the same charge twice.
    uses.spent = Math.max(spend(primary.system.uses), ...items.filter(item => !group.activityCounters?.[getId(source(item))])
      .map(item => spend(item.toObject(true).system.uses)));
    if (oldSource !== group.main && group.activityCounters?.[oldSource]) uses.spent = 0;
  }

  const updates = {};
  if (!applied) {
    updates["flags." + MODULE + ".mergedFeatureActivities"] = group.main;
    if (!managed) {
      updates.name = template.name;
      updates["system.identifier"] = template.system.identifier;
      updates["system.uses"] = uses;
      updates["system.description"] = template.system.description;
      for (const [flag, data] of Object.entries(template.flags?.cat ?? {})) {
        if (primary.flags?.cat?.[flag] === undefined) updates["flags.cat." + flag] = data;
        else if (flag === "macros") for (const [kind, macros] of Object.entries(data)) {
          const existing = primary.flags.cat.macros[kind] ?? [];
          const added = macros.filter(macro => !existing.some(current => current.source === macro.source && current.identifier === macro.identifier));
          if (added.length) updates["flags.cat.macros." + kind] = [...existing, ...added];
        }
      }
    }
  }
  if (!equal(activities, primary.system.activities)) {
    for (const id of Object.keys(primary.system.activities ?? {})) if (!activities[id]) updates["system.activities.-=" + id] = null;
    for (const [id, action] of Object.entries(activities)) {
      if (!equal(action, primary.system.activities?.[id])) updates["system.activities." + id] = action;
    }
  }
  const currentEffects = new Set((primary.effects ?? []).map(effect => effect._id));
  const additions = [...effects.values()].filter(effect => !currentEffects.has(effect._id));
  return {group, anchor, aliases, updates, additions};
}

function updateSubclass(item, plans, templates, bySource, byOwner) {
  const uuid = source(item);
  if (!byOwner.has(uuid)) return {};
  const data = item.toObject(true);
  const advancement = data.system.advancement ?? {};
  const updates = {};
  const ownerPlans = plans.filter(plan => subclass + plan.group.owner === uuid);
  const grants = Object.values(advancement).filter(grant => grant.type === "ItemGrant");
  const previouslyGranted = new Set(ownerPlans.filter(plan => grants.some(grant => plan.aliases.some(link =>
    bySource.get(canonical(grant.value?.added?.[link.item.id])) === plan.group))));
  for (const grant of grants) {
    const path = "system.advancement." + grant._id;
    const list = grant.configuration?.items ?? [];
    const retained = new Set(list.map(entry => canonical(entry.uuid)));
    const translated = list.flatMap(entry => {
      const reference = canonical(entry.uuid), group = bySource.get(reference);
      if (!group || reference === group.pack + group.main) return [entry];
      const target = group.pack + group.main;
      if (grant.level !== group.level || retained.has(target)) return [];
      retained.add(target);
      return [{...entry, uuid: target}];
    });
    if (!equal(list, translated)) updates[path + ".configuration.items"] = translated;
    for (const plan of ownerPlans) {
      const {anchor, group, aliases} = plan;
      const existing = grant.value?.added ?? {};
      const linked = aliases.filter(link => bySource.get(canonical(existing[link.item.id])) === group);
      for (const {item} of linked) if (item.id !== anchor.id || grant.level !== group.level) {
        updates[path + ".value.added.-=" + item.id] = null;
      }
      const target = group.pack + group.main;
      if (previouslyGranted.has(plan) && grant.level === group.level
        && translated.some(entry => canonical(entry.uuid) === target) && existing[anchor.id] !== target) {
        updates[path + ".value.added." + anchor.id] = group.pack + group.main;
      }
    }
  }
  const starScale = templates.get(uuid)?.system?.advancement?.[scale];
  if (starScale && !advancement[scale]) updates["system.advancement." + scale] = starScale;
  return updates;
}

export function registerMergedFeatureMigration() {
  for (const setting of [SETTING, KENSEI_SETTING, ASTRAL_ARMS_SETTING, UNWAVERING_MARK_SETTING]) {
    game.settings.register(MODULE, setting, {scope: "world", config: false, type: Boolean, default: false});
  }
}

export function mergedFeatureMigrationPending() {
  return !game.settings.get(MODULE, SETTING);
}

export function kenseiMigrationPending() {
  return !game.settings.get(MODULE, KENSEI_SETTING);
}

export function astralArmsMigrationPending() {
  return !game.settings.get(MODULE, ASTRAL_ARMS_SETTING);
}

export function unwaveringMarkMigrationPending() {
  return !game.settings.get(MODULE, UNWAVERING_MARK_SETTING);
}

let running = false;
export async function migrateMergedFeaturesOnReady() {
  return migrateFeatureGroupsOnReady(SETTING, groups);
}

export async function migrateKenseiOnReady() {
  return migrateFeatureGroupsOnReady(KENSEI_SETTING, kenseiGroups, migrateKenseiAdvancements);
}

export async function migrateAstralArmsOnReady() {
  return migrateFeatureGroupsOnReady(ASTRAL_ARMS_SETTING, astralArmsGroups, updateAstralArmsEffects);
}

export async function migrateUnwaveringMarkOnReady() {
  return migrateFeatureGroupsOnReady(UNWAVERING_MARK_SETTING, [unwaveringMarkGroup], updateUnwaveringMarks);
}

async function updateUnwaveringMarks({actor, assertWriter, load, report}) {
  const sourceUuid = unwaveringMarkGroup.pack + unwaveringMarkGroup.main;
  const expected = (await load(sourceUuid)).effects.find(effect => effect.flags.cat?.identifier === "unwavering-mark");
  const item = contents(actor.items).find(item => source(item) === sourceUuid);
  // Old marks have no CAT identifier, so match the template actually referenced by the old effect.
  const isMark = effect => effect.flags.cat?.identifier === expected.flags.cat.identifier;
  const definition = item?.effects.find(isMark) ?? item?.effects.get(expected._id);
  const active = contents(actor.effects).filter(effect => isMark(effect)
    || [effect.system.origin?.effect, effect.origin, effect._stats?.duplicateSource]
      .some(uuid => typeof uuid === "string" && uuid.endsWith(".ActiveEffect." + expected._id)));
  for (const effect of [definition, ...active].filter(Boolean)) {
    const before = effect.toObject(true);
    const changes = {
      "duration.expiry": expected.duration.expiry,
      "flags.cat.identifier": expected.flags.cat.identifier,
      "flags.cat.macros.roll": expected.flags.cat.macros.roll
    };
    if (before.description?.includes("5尺距离、攻击其他目标时的劣势及提前解除条件由玩家核对。")) {
      changes.description = before.description.replace(
        "<p>被标记至标记者的下一回合开始。标记者失能、死亡或目标被他人标记时，提前移除此效果。</p><p>5尺距离、攻击其他目标时的劣势及提前解除条件由玩家核对。</p>", "");
    }
    if (effect !== definition && !before.system.origin.actor) {
      const sourceActor = effect.getSourceActor();
      if (sourceActor) changes["system.origin.actor"] = sourceActor.uuid;
    }
    if (!Object.entries(changes).some(([key, value]) => !equal(foundry.utils.getProperty(before, key), value))) continue;
    assertWriter();
    await effect.update(changes);
    report.effects++;
  }
}

async function updateAstralArmsEffects({actor, assertWriter, load, report}) {
  const armsSource = expanded + astralArms;
  const visageSource = expanded + astralVisage;
  const awakeningSource = expanded + astralAwakening;
  const arms = contents(actor.items).find(item => source(item) === armsSource);
  const visage = contents(actor.items).find(item => source(item) === visageSource);
  const awakening = contents(actor.items).find(item => source(item) === awakeningSource);
  const visionChange = async () => (await load(visageSource)).effects
    .find(effect => effect._id === astralVisageEffect).system.changes.find(change => change.key === astralVisageSight);
  const definitions = [
    [arms, armsSource, astralArmsEffect], [visage, visageSource, astralVisageEffect],
    [awakening, awakeningSource, astralAwakeningEffect]
  ];
  for (const [item, uuid, id] of definitions) {
    const marker = item?.effects.get(id);
    if (!marker) continue;
    const definition = (await load(uuid)).effects.find(effect => effect._id === id);
    const patch = {"flags.cat.specialDuration": astralEndingStatuses, "duration.expiry": definition.duration.expiry};
    if (item === arms) {
      patch["flags.dnd5e_classpack.astralArms"] = true;
      for (const key of ["selfTarget", "selfTargetAlways", "stackable", "disableIncapacitated"]) {
        patch["flags.dae." + key] = definition.flags.dae[key];
      }
    } else patch["flags.cat.identifier"] = definition.flags.cat.identifier;
    if (item === visage) {
      const changes = marker.toObject(true).system.changes ?? [];
      const kept = changes.filter(change => change.key !== "macro.itemMacro");
      if (!kept.some(change => change.key === astralVisageSight)) kept.push(await visionChange());
      if (!equal(changes, kept)) patch["system.changes"] = kept;
    }
    if (Object.entries(patch).some(([key, value]) => !equal(foundry.utils.getProperty(marker.toObject(true), key), value))) {
      assertWriter();
      await marker.update(patch);
      report.effects++;
    }
  }

  const awakeningAction = awakening?.toObject(true).system.activities?.[DEFAULT];
  if (awakeningAction) {
    const expected = await load(awakeningSource);
    const existing = awakening.toObject(true);
    const updates = {};
    const path = "system.activities." + DEFAULT;
    const linked = awakeningAction.effects ?? [];
    const added = expected.system.activities[DEFAULT].effects.filter(ref => ref.uuid && !linked.some(effect => effect.uuid === ref.uuid));
    if (added.length) updates[path + ".effects"] = [...linked, ...added];
    if (!awakeningAction.midiProperties?.identifier) updates[path + ".midiProperties.identifier"] = "awaken-astral-self";
    if (!existing.system.activities[astralBarrage]) {
      updates["system.activities." + astralBarrage] = expected.system.activities[astralBarrage];
    }
    if (!existing.flags?.cat?.macros?.roll?.some(macro => macro.identifier === "awakened-astral-self")) {
      updates["flags.cat.macros.roll"] = [...(existing.flags?.cat?.macros?.roll ?? []), ...expected.flags.cat.macros.roll];
    }
    if (Object.keys(updates).length) {
      assertWriter();
      await awakening.update(updates);
      report.updated++;
    }
  }

  // Keep existing durations and distinguish the awakening's AC effect from the arms.
  for (const effect of contents(actor.effects)) {
    const data = effect.toObject(true);
    const origins = [data.system?.origin?.effect, data._stats?.duplicateSource, data.origin,
      data.flags?.dae?.itemUuid, data.system?.origin?.item, data.system?.origin?.activity].filter(value => typeof value === "string");
    const sourceMatch = (item, uuid) => origins.some(origin => [item?.uuid, uuid].some(value =>
      value && (origin === value || origin.startsWith(value + "."))));
    const originEffect = origins.map(getId).find(id => [astralArmsEffect, astralVisageEffect, astralAwakeningEffect].includes(id));
    let updates;
    if (originEffect === astralArmsEffect || data.flags?.dnd5e_classpack?.astralArms || (!originEffect && sourceMatch(arms, armsSource))) {
      updates = {"flags.dnd5e_classpack.astralArms": true, "flags.dae.disableIncapacitated": true};
    } else if (originEffect === astralVisageEffect || data.flags?.dnd5e_classpack?.astralVisage || (!originEffect && sourceMatch(visage, visageSource))) {
      updates = {"flags.cat.identifier": "astral-visage"};
      const changes = data.system?.changes ?? [];
      const kept = changes.filter(change => change.key !== "macro.itemMacro");
      if (!kept.some(change => change.key === astralVisageSight)) kept.push(await visionChange());
      if (!equal(changes, kept)) updates["system.changes"] = kept;
    } else if (originEffect === astralAwakeningEffect || sourceMatch(awakening, awakeningSource)) {
      updates = {"flags.cat.identifier": "astral-awakening"};
    }
    if (!updates) continue;
    updates["flags.cat.specialDuration"] = astralEndingStatuses;
    assertWriter();
    await effect.update(updates);
    report.effects++;
  }
}

async function migrateFeatureGroupsOnReady(setting, selectedGroups, migrateAdvancements) {
  if (running || !isActiveGM() || Number(game.release?.generation) !== 14 || game.system?.id !== "dnd5e"
    || !/^6\.[01]\./.test(game.system.version) || game.settings.get(MODULE, setting)) return;
  running = true;
  const report = {updated: 0, effects: 0, removed: 0, skipped: []};
  const requireWriter = () => { if (!isActiveGM()) throw Error("当前 active GM 已改变"); };
  try {
    const actors = actorsForFeatureMigration();
    const bySource = new Map(selectedGroups.flatMap(group => [group.main, ...Object.keys(group.variants)]
      .map(id => [group.pack + id, group])));
    const byOwner = new Set(selectedGroups.map(group => subclass + group.owner));
    const templates = new Map();
    const global = new Map();
    const plans = new Map();
    const load = async uuid => {
      if (!templates.has(uuid)) {
        const entry = await fromUuid(uuid);
        if (!entry) throw Error("找不到合并后的合集条目：" + uuid);
        templates.set(uuid, entry.toObject(true));
      }
      return templates.get(uuid);
    };
    const worldItems = contents(game.items);
    for (const actor of actors) {
      const localPlans = [];
      for (const group of selectedGroups) {
        const items = lookupContents(actor, group, bySource);
        if (!items.length) continue;
        // Operations on inherited copies are planned from their original snapshots before writing the base Actor.
        const sources = items.map(source);
        if (new Set(sources).size !== sources.length) {
          report.skipped.push({actor: actor.uuid, item: group.main, reason: "同一来源有多份物品"});
          continue;
        }
        const plan = await prepare(actor, group, items, await load(group.pack + group.main));
        if (!plan) {
          report.skipped.push({actor: actor.uuid, item: group.main, reason: "旧活动和已安装的外部自动化无法一一对应"});
          continue;
        }
        localPlans.push(plan);
        for (const link of plan.aliases) global.set(link.item.uuid, link);
      }
      plans.set(actor, localPlans);
    }
    const retired = new Map(selectedGroups.flatMap(group => Object.entries(group.variants).map(([id, activity]) => [id, {group, activity}])));
    const compendiumLink = (_match, id, activity) => {
      const target = retired.get(id);
      const group = target?.group;
      if (!group) return _match;
      const replacement = group.pack + group.main;
      const action = group.variantActivities?.[id]?.[activity] ?? target.activity;
      const targetId = activityOf(templates.get(replacement)?.system.activities ?? {}, action);
      return targetId ? replacement + ".Activity." + targetId : replacement;
    };
    const update = async (document, updates) => {
      if (!Object.keys(updates).length) return;
      requireWriter();
      const dependency = document.flags?.dnd5e?.dependentOn;
      await document.update(updates);
      if (dependency && document.flags?.dnd5e?.dependentOn !== dependency) {
        // dnd5e tracks the new dependency on prepareData, but keeps the former registry entry.
        game.dnd5e?.registry?.dependents?.untrack(dependency, document);
      }
    };
    for (const [actor, localPlans] of plans) {
      for (const plan of localPlans) {
        const {anchor, additions, updates} = plan;
        if (additions.length) {
          requireWriter();
          await anchor.createEmbeddedDocuments("ActiveEffect", additions, {keepId: true});
          if (additions.some(effect => !anchor.effects.has(effect._id))) throw Error("特性效果未能保留：" + anchor.uuid);
        }
        await update(anchor, updates);
        if (Object.keys(updates).length || additions.length) report.updated++;
      }
    }
    const updateItem = async (item, localPlans, rewrite, local = new Map()) => {
      if (source(item) === subclass + "0nEK2U1jS5PETo05") await load(source(item));
      const updateData = updateSubclass(item, localPlans, templates, bySource, byOwner);
      // Grant sources must continue to point at the owning item, not an action.
      const refs = referenceUpdates({system: {description: item.toObject(true).system.description}},
        value => rewrite(value.replace(compendium, compendiumLink)));
      const references = {...withEmbeddedReferences(item,rewrite,false), ...refs};
      for (const activity of Object.values(item.toObject(true).system.activities ?? {})) {
        const targets = activity.consumption?.targets;
        if (!targets?.length) continue;
        const mapped = targets.map(target => {
          const link = local.get(".Item." + target.target);
          return link && ["itemUses", "material"].includes(target.type) ? {...target, target: link.anchor.id}
            : {...target, target: typeof target.target === "string" ? rewrite(target.target) : target.target};
        });
        if (!equal(mapped, targets)) references["system.activities." + activity._id + ".consumption.targets"] = mapped;
      }
      await update(item, {...updateData,...references});
      for (const effect of contents(item.effects)) {
        const changes = withEmbeddedReferences(effect, rewrite, true);
        if (Object.keys(changes).length) {
          await update(effect, changes);
          report.effects++;
        }
      }
    };
    for (const item of worldItems) if (byOwner.has(source(item))) {
      await updateItem(item, [], text => rewriteActorReferences(global, new Map(), text));
    }
    for (const [actor, localPlans] of plans) {
      const local = new Map(localPlans.flatMap(plan => plan.aliases.map(link => [".Item." + link.item.id, link])));
      const rewrite = text => rewriteActorReferences(global, local, text);
      const effects = contents(actor.effects);
      for (const effect of effects) {
        const changes = withEmbeddedReferences(effect,rewrite,true);
        if (Object.keys(changes).length) {
          await update(effect, changes);
          report.effects++;
        }
      }
      const obsolete = localPlans.flatMap(plan => plan.aliases.filter(link => link.item !== plan.anchor).map(link => link.item.id));
      for (const item of contents(actor.items)) if (!obsolete.includes(item.id)) await updateItem(item,localPlans,rewrite,local);
      const favorites = actor.toObject(true).system?.favorites ?? [];
      const seen = new Set();
      const mapped = favorites.flatMap(favorite => {
        const id = rewrite(favorite.id), key = favorite.type + ":" + id;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{...favorite, id}];
      });
      if (!equal(mapped,favorites)) await update(actor, {"system.favorites": mapped});
      for (const plan of localPlans) {
        for (const link of plan.aliases) {
          if (link.item === plan.anchor) continue;
          for (const effect of contents(link.item.effects)) {
            const dependents = effect.flags?.dnd5e?.dependents;
            if (!dependents?.length) continue;
            const kept = plan.anchor.effects.get(link.effects.get(effect.id));
            if (!kept) throw Error("找不到迁移后效果：" + effect.uuid);
            const merged = [...new Map([...(kept.flags?.dnd5e?.dependents ?? []), ...dependents].map(entry => {
              const uuid = rewrite(entry.uuid);
              return [uuid, {...entry, uuid}];
            })).values()];
            await update(kept, {"flags.dnd5e.dependents": merged});
            await update(effect, {"flags.dnd5e.dependents": []});
          }
        }
        const uuid = plan.group.pack + plan.group.main;
        if (source(plan.anchor) !== uuid) await update(plan.anchor, {"flags.dnd5e.sourceId": uuid});
      }
      if (migrateAdvancements) await migrateAdvancements({actor, plans: localPlans, load, assertWriter: requireWriter, report});
    }
    // Rewrite effects on every actor before deleting a formerly used source item anywhere.
    for (const [actor, localPlans] of plans) {
      const obsolete = localPlans.flatMap(plan => plan.aliases.filter(link => link.item !== plan.anchor).map(link => link.item.id));
      if (!obsolete.length) continue;
      requireWriter();
      await actor.deleteEmbeddedDocuments("Item", obsolete);
      if (obsolete.some(id => actor.items.has(id))) throw Error("合并后的旧特性未能删除：" + actor.uuid);
      report.removed += obsolete.length;
    }
    requireWriter();
    await game.settings.set(MODULE, setting, true);
    if (report.skipped.length) ui.notifications.warn("Classpack 保留了部分有冲突的旧职业特性，详情见控制台。");
    console.info("Classpack 职业特性合并迁移", report);
  } catch (error) {
    console.error("Classpack 职业特性合并迁移中止，下次进入世界时将续跑", report, error);
    ui.notifications.error("Classpack 职业特性合并迁移中止，详情见控制台。");
    return {...report, error};
  } finally { running = false; }
  return report;
}
