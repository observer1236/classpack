const useOptions = {workflowOptions: {targetConfirmation: "none", ignoreUserTargets: true}};
const reactionsPending = new WeakSet();

async function thwartMagic(feature, token) {
  const {activityUtils, actorUtils, dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const actor = feature.actor;
  const save = itemUtils.getActivityByIdentifier(feature, "magic-users-nemesis");
  if (!activityUtils.checkCosts(save) || reactionsPending.has(feature) || actorUtils.hasUsedReaction(actor)
    || MidiQOL.checkIncapacitated(actor, false)) return false;
  const reactor = actorUtils.getTokens(actor).find(source => source.parent === token.parent
    && source.actor.uuid !== token.actor.uuid && tokenUtils.isWithinDistance(source, token, 60)
    && tokenUtils.canSee(source, token));
  if (!reactor) return false;
  reactionsPending.add(feature);
  try {
    const userId = queryUtils.firstOwner(actor, true);
    if (!await dialogUtils.confirm(feature.name, `用反应阻止 ${foundry.utils.escapeHTML(token.name)}？`, {userId})
      || actorUtils.hasUsedReaction(actor)) return false;
    const result = await workflowUtils.completeActivityUse(save, [token], {userId, spellSlot: false, options: useOptions});
    return !result?.aborted && Boolean(result?.failedSaves?.has(token));
  } finally {
    reactionsPending.delete(feature);
  }
}

async function thwartCast({document: feature, token, workflow}) {
  const {workflowUtils} = cat.utils;
  const spell = workflow.item.type === "spell";
  if (!token?.actor || workflow.aborted || (!spell && workflow.activity.type !== "teleport") || workflow.damageOnly
    || workflow.activity.midiProperties?.automationOnly || workflow.activity.isOverTimeFlag
    || workflow.workflowOptions?.isOverTime || (spell && workflow.activity.flags?.cat?.hidden
      && !workflow.activity.consumption.spellSlot)) return;
  if (spell && !["vocal", "somatic", "material"].some(component => workflow.item.system.properties.has(component))) return;
  if (!await thwartMagic(feature, token)) return;
  workflowUtils.setWorkflowProperty(workflow, "keepConsumption", true);
  workflow.aborted = true;
  if (workflow.concentrationId) await workflow.actor.endConcentration(workflow.concentrationId);
  return true;
}

async function thwartTeleport({document: feature, token}) {
  return token?.actor && await thwartMagic(feature, token);
}

export const magicUsersNemesis = {
  name: "魔法使的克星", rules: "2014", version: "1.0.0",
  roll: [{pass: "nearbyPreambleComplete", macro: thwartCast, distance: 60, thirdParty: true, canOverlap: true, priority: 10}],
  move: [{pass: "nearbyPreTeleport", macro: thwartTeleport, distance: 60, thirdParty: true, canOverlap: true, priority: 10}]
};
