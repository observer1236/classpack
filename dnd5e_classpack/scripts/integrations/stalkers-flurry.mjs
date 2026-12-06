import {chooseAttack, rollWeapon} from "./ranger-rogue-weapon-attacks.mjs";

const pendingAttacks = new WeakSet();

async function stalkersFlurryMiss({document: feature, workflow}) {
  const {combatUtils, dialogUtils, documentUtils, queryUtils, workflowUtils} = cat.utils;
  const token = workflow.tokenDocument;
  if (pendingAttacks.has(feature) || !feature.system.uses.value || !token?.combatant || !combatUtils.isOwnTurn(token)
      || workflow.aborted || !workflow.attackRoll
      || workflow.hitTargets.count || !workflow.targets.count || !workflowUtils.isAttackType(workflow, "weaponAttack")) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "追加一次武器攻击？", {userId})) return;
  const selected = await chooseAttack(feature, token);
  if (!selected || pendingAttacks.has(feature) || !feature.system.uses.value || !combatUtils.isOwnTurn(token)) return;
  const spent = feature.system.uses.spent + 1;
  pendingAttacks.add(feature);
  let charged, attack;
  try {
    charged = await documentUtils.update(feature, {"system.uses.spent": spent});
    if (charged) attack = await rollWeapon(selected, "stalkers-flurry");
  } finally {
    pendingAttacks.delete(feature);
    if (charged && (!attack?.attackRoll || attack.aborted) && feature.system.uses.spent === spent) {
      await documentUtils.update(feature, {"system.uses.spent": spent - 1});
    }
  }
}

export const stalkersFlurry = {
  name: "追猎如风", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorRollFinished", macro: stalkersFlurryMiss, priority: 200}]
};
