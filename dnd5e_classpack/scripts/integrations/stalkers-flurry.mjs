import {chooseAttack, rollWeapon} from "./ranger-rogue-weapon-attacks.mjs";

async function stalkersFlurryMiss({document: feature, workflow}) {
  const {combatUtils, dialogUtils, documentUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const token = workflow.tokenDocument;
  if (!token?.combatant || !combatUtils.isOwnTurn(token) || workflow.aborted || !workflow.attackRoll
      || workflow.hitTargets.count || !workflow.targets.count || !workflowUtils.isAttackType(workflow, "weaponAttack")) return;
  const combat = tokenUtils.getCombatData(token);
  const key = "flags.cat.stalkersFlurry";
  const stamps = feature.flags.cat?.stalkersFlurry ?? [];
  if (combatUtils.isStampedThisTurn(stamps, token.id, combat)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "追加一次武器攻击？", {userId})) return;
  const selected = await chooseAttack(feature, token);
  if (!selected) return;
  await documentUtils.update(feature, {[key]: combatUtils.addTurnStamp(stamps, token.id, combat)});
  const attack = await rollWeapon(selected, "stalkers-flurry");
  if (!attack?.attackRoll || attack.aborted) await documentUtils.update(feature, {[key]: stamps});
}

export const stalkersFlurry = {
  name: "追猎如风", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorRollFinished", macro: stalkersFlurryMiss, priority: 200}]
};
