async function useArcaneDeflection(activity, target, prompt) {
  const { actorUtils, dialogUtils, queryUtils, workflowUtils } = cat.utils;
  const { actor, item } = activity;
  if (actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return false;

  const userId = queryUtils.firstOwner(actor, true);
  const confirmed = await dialogUtils.confirm(item.name, prompt, { userId });
  if (!confirmed || actorUtils.hasUsedReaction(actor)) return false;

  const workflow = await workflowUtils.syntheticActivityRoll(activity, target ? [target] : [], {
    userId,
    spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
  return workflow && !workflow.aborted;
}

async function bonusAC({ document: activity, workflow, hitData }) {
  if (!hitData.isHit) return;
  if (!await useArcaneDeflection(activity, hitData.target, "使用反应，使对抗这次攻击的 AC 获得 +2 加值？")) return;
  cat.utils.workflowUtils.bonusAC(workflow, hitData, 2, { document: activity.item });
  await cat.utils.automationUtils.calledEvent("arcaneDeflectionUsed", activity.actor, { data: { activity, target: hitData.target } });
}

async function bonusSave({ document: activity, roll, token }) {
  if (!Number.isNumeric(roll.options.target) || roll.isSuccess !== false) return;
  if (!await useArcaneDeflection(activity, token, "使用反应，使这次失败的豁免获得 +4 加值？")) return;
  const adjusted = await cat.utils.rollUtils.addToRoll(roll, "4[奥术偏斜]");
  await cat.utils.automationUtils.calledEvent("arcaneDeflectionUsed", activity.actor, { data: { activity, target: token } });
  return adjusted;
}

export const arcaneDeflection = {
  name: "奥术偏斜",
  version: "1.0.0",
  rules: "2014",
  roll: [
    { pass: "targetBonusAC", macro: bonusAC, priority: 200 }
  ],
  save: [
    { pass: "actorBonus", macro: bonusSave, priority: 200 }
  ]
};
