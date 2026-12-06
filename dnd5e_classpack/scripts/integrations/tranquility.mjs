async function restoreSanctuary({ document: feature, actor }) {
  const { actorUtils, workflowUtils } = cat.utils;
  const token = actorUtils.getFirstToken(actor);
  if (!token) return;
  const action = feature.system.activities.find(activity => activity.type === "cast");
  await workflowUtils.completeActivityUse(action, [token], { consumeResources: true, spellSlot: false });
}

export const tranquility = {
  name: "宁神境", rules: "2014", version: "1.0.0",
  rest: [{ pass: "actorLong", macro: restoreSanctuary, priority: 50 }]
};
