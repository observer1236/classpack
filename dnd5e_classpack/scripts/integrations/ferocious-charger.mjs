const lastAttackPath = new WeakMap();

async function charge({ document: feature, workflow }) {
  const { tokenDocument: token, hitTargets, hitTargetsEC } = workflow;
  if (!token || !workflow.isTurn || workflow.aborted || !workflow.activity.hasAttack || !workflow.attackRoll) return;
  const { activityUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const history = token.movementHistory;
  const end = history.at(-1);
  if (!end || lastAttackPath.get(token) === end.movementId) return;
  lastAttackPath.set(token, end.movementId);
  // A teleport or forced displacement is a new starting point, never part of the charge.
  const start = history.findLastIndex(point => point.action === "displace" || point.action === "catForce"
    || CONFIG.Token.movement.actions[point.action]?.teleport);
  const distance = tokenUtils.getLinearDistanceMoved({
    parent: token.parent, movementHistory: history.slice(Math.max(0, start)),
    measureMovementPath: token.measureMovementPath.bind(token)
  });
  if (distance < 10) return;

  const activity = feature.system.activities.find(entry => entry.type === "save");
  const hits = hitTargets.union(hitTargetsEC).documents.filter(target => target.actor);
  if (!hits.length || !activityUtils.checkCosts(activity)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  const choice = await dialogUtils.selectTargetDialog(feature.name, "用冲锋陷阵击倒哪个命中的目标？", hits, { userId });
  if (!choice?.result) return;
  await workflowUtils.completeActivityUse(activity, [choice.result], { userId, spellSlot: false,
    options: { workflowOptions: { targetConfirmation: "none", ignoreUserTargets: true } } });
}

export const ferociousCharger = {
  name: "冲锋陷阵", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorAttackRollComplete", macro: charge, priority: 200 }]
};
