import {chooseWeaponAttack, equippedWeaponAttacks} from "./fighter-feature-utils.mjs";

export async function chooseAttack(feature, token, targets) {
  const {dialogUtils, queryUtils} = cat.utils;
  const userId = queryUtils.firstOwner(feature.actor, true);
  const attack = await chooseWeaponAttack(feature, equippedWeaponAttacks(feature.actor), userId);
  if (!attack) return;
  const options = (targets ?? token.parent.tokens.contents).filter(target => target !== token && target.actor
    && !MidiQOL.checkDefeated(target.actor) && MidiQOL.checkActivityRange(attack, token, [target], false).result !== "fail");
  if (!options.length) return;
  const selection = await dialogUtils.selectTargetDialog(feature.name, "选择攻击目标", options, {
    userId, type: "one", coverToken: token
  });
  if (!selection?.result) return;
  return {attack, target: selection.result, userId};
}

export async function rollWeapon({attack, target, userId}, origin) {
  const {workflowUtils} = cat.utils;
  const options = {};
  workflowUtils.setWorkflowProperty(options, "followupAttack", origin);
  return await workflowUtils.completeActivityUse(attack, [target], {
    userId, options, spellSlot: false, config: {consume: {action: false}}
  });
}
