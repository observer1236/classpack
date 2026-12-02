import {equal} from "./patches.mjs";
import {source} from "./feature-variants.mjs";

const phb = "Compendium.dnd5e_classpack.class-abilityphb.Item.";
const extra = "Compendium.dnd5e_classpack.extra-ability.Item.";
const racial = "Compendium.dnd5e_classpack.racial-traits.Item.";

export const traitMoves = [
  {uuid: phb + "zHBeMUAN5CalT1YJ", advancement: "PurityOfBody0001",
    grants: ["ci:poisoned", "ci:diseased", "di:poison"],
    effects: {FHnkmEZC4iDQOz5J: ["ci:poisoned", "ci:diseased"], ajsIFE0cZBdGOeNt: ["di:poison"]},
    parents: {JNX3agrVFrpJYqca: ["KQUlAh6hqQugLH7L", "3hzxGc6aFtWesLSb"]}},
  {uuid: phb + "SmQiBIv2W4VpQAFU", advancement: "DivineHealth0001", grants: ["ci:diseased"],
    effects: {FN0Kzt8nCsszk0oQ: ["ci:diseased"]}, parents: {z1iG3WYuX10Z4oVE: ["LYiiMtwvVVXZs8yE"]}},
  {uuid: phb + "OGIREDqYEX5P0Xdh", advancement: "DruidicTrait0001", grants: ["languages:druidic"],
    effects: {hgSQIaP85fybg8QK: ["languages:druidic"]}, parents: {vIeHGZ1GdlXINSP8: ["miieZ5i2DxMvyWKG"]}},
  {uuid: phb + "eXqCYX6BlKodEbgy", advancement: "ThievesCant00001", grants: ["languages:cant"],
    effects: {gKovPZwGf2BydVCo: ["languages:cant"]}, parents: {MLoKuImEJtrhGpIy: ["3GyyG2fRAwPbKK7n"]}},
  {uuid: extra + "3waZF6rwkaUJVGJV", advancement: "SpeechOfWoods001", grants: ["languages:exotic:sylvan"],
    effects: {DR2c9QFKvcqQQiST: ["languages:exotic:sylvan"]}, retainOtherChanges: true,
    parents: {"0nEK2U1jS5PETo03": ["nISFCFG80KfWF07Z"]}},
  {uuid: racial + "Ue4OoKyujXvJ6hru", advancement: "ConstructTrait01", grants: ["dr:poison"],
    effects: {zPJ7gSM1omrQxctB: ["dr:poison"]}, parents: {
      "1TCgouBRwyGZsvP0": ["687ec67ad67ac000"], XHtRglLkyKe5Ebi9: ["zwnbYvEMPiujdu8Y"],
      "4ENHTBMOdMzZK99v": ["zwnbYvEMPiujdu8Y"]}}
];

const advances = "system.advancement.";
const traitKey = grant => grant.split(":")[0] + ":" + grant.split(":").at(-1);
function entryMatches(change, grant) {
  const [kind, value] = traitKey(grant).split(":");
  return change.key === `system.traits.${kind}.value` && change.type === "add" && change.value === value
    && (!change.conditions || change.conditions === "{}");
}

function legacyGrants(item, spec) {
  const ids = spec.parents[source(item)?.split(".").at(-1)] ?? [];
  if (!ids.length) return [];
  const advancements = item.toObject(true).system.advancement;
  return ids.flatMap(id => advancements?.[id]?.type === "Trait" ? [advancements[id]] : []);
}

export async function moveTrait(item, spec, template, assertWriter, report) {
  const actor = item.actor;
  const parentItems = actor?.items.contents ?? [];
  const active = item.toObject(true);
  const effects = active.effects.filter(effect => Object.hasOwn(spec.effects, effect._id));
  const deletions = [], edits = [];
  for (const effect of effects) {
    const grants = spec.effects[effect._id];
    const grantsForChange = effect.system.changes.filter(change => grants.some(grant => entryMatches(change, grant)));
    const remaining = effect.system.changes.filter(change => !grantsForChange.includes(change));
    if (spec.retainOtherChanges && !grantsForChange.length && remaining.some(change => change.key === "system.traits.languages.custom")) continue;
    if (effect.disabled || !effect.transfer || effect.statuses.length || grantsForChange.length !== grants.length
      || (!spec.retainOtherChanges && remaining.length)) {
      report.skipped.push({uuid: item.uuid, reason: "原特质效应已自定义或停用"});
      return false;
    }
    if (remaining.length) edits.push({_id: effect._id, "system.changes": remaining});
    else deletions.push(effect._id);
  }
  const current = active.system.advancement?.[spec.advancement];
  const desired = structuredClone(current ?? template.system.advancement[spec.advancement]);
  const chosen = new Set(desired.value.chosen ?? []);
  const owned = new Set(parentItems.flatMap(owner => legacyGrants(owner, spec))
    .flatMap(advancement => advancement.value?.chosen ?? []).map(traitKey));
  const actorUpdates = {};
  if (actor) {
    const rawTraits = actor.toObject(true).system.traits;
    for (const grant of spec.grants) {
      const [kind, value] = traitKey(grant).split(":");
      const path = `system.traits.${kind}.value`;
      const currentValue = actorUpdates[path] ?? rawTraits[kind].value;
      if (!currentValue.includes(value)) {
        actorUpdates[path] = [...currentValue, value];
        chosen.add(grant);
      } else if (owned.has(traitKey(grant))) chosen.add(grant);
    }
  }
  desired.value.chosen = [...chosen];

  // Persist ownership first so a retry can still identify a newly recorded trait.
  if (!equal(current, desired)) {
    assertWriter();
    await item.update({[advances + spec.advancement]: desired});
  }
  if (Object.keys(actorUpdates).length) {
    assertWriter();
    await actor.update(actorUpdates);
  }
  if (edits.length) {
    assertWriter();
    await item.updateEmbeddedDocuments("ActiveEffect", edits);
  }
  if (deletions.length) {
    assertWriter();
    await item.deleteEmbeddedDocuments("ActiveEffect", deletions);
  }
  if (!equal(current, desired) || edits.length || deletions.length) report.traits++;
  return true;
}

export async function removeLegacyGrants(item, specs, assertWriter) {
  const updates = {};
  for (const spec of specs) {
    const migrated = new Set(spec.grants.map(traitKey));
    for (const advancement of legacyGrants(item, spec)) {
      const {configuration, value} = advancement;
      const grants = configuration.grants.filter(grant => !migrated.has(traitKey(grant)));
      const chosen = (value.chosen ?? []).filter(grant => !migrated.has(traitKey(grant)));
      if (equal(grants, configuration.grants) && equal(chosen, value.chosen ?? [])) continue;
      if (!grants.length && !configuration.choices.length && !chosen.length) {
        updates[advances + "-=" + advancement._id] = null;
      } else {
        updates[`${advances}${advancement._id}.configuration.grants`] = grants;
        updates[`${advances}${advancement._id}.value.chosen`] = chosen;
      }
    }
  }
  if (!Object.keys(updates).length) return;
  assertWriter();
  await item.update(updates);
}
