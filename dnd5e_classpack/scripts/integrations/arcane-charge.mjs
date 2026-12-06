async function teleport({ workflow }) {
  const caster = workflow.tokenDocument;
  if (workflow.aborted || !caster) return;
  const { queryUtils, tokenUtils } = cat.utils;
  await tokenUtils.teleportToken(caster, { range: 30, requireSight: true, userId: queryUtils.firstOwner(caster.actor, true) });
}

async function afterActionSurge({ workflow }) {
  if (workflow.item.identifier === "action-surge") await teleport({ workflow });
}

export const arcaneCharge = {
  name: "秘法冲锋", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorRollFinished", macro: afterActionSurge, priority: 100 },
    { pass: "itemRollFinished", macro: teleport, priority: 100 }
  ]
};
