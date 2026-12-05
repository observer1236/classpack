import { wearsSpikedArmor } from "./battlerager-armor.mjs";

async function retaliate({ document: feature, workflow, token: attacker, sourceToken: defender }) {
  const { tokenUtils, workflowUtils } = cat.utils;
  const { actor } = feature;
  if (workflow.aborted || !attacker || !workflowUtils.isAttackType(workflow, "meleeAttack")
    || !workflow.hitTargets.documents.some(target => target.uuid === defender.uuid)
    || !actor.flags["chris-premades"]?.raging || MidiQOL.checkIncapacitated(actor, false)
    || !wearsSpikedArmor(actor) || !tokenUtils.isWithinDistance(defender, attacker, 5)) return;

  const damage = feature.system.activities.find(activity => activity.type === "damage");
  await workflowUtils.syntheticActivityRoll(damage, [attacker], {
    consumeResources: false, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const spikedRetribution = {
  name: "钉刺反冲",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "targetAttackRollComplete", macro: retaliate, priority: 200 }]
};
