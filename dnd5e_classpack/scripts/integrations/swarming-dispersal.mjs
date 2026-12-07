const dispersal = "swarmingDispersal";
const rollOptions = {workflowOptions: {targetConfirmation: "none", ignoreUserTargets: true}};

async function resistDamage({document: feature, workflow, targetToken, ditem}) {
  const {activityUtils, actorUtils, dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const types = ditem.calculatedDamages.filter(entry => entry.value > 0 && CONFIG.DND5E.damageTypes[entry.type]);
  if (!types.length || ditem.totalDamage <= 0 || (workflow.activity.hasAttack && !ditem.isHit)) return;
  const key = dispersal + "." + targetToken.id;
  const pending = workflowUtils.getWorkflowProperty(workflow, key);
  const resistance = types.map(({type}) => ({type, multiplier: "resistance"}));
  if (pending) return workflowUtils.damageMultiplier(ditem, resistance);
  if (pending === false) return;
  const activity = itemUtils.getActivityByIdentifier(feature, "swarming-dispersal");
  if (!activityUtils.checkCosts(activity) || actorUtils.hasUsedReaction(feature.actor)) return;
  workflowUtils.setWorkflowProperty(workflow, key, false);
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "使用反应抵抗这次伤害并传送？", {userId})) return;
  const destination = await tokenUtils.aimDestinationAs(userId, targetToken, {range: 30, requireSight: true, ignoreWalls: true});
  if (!destination || destination.cancelled || tokenUtils.isOccupied(targetToken, destination)
    || actorUtils.hasUsedReaction(feature.actor)) return;
  const payment = await workflowUtils.completeActivityUse(activity, [], {userId, spellSlot: false, options: rollOptions});
  if (!payment || payment.aborted) return;
  workflowUtils.damageMultiplier(ditem, resistance);
  workflowUtils.setWorkflowProperty(workflow, key, {x: destination.x, y: destination.y,
    elevation: destination.elevation, level: destination.level});
}

async function teleportAfterDamage({workflow, sourceToken}) {
  if (!sourceToken) return;
  const {tokenUtils, workflowUtils} = cat.utils;
  const key = dispersal + "." + sourceToken.id;
  const destination = workflowUtils.getWorkflowProperty(workflow, key);
  if (!destination) return;
  workflowUtils.setWorkflowProperty(workflow, key, false);
  await tokenUtils.teleportToken(sourceToken, {destination, range: 30});
}

export const swarmingDispersal = {
  name: "群逸逃散", rules: "2014", version: "1.0.0",
  roll: [
    {pass: "targetDamagePercentReductions", macro: resistDamage, priority: 200, disabled: ["incapacitated"]},
    {pass: "targetRollFinished", macro: teleportAfterDamage, priority: 800}
  ]
};
