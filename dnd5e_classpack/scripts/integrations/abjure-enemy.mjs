const identifier = "channel-divinity-abjure-enemy";
const slow = "abjure-enemy-half-speed";

async function prepareSave({document: feature, workflow}) {
  const {actorUtils, workflowUtils} = cat.utils;
  const eligible = workflow.targets.documents.filter(target =>
    target.actor && !actorUtils.checkTrait(target.actor, "ci", "frightened"));
  if (eligible.length !== workflow.targets.count) {
    workflow.targets = new Set(eligible);
    workflow.hitTargets = new Set(eligible);
  }
  workflow.workflowOptions.ignoreUserTargets = true;
  for (const target of eligible) {
    if (["fiend", "undead"].includes(actorUtils.typeOrRace(target.actor))) {
      workflowUtils.grantRollModifier(workflow, "dis", target.id, identifier, feature.name);
    }
  }
}

async function slowOnSuccess({document: feature, workflow}) {
  const {documentUtils, effectUtils} = cat.utils;
  if (workflow.aborted || !workflow.saves.count) return;
  const template = documentUtils.getEffectByIdentifier(feature, slow);
  for (const target of workflow.saves.documents) {
    const effect = documentUtils.getEffectData(feature, template.id);
    effect.system.origin.activity = workflow.activity.uuid;
    await effectUtils.createEffects(target.actor, [effect]);
  }
}

export const abjureEnemy = {
  name: "破胆斥喝", rules: "2014", version: "1.0.0",
  roll: [
    {pass: "itemTargeting", macro: prepareSave, priority: 100},
    {pass: "itemSavesComplete", macro: slowOnSuccess, priority: 100}
  ]
};
