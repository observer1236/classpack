async function masterDuelistMiss({document: feature, workflow}) {
  const {activityUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const {attackRoll, tokenDocument: token} = workflow;
  if (!token || !attackRoll?.d20 || workflow.targets.count !== 1 || workflow.isCritical) return;
  const [target] = workflow.targets.documents;
  const cover = tokenUtils.checkCover(token, target, {activity: workflow.activity});
  if (cover >= 999 || (!workflow.isFumble && attackRoll.total >= target.actor.system.attributes.ac.value + cover)) return;
  const activity = feature.system.activities.find(activity => activity.type === "utility");
  if (!activityUtils.checkCosts(activity)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "消耗一次使用次数，以优势重掷这次失手的攻击？", {userId})) return;
  const use = await workflowUtils.syntheticActivityRoll(activity, [], {userId, spellSlot: false,
    options: {workflowOptions: {ignoreUserTargets: true, targetConfirmation: "none"}}});
  if (!use || use.aborted) return;
  const D20Roll = CONFIG.Dice.D20Roll;
  const formula = attackRoll.formula.replace(/^\d*d20[\w<>=!]*/i, "1d20");
  const advantageMode = workflow.tracker.hasDisadvantage ? D20Roll.ADV_MODE.NORMAL : D20Roll.ADV_MODE.ADVANTAGE;
  workflow.tracker.advantage.add("master-duelist", feature.name);
  workflow.tracker.setFinalMode(advantageMode, "master-duelist", feature.name);
  const options = {...attackRoll.options, configured: false, advantageMode};
  await workflow.setAttackRoll(await new D20Roll(formula, attackRoll.data, options).evaluate());
}

export const masterDuelist = {
  name: "决斗大师", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorAttackRollMissedBonuses", macro: masterDuelistMiss, priority: 85}]
};
