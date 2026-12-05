export function wearsSpikedArmor(actor) {
  const armor = actor.system.attributes.ac.equippedArmor?.system;
  return /(?:^|-)spiked-armor(?:-|$)/.test(armor?.identifier ?? "") || armor?.type.baseItem === "spiked-armor";
}

async function grappleDamage({ document: feature, workflow }) {
  if (workflow.aborted || workflow.item.system.identifier !== "grapple"
    || workflow.activity.identifier !== "grapple" || workflow.activity.type !== "check"
    || !workflow.failedSaves.count || !wearsSpikedArmor(feature.actor)) return;

  const damage = feature.system.activities.find(activity => activity.type === "damage");
  await cat.utils.workflowUtils.syntheticActivityRoll(damage, workflow.failedSaves.documents, {
    consumeResources: false, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const battleragerArmor = {
  name: "战狂装甲",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: grappleDamage, priority: 200 }]
};
