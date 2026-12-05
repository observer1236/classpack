async function useDash({ workflow }) {
  const { compendiumUtils, workflowUtils } = cat.utils;
  const dash = await compendiumUtils.getDocumentByIdentifier("chris-premades.CPRMisc2014", "dash", { object: true });
  if (!dash) return;

  for (const activity of Object.values(dash.system.activities)) {
    activity.activation.type = "special";
  }

  await workflowUtils.syntheticItemDataRoll(dash, workflow.actor, [], {
    consumeResources: false, spellSlot: false
  });
}

export const battleragerCharge = {
  name: "战狂冲锋",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "activityRollFinished", macro: useDash, priority: 50 }]
};
