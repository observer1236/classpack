import { occupied } from "../api.mjs";

async function moveWillingCreature({ workflow }) {
  const { dialogUtils, distanceUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const source = workflow.tokenDocument;
  const [target] = workflow.targets.documents;
  if (!source || !target?.actor?.system.isCreature || target.actor === source.actor
    || !tokenUtils.isWithinDistance(source, target, 30) || !tokenUtils.canSee(source, target)) {
    await workflowUtils.refundUse(workflow);
    return ui.notifications.warn("请选择 30 尺内一个你能看见的自愿生物。");
  }

  const userId = queryUtils.firstOwner(workflow.actor, true);
  const destination = await tokenUtils.aimDestinationAs(userId, target, {
    range: 30, sightToken: source, requireSight: true
  });
  if (!destination) return workflowUtils.refundUse(workflow);

  const elevation = await dialogUtils.numberDialog(workflow.item.name,
    "确认落点高度，或调整高度以进行竖直移动。",
    { label: "落点高度（场景单位）", name: "elevation", options: { currentValue: destination.elevation } },
    { userId });
  if (!Number.isFinite(elevation)) return workflowUtils.refundUse(workflow);
  destination.elevation = elevation;

  const origin = target.getCenterPoint();
  const landing = target.getCenterPoint(destination);
  const distance = distanceUtils.measureDistance(target.parent, [origin, landing]);
  const level = target.parent.levels.get(destination.level);
  if (distance <= 0 || !distanceUtils.isWithinRange(target.parent, distance, 30)
    || !tokenUtils.canSeePoint(source, landing, { level: destination.level })
    || CONFIG.Canvas.polygonBackends.sight.testCollision(source.getCenterPoint(), landing, { type: "sight", mode: "any", level })
    || occupied(target, destination)) {
    await workflowUtils.refundUse(workflow);
    return ui.notifications.warn("请选择目标 30 尺内、你能看见的空位。");
  }

  await tokenUtils.displaceToken(target, { sourceToken: source, destination, range: 30 });
  const end = target.getCenterPoint();
  if (distanceUtils.measureDistance(target.parent, [origin, end]) === 0) await workflowUtils.refundUse(workflow);
}

export const telekineticMovement = {
  source: "dnd5e_classpack",
  identifier: "telekinetic-movement",
  name: "念力控物",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "activityRollFinished", macro: moveWillingCreature, priority: 50 }]
};
