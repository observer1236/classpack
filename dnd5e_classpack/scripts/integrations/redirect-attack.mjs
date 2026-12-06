async function redirectMiss({ document: feature, workflow, sourceToken }) {
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils, activityUtils } = cat.utils;
  const attacker = workflow.tokenDocument;
  if (!sourceToken || !attacker || workflow.aborted || workflow.hitTargets.has(sourceToken)
      || workflow.hitTargetsEC.has(sourceToken) || !workflowUtils.isAttackType(workflow, "meleeAttack")) return;
  const actor = feature.actor;
  const action = feature.system.activities.get("dnd5eactivity000");
  if (actorUtils.hasUsedReaction(actor) || !activityUtils.checkCosts(action)) return;
  const candidates = tokenUtils.findNearby(sourceToken, 5, { includeIncapacitated: true })
    .filter(token => token.id !== attacker.id && !workflow.targets.has(token) && tokenUtils.canSee(sourceToken, token));
  if (!candidates.length) return;
  const userId = queryUtils.firstOwner(actor, true);
  const target = (await dialogUtils.selectTargetDialog(feature.name, "选择被本次攻击命中的生物。", candidates, {
    userId, skipDeadAndUnconscious: false
  }))?.result;
  if (!target) return;
  const use = await workflowUtils.completeActivityUse(action, [sourceToken], { userId, spellSlot: false });
  if (!use || use.aborted) return;
  workflow.targets = new Set([...workflow.targets.documents.filter(token => token.id !== sourceToken.id), target]);
  workflow.hitTargets = new Set([...workflow.hitTargets.documents, target]);
  await MidiQOL.addCardNote(workflow, feature.name + "：" + foundry.utils.escapeHTML(target.name), {
    anchor: "bottom", key: "drunken-redirect"
  });
}

export const redirectAttack = {
  name: "借力打力", rules: "2014", version: "1.0.0",
  roll: [{ pass: "targetAttackRollComplete", macro: redirectMiss, priority: 200 }]
};
