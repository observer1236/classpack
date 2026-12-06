async function reduceDamage({ document: feature, workflow, targetToken, ditem }) {
  if (ditem.totalDamage <= 0 || (workflow.activity.hasAttack && !ditem.isHit)) return;
  const { actorUtils, dialogUtils, queryUtils, summonUtils, tokenUtils, workflowUtils } = cat.utils;
  const actor = feature.actor;
  if (actor.statuses.has("incapacitated") || actorUtils.hasUsedReaction(actor)) return;
  const warlock = actorUtils.getFirstToken(actor);
  const featureThatSummons = actorUtils.getItemByIdentifier(actor, "tentacle-of-the-deeps");
  if (!warlock || !featureThatSummons) return;
  const summons = summonUtils.getSummonsBySource(featureThatSummons);
  const nearby = summons.some(summon => actorUtils.getTokens(summon.actor).some(token =>
    token.parent === targetToken.parent && tokenUtils.isWithinDistance(token, targetToken, 10)
  ));
  if (!nearby || (targetToken.actor.uuid !== actor.uuid && !tokenUtils.canSee(warlock, targetToken))) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "使用反应，减少 " + foundry.utils.escapeHTML(targetToken.name) + " 受到的伤害？", { userId })) return;
  if (actorUtils.hasUsedReaction(actor)) return;
  const activity = feature.system.activities.get("dnd5eactivity000");
  const use = await workflowUtils.syntheticActivityRoll(activity, [warlock], { userId, spellSlot: false });
  const reduction = use?.utilityRoll?.total;
  if (!use || use.aborted || !reduction) return;
  workflowUtils.modifyDamageAppliedFlat(ditem, -reduction);
}

export const guardianCoil = {
  name: "守卫缠绕", rules: "2014", version: "1.0.0",
  roll: [{ pass: "sceneDamageFlatReductions", macro: reduceDamage, priority: 200 }]
};
