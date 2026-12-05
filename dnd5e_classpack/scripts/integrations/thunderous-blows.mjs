async function pushOnHit({ document: feature, workflow }) {
  const { actor } = feature;
  const sourceToken = workflow.tokenDocument;
  const { actorUtils, automationUtils, dialogUtils, distanceUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  if (!sourceToken?.object || workflow.aborted || !actor.flags["chris-premades"]?.raging
    || !workflowUtils.isAttackType(workflow, "meleeAttack")) return;

  const range = actor.classes.barbarian?.system.levels >= 10 ? 10 : 5;
  const userId = queryUtils.firstOwner(actor, true);
  for (const target of workflow.hitTargets.documents) {
    if (!target.object || !target.actor || target === sourceToken
      || !await dialogUtils.confirm(feature.name, `推开 ${target.name} 至多 ${range} 尺？`, { userId })) continue;
    const destination = await tokenUtils.aimDestinationAs(userId, target, { range, requireSight: false });
    if (!destination) continue;
    const end = target.getCenterPoint(destination);
    const planned = distanceUtils.measureDistance(target.parent, [target.getCenterPoint(), end]);
    if (planned <= 0 || planned > range) continue;

    if (actorUtils.getSize(target.actor) >= CONFIG.DND5E.actorSizes.huge.numerical) {
      const save = feature.system.activities.find(activity => activity.type === "save");
      const result = await workflowUtils.syntheticActivityRoll(save, [target], {
        userId, spellSlot: false, options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
      });
      if (!result?.failedSaves.documents.some(token => token.uuid === target.uuid)) continue;
    }

    const start = target.getCenterPoint();
    if (distanceUtils.measureDistance(target.parent, [start, end]) > range) continue;
    await tokenUtils.displaceToken(target, { sourceToken, destination, range });
    const distance = distanceUtils.measureDistance(target.parent, [start, target.getCenterPoint()]);
    if (distance > 0) {
      await automationUtils.calledEvent("juggernautPushComplete", actor, {
        data: { sourceToken, target, distance }
      });
    }
  }
}

export const thunderousBlows = {
  name: "雷鸣猛推",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorAttackRollComplete", macro: pushOnHit, priority: 200 }]
};
