function validateTargets({ document: feature, workflow }) {
  const cast = feature.system.activities.get("moonFireCast0001");
  if (workflow.item.getFlag("dnd5e", "cachedFor") !== cast.relativeUUID) return;

  const targets = workflow.targets.documents;
  if (targets.length < 2) return;
  if (targets.length === 2 && cat.utils.tokenUtils.isWithinDistance(targets[0], targets[1], 5, { wallsBlock: false })) return;

  ui.notifications.warn("月火最多选择两个生物，且两者必须相距 5 尺以内。");
  workflow.aborted = true;
  return true;
}

export const moonFire = {
  name: "月火",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorPreambleComplete", macro: validateTargets, priority: 50 }]
};
