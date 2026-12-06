function isBlackTentacles(item) {
  return item.type === "spell" && item.identifier === "black-tentacles";
}

async function gainTemporaryHP({ workflow }) {
  if (workflow.aborted || !isBlackTentacles(workflow.item)) return;
  const { activity, workflowOptions } = workflow;
  if (activity.midiProperties.automationOnly || activity.flags.cat?.hidden
      || activity.isOverTimeFlag || workflowOptions.isOverTime) return;
  if (workflow.outcome !== "ok" && workflow.outcome !== "manualSaves") return;
  await workflow.actor.applyTempHP(workflow.actor.classes.warlock.system.levels);
}

export function registerGraspingTentaclesProtection() {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    const update = changes.system?.attributes?.hp;
    if (!update) return;
    const hp = actor.system.attributes.hp;
    if (!(update.value < hp.value || update.temp < hp.temp)) return;
    if (!actor.identifiedItems?.get("feat:grasping-tentacles")?.size) return;

    const { effects, items } = actor.concentration;
    if (effects.size !== 1 || items.size !== 1 || !isBlackTentacles(items.values().next().value)) return;

    options.dnd5e ??= {};
    options.dnd5e.concentrationCheck = false;
  });
}

export const graspingTentacles = {
  name: "擒握触手",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: gainTemporaryHP, priority: 50 }]
};
