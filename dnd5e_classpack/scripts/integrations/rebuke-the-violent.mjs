async function rebuke({ document: feature, targetToken, ditem, workflow }) {
  const actor = feature.actor;
  const attacker = workflow.tokenDocument;
  if (!workflow.activity.hasAttack || !attacker || !ditem.isHit || ditem.totalDamage <= 0
      || targetToken.actor === actor || workflow.actor === actor) return;

  const { activityUtils, actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const caster = actorUtils.getFirstToken(actor);
  const activity = feature.system.activities.find(entry => entry.type === "save");
  if (!caster || !activity || MidiQOL.checkIncapacitated(actor, false) || actorUtils.hasUsedReaction(actor)
      || !activityUtils.checkCosts(activity) || !tokenUtils.isEnemy(caster, attacker)
      || !tokenUtils.isWithinDistance(caster, attacker, 30)) return;

  const userId = queryUtils.firstOwner(actor, true);
  const prompt = "消耗反应和一次引导神力，斥喝 " + foundry.utils.escapeHTML(attacker.name) + " 造成的 " + ditem.totalDamage + " 点伤害？";
  if (!await dialogUtils.confirm(feature.name, prompt, { userId }) || actorUtils.hasUsedReaction(actor)) return;

  const data = activityUtils.getDamageModifiedActivityData(activity, String(ditem.totalDamage), { types: ["radiant"] });
  const use = await workflowUtils.syntheticActivityDataRoll(data, feature, [attacker], {
    userId, consumeResources: true, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
  if (use && !use.aborted && !actorUtils.hasUsedReaction(actor)) await actorUtils.setReactionUsed(actor);
}

export const rebukeTheViolent = {
  name: "引导神力：斥喝暴力",
  version: "1.0.0",
  rules: "2014",
  roll: [{ pass: "sceneDamageComplete", macro: rebuke, priority: 850, thirdParty: true }]
};
