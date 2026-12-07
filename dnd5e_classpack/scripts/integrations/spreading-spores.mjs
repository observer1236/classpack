import { getSymbioticEffect, symbioticHalo } from "./symbiotic-entity.mjs";

const cloud = "spreading-spores-cloud";

export function getSporeCloud(actor) {
  const effect = cat.utils.documentUtils.getEffectByIdentifier(actor, cloud);
  return effect?.active ? effect : undefined;
}

function sporesCanUse({document: feature, activity}) {
  if (activity.identifier === "dismiss-spores") return !getSporeCloud(feature.actor);
  return !getSymbioticEffect(feature.actor);
}

async function placeSpores({document: feature, workflow}) {
  if (workflow.aborted) return;
  const {documentUtils, effectUtils} = cat.utils;
  const actor = feature.actor;
  if (workflow.activity.identifier === "dismiss-spores") {
    const effect = getSporeCloud(actor);
    if (effect) await documentUtils.deleteDocument(effect);
    return;
  }
  if (workflow.activity.identifier !== "spread-spores") return;
  const region = workflow.templateUuids?.map(uuid => fromUuidSync(uuid, {strict: false})).find(doc => doc?.documentName === "Region");
  if (!region) return;
  const parent = getSymbioticEffect(actor);
  if (!parent) return documentUtils.deleteDocument(region);
  const pulse = cat.utils.itemUtils.getActivityByIdentifier(feature, "spore-pulse");
  await documentUtils.update(region, {
    "flags.cat.castData.castLevel": 0,
    "flags.cat.castData.saveDC": cat.utils.activityUtils.getSaveDC(pulse)
  });
  const old = getSporeCloud(actor);
  const [effect] = await effectUtils.createEffects(actor, [{
    name: feature.name, img: feature.img, type: "base", transfer: false,
    origin: workflow.activity.uuid, flags: {cat: {identifier: cloud, regionUuid: region.uuid}},
    duration: {value: 60, units: "seconds"}
  }], {parentEntity: parent}) ?? [];
  if (!effect) return documentUtils.deleteDocument(region);
  await documentUtils.makeDependent(effect, [region]);
  if (old) await documentUtils.deleteDocument(old);
}

async function resolveSporePulse({document: feature, workflow}) {
  if (workflow.activity.identifier !== "spore-pulse" || workflow.aborted) return;
  const casterCloud = getSporeCloud(feature.actor);
  const [target] = workflow.targets.documents;
  const region = casterCloud && fromUuidSync(casterCloud.flags.cat.regionUuid, {strict: false});
  if (!target?.actor || !region || !getSymbioticEffect(feature.actor)) return true;
  const {combatUtils, tokenUtils, workflowUtils} = cat.utils;
  const combat = tokenUtils.getCombatData(target);
  const stamps = region.flags.cat?.sporeHits ?? [];
  if (combatUtils.isStampedThisTurn(stamps, target.id, combat)) return true;
  workflowUtils.setWorkflowProperty(workflow, "spreadingSpores.region", region.uuid);
  symbioticHalo(workflow);
}

async function recordSporeHit({workflow}) {
  if (workflow.activity.identifier !== "spore-pulse" || workflow.aborted) return;
  const {combatUtils, documentUtils, tokenUtils, workflowUtils} = cat.utils;
  const uuid = workflowUtils.getWorkflowProperty(workflow, "spreadingSpores.region");
  const region = uuid && fromUuidSync(uuid, {strict: false});
  if (!region) return;
  let stamps = region.flags.cat?.sporeHits ?? [];
  for (const target of workflow.failedSaves.documents) {
    const combat = tokenUtils.getCombatData(target);
    if (combat.inCombat) stamps = combatUtils.addTurnStamp(stamps, target.id, combat);
  }
  if (stamps !== region.flags.cat?.sporeHits && stamps.length) {
    await documentUtils.setFlag(region, "cat", "sporeHits", stamps);
  }
}

export const spreadingSpores = {
  name: "扩散孢子", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemPreTargeting", macro: sporesCanUse, priority: 100},
    {pass: "itemPreambleComplete", macro: resolveSporePulse, priority: 150},
    {pass: "itemRollFinished", macro: placeSpores, priority: 150},
    {pass: "itemRollFinished", macro: recordSporeHit, priority: 200}]
};
