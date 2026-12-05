async function clearConditionsAtTurnStart({ document: activity }) {
  const { actor, item } = activity;
  const conditions = ["charmed", "frightened"].filter(status => actor.statuses.has(status));
  if (!conditions.length) return;

  const { dialogUtils, documentUtils, effectUtils, queryUtils, workflowUtils } = cat.utils;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(item.name, "消耗 1 枚灵能骰，结束造成魅惑或恐慌的效应？", { userId })) return;

  const result = await workflowUtils.syntheticActivityRoll(activity, [], {
    userId, consumeResources: true, spellSlot: false
  });
  if (!result || result.aborted) return;

  const effects = actor.appliedEffects.filter(effect => {
    const statuses = effectUtils.getConditions(effect);
    return effect.active && (statuses.has("charmed") || statuses.has("frightened"));
  });
  for (const effect of effects) await documentUtils.deleteDocument(effect);
}

export const guardedMind = {
  source: "dnd5e_classpack",
  identifier: "guarded-mind",
  name: "意念守护",
  rules: "2014",
  version: "1.0.0",
  combat: [{ pass: "actorTurnStart", macro: clearConditionsAtTurnStart, priority: 200 }]
};
