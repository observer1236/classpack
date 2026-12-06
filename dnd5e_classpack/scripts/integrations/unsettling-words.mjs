async function applyPenalty({ document: feature, workflow }) {
  const [target] = workflow.targets.documents;
  const penalty = workflow.utilityRoll?.total;
  if (workflow.aborted || !target || !penalty) return;
  const { documentUtils, effectUtils } = cat.utils;
  const template = feature.effects.find(effect => effect.flags.cat?.macros?.save?.some(macro => macro.identifier === "unsettling-words"));
  const data = documentUtils.getEffectData(workflow.activity, template.id);
  data.system.origin = { ...data.system.origin, actor: workflow.actor.uuid, activity: workflow.activity.uuid };
  data.system.changes = [{ key: "save", type: "dnd5e.bonus", phase: "initial", priority: 100, value: String(-penalty) }];
  await effectUtils.createEffects(target.actor, [data]);
}

async function consumePenalty({ document: effect }) {
  await cat.utils.documentUtils.deleteDocument(effect);
}

export const unsettlingWords = {
  name: "扰神之词", rules: "2014", version: "1.0.0",
  roll: [{ pass: "itemRollFinished", macro: applyPenalty, priority: 50 }],
  save: [{ pass: "actorPost", macro: consumePenalty, priority: 50 }]
};
