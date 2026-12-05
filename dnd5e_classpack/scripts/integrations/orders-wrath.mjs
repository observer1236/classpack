const identifier = "orders-wrath";

async function curse({ document: feature, workflow, ditem, targetToken: target }) {
  const { combatUtils, dialogUtils, documentUtils, queryUtils, tokenUtils } = cat.utils;
  const token = workflow.tokenDocument;
  if (!token?.combatant || !combatUtils.isOwnTurn(token) || ditem.totalDamage <= 0) return;
  const direct = workflow.item.system.identifier === "divine-strike";
  if (!direct) {
    const strike = workflow.actor.identifiedItems.get("feat:divine-strike")?.first();
    const names = strike ? [strike.name, ...strike.system.activities.map(activity => activity.name).filter(Boolean)] : [];
    const tagged = workflow.damageRolls.some(roll => roll.options.type === "psychic" && names.includes(roll.options.cat?.source));
    if (!tagged || workflow.hitTargets.count !== 1 || !ditem.isHit
        || !ditem.calculatedDamages.some(damage => damage.type === "psychic" && damage.value > 0)) return;
  }
  const combat = tokenUtils.getCombatData(token);
  const stamps = feature.flags.cat?.ordersWrath ?? [];
  if (combatUtils.isStampedThisTurn(stamps, token.id, combat)) return;
  const userId = queryUtils.firstOwner(workflow.actor, true);
  if (!await dialogUtils.confirm(feature.name, "诅咒受到你神圣打击伤害的目标？", { userId })) return;

  const data = feature.effects.contents[0].toObject();
  delete data._id;
  data.origin = feature.uuid;
  data.system.origin = { actor: workflow.actor.uuid, item: feature.uuid };
  data.flags.cat.sourceToken = token.uuid;
  const [mark] = await documentUtils.createEmbeddedDocuments(target.actor, "ActiveEffect", [data]) ?? [];
  if (mark) await documentUtils.update(feature, { "flags.cat.ordersWrath": combatUtils.addTurnStamp(stamps, token.id, combat) });
}

async function damage({ document: effect, workflow, ditem, targetToken }) {
  const { documentUtils, rollUtils, workflowUtils } = cat.utils;
  const source = fromUuidSync(effect.flags.cat.sourceToken);
  const attacker = workflow.tokenDocument;
  if (!source || !attacker || source.actor === attacker.actor || source.disposition !== attacker.disposition
      || !workflow.activity.hasAttack || !ditem.isHit) return;
  const roll = await rollUtils.damageRoll("2d8", effect, { workflow, type: "psychic", isCritical: workflow.isCritical });
  await documentUtils.deleteEmbeddedDocuments(targetToken.actor, "ActiveEffect", [effect.id]);
  workflowUtils.modifyDamageAppliedFlat(ditem, roll.total, { type: "psychic", multiplier: "auto" });
}

export const ordersWrath = {
  name: "秩序之怒", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorDamageComplete", macro: curse, priority: 100 },
    { pass: "targetDamageBonuses", macro: damage, priority: 100 }
  ]
};
