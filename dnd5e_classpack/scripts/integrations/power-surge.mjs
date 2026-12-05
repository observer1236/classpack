async function restoreCharge({ document: feature }) {
  const { max, value } = feature.system.uses;
  if (value < max) await cat.utils.documentUtils.update(feature, { "system.uses.spent": max - value - 1 });
}

async function extraDamage({ document: feature, workflow }) {
  const spell = workflow.item;
  if (workflow.aborted || spell.type !== "spell" || spell.system.classIdentifier !== "wizard") return;

  const activity = feature.system.activities.find(activity => activity.type === "damage");
  if (!activity || !feature.system.uses.value || (feature.actor.inCombat && !activity.uses.value)) return;

  const targets = workflow.targets.documents.filter(token =>
    workflow.targetDamage?.[token.uuid]?.some(damage => damage.isHit && damage.totalDamage >= 1)
  );
  if (!targets.length) return;

  const { dialogUtils, queryUtils, workflowUtils } = cat.utils;
  let target = targets[0];
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (targets.length === 1) {
    if (!await dialogUtils.confirm(feature.name, `消耗一股魔力潮涌，对 ${target.name} 造成额外力场伤害？`, { userId })) return;
  } else {
    const selection = await dialogUtils.selectTargetDialog(feature.name, "消耗一股魔力潮涌，选择一个受到该法术伤害的目标。", targets, {
      userId,
      skipDeadAndUnconscious: false
    });
    if (!selection?.result) return;
    target = selection.result;
  }

  await workflowUtils.syntheticActivityRoll(activity, [target], {
    userId,
    spellSlot: false,
    options: { ignoreUserTargets: true, workflowOptions: { targetConfirmation: "none", noProvokeReaction: true } }
  });
}

export const powerSurge = {
  identifier: "power-surge",
  name: "魔力潮涌",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: extraDamage, priority: 50 }],
  called: [{ pass: "actorSpellEndedByCounterOrDispel", macro: restoreCharge, priority: 50 }]
};
