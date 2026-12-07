async function moveAfterOpportunityAttack({document: feature, workflow}) {
  const {actorUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  if (workflow.aborted || !(workflow.AoO || workflow.workflowOptions?.gps?.opportunityAttack)
    || !(workflow.hitTargets.count || workflow.hitTargetsEC?.count)
    || !workflowUtils.isAttackType(workflow, "meleeWeaponAttack")) return;
  const token = workflow.tokenDocument;
  if (!token || MidiQOL.checkIncapacitated(feature.actor, false)) return;
  const mode = CONFIG.DND5E.movementTypes[token.movementAction] ? token.movementAction : "walk";
  const range = actorUtils.getSpeed(feature.actor, mode) / 2;
  if (!range) return;

  const userId = queryUtils.firstOwner(feature.actor, true);
  const destination = await tokenUtils.aimDestinationAs(userId, token, {range, requireSight: false});
  if (!destination || destination.cancelled) return;
  const {x, y, elevation, level} = destination;
  const path = [{x: token.x, y: token.y, elevation: token.elevation, level: token.level}, {x, y, elevation, level, action: mode}];
  if (tokenUtils.measureMovement(token, path) > range) return ui.notifications.warn("目的地超出无情复仇可移动的距离。");
  await tokenUtils.moveToken(token, [{x, y, elevation, level, action: "catForce"}], {constrainOptions: {ignoreTokens: false}});
}

export const relentlessAvenger = {
  name: "无情复仇", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorRollFinished", macro: moveAfterOpportunityAttack, priority: 200, disabled: ["incapacitated"]}]
};
