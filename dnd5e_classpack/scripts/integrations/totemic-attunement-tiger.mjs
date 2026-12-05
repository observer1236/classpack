async function pounce({ document: feature, workflow, token }) {
  if (workflow.aborted || !token || (workflow.activity.effectiveActivationType ?? workflow.activity.activation.type) === "bonus") return;
  const { actor } = feature;
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  if (!actor.flags["chris-premades"]?.raging || actorUtils.hasUsedBonusAction(actor)
    || !workflowUtils.isAttackType(workflow, "meleeWeaponAttack")) return;
  const combat = tokenUtils.getCombatData(token);
  if (combat.inCombat && combat.currentCombatantId !== token.combatant?.id) return;

  const large = CONFIG.DND5E.actorSizes.lg.numerical;
  const target = workflow.targets.documents.find(document => document.actor
    && actorUtils.getSize(document.actor) <= large
    && tokenUtils.getLinearDistanceMoved(token, { toward: document }) >= 20);
  if (!target) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, `用附赠动作对 ${target.name} 再攻击一次？`, { userId })) return;

  const attack = workflow.activity.toObject();
  attack.activation = { type: "bonus", value: 1, override: true };
  await workflowUtils.syntheticActivityDataRoll(attack, workflow.item, [target], {
    userId, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const totemicAttunementTiger = {
  name: "图腾同调：虎",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: pounce, priority: 200 }]
};
