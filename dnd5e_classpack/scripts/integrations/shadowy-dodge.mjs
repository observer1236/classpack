async function shadowyDodgeRoll({document: feature, sourceToken, workflow}) {
  const {actorUtils, dialogUtils, queryUtils, workflowUtils} = cat.utils;
  if (!sourceToken || !workflowUtils.isAttackType(workflow, "attack") || workflow.targets.count !== 1) return;
  const tracker = workflow.tracker;
  const advantage = CONFIG.Dice.D20Roll.ADV_MODE.ADVANTAGE;
  if (tracker.advantageMode === advantage || feature.actor.statuses.has("incapacitated")
      || actorUtils.hasUsedReaction(feature.actor)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "使用反应，使这次攻击具有劣势？", {userId})) return;
  await actorUtils.setReactionUsed(feature.actor);
  tracker.disadvantage.add("shadowy-dodge", feature.name);
}

export const shadowyDodge = {
  name: "如影随行", rules: "2014", version: "1.0.0",
  roll: [{pass: "targetAttackRollConfig", macro: shadowyDodgeRoll, priority: 70, disabled: ["incapacitated"]}]
};
