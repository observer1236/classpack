async function selectMistyCompanion({document: feature, workflow}) {
  const {dialogUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const caster = workflow.tokenDocument;
  if (!caster || workflow.item.identifier !== "misty-step") return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  const nearby = tokenUtils.findNearby(caster, 5).filter(token => tokenUtils.canSee(caster, token))
    .sort((a, b) => Number(b.disposition === caster.disposition) - Number(a.disposition === caster.disposition));
  const choices = nearby.length ? await dialogUtils.selectTargetDialog(feature.name,
    "选择一名自愿同行的生物，也可以取消选择并独自传送。", nearby, {
      userId, type: "one", skipDeadAndUnconscious: false
    }) : null;
  if (!choices?.result) return;
  workflowUtils.setWorkflowProperty(workflow, "mistyWanderer", {
    companion: choices.result.id, x: caster.x, y: caster.y, level: caster.level, elevation: caster.elevation
  });
}

async function placeMistyCompanion({document: feature, workflow}) {
  const {queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const caster = workflow.tokenDocument;
  const selection = workflowUtils.getWorkflowProperty(workflow, "mistyWanderer");
  if (workflow.aborted || !caster || !selection) return;
  const moved = ["x", "y", "level", "elevation"].some(key => caster[key] !== selection[key]);
  const companion = moved && caster.parent.tokens.get(selection.companion);
  if (!companion) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  await tokenUtils.teleportToken(companion, {
    range: 5, centerpoint: caster.getCenterPoint(), sightToken: caster, requireSight: false, userId
  });
}

export const mistyWanderer = {
  name: "雾行漫游", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorPreambleComplete", macro: selectMistyCompanion, priority: 40},
    {pass: "actorRollFinished", macro: placeMistyCompanion, priority: 250}]
};
