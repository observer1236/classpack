async function damage({ document: activity, data: { target: token } }) {
  const { actor, item } = activity;
  if ((actor.classes.wizard?.system.levels ?? 0) < 14 || !token?.object) return;

  const { activityUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const range = activityUtils.getRange(activity, { token });
  const targets = tokenUtils.findNearby(token, range)
    .filter(target => !MidiQOL.checkDefeated(target.actor) && tokenUtils.canSee(token, target));
  if (!targets.length) return;

  const userId = queryUtils.firstOwner(actor, true);
  const selection = await dialogUtils.selectTargetDialog(item.name, "选择至多三个你能看见的生物。", targets, {
    type: "multiple",
    maxAmount: Number(activity.target.affects.count),
    skipDeadAndUnconscious: false,
    userId
  });
  if (!selection?.result?.length) return;

  await workflowUtils.syntheticActivityRoll(activity, selection.result, {
    userId,
    spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const deflectingShroud = {
  name: "偏斜罩幕",
  version: "1.0.0",
  rules: "2014",
  called: [
    { pass: "actorArcaneDeflectionUsed", macro: damage, priority: 50 }
  ]
};
