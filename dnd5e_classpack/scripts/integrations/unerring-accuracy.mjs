import { isKenseiWeapon } from "./kensei.mjs";

function isMonkWeapon(actor, item) {
  if (item.type !== "weapon") return false;
  const type = item.system.type;
  const properties = item.system.properties;
  return isKenseiWeapon({ actor, item }) || type.baseItem === "shortsword" || type.baseItem === "unarmed"
    || (type.value === "simpleM" && !properties.has("hvy") && !properties.has("two"));
}

async function reroll({ document: feature, workflow }) {
  const { combatUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const { actor, item, tokenDocument: token, attackRoll } = workflow;
  if (!token || !attackRoll || !token.combatant || !combatUtils.isOwnTurn(token)
      || !workflowUtils.isAttackType(workflow, "weaponAttack") || !isMonkWeapon(actor, item)
      || workflow.targets.count !== 1 || workflow.isCritical) return;
  const [target] = workflow.targets.documents;
  const cover = tokenUtils.checkCover(token, target, { activity: workflow.activity });
  const ac = target.actor.system.attributes.ac.value + cover;
  if (cover >= 999 || (!workflow.isFumble && attackRoll.total >= ac)) return;
  const combat = tokenUtils.getCombatData(token);
  const stamps = feature.flags.cat?.unerringAccuracy ?? [];
  if (combatUtils.isStampedThisTurn(stamps, token.id, combat)) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "重掷这次失手的武僧武器攻击？必须使用新结果。", { userId })) return;
  const roll = await attackRoll.reroll();
  await workflow.setAttackRoll(roll);
  await cat.utils.documentUtils.update(feature, {
    "flags.cat.unerringAccuracy": combatUtils.addTurnStamp(stamps, token.id, combat)
  });
}

export const unerringAccuracy = {
  name: "精妙剑法", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorAttackRollMissedBonuses", macro: reroll, priority: 100 }]
};
