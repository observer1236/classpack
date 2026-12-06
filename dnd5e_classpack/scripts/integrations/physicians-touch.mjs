const curable = ["blinded", "deafened", "paralyzed", "poisoned", "stunned"];

async function cleanse({ document: feature, workflow }) {
  if (workflow.aborted || workflow.item.identifier !== "hand-of-healing") return;
  const [target] = workflow.targets.documents;
  if (!target) return;
  const choices = target.actor.effects.filter(effect => effect.active && effect.statuses.size === 1
    && curable.some(status => effect.statuses.has(status)));
  if (!choices.length) return;
  const { dialogUtils, queryUtils, documentUtils } = cat.utils;
  const selected = await dialogUtils.selectDocumentDialog(feature.name, "选择结束一个状态。", choices, {
    userId: queryUtils.firstOwner(workflow.actor, true)
  });
  if (selected) await documentUtils.deleteDocument(selected);
}

export const physiciansTouch = {
  name: "生死之触", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: cleanse, priority: 50 }]
};
