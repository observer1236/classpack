import { isAllyInRangeWhoCanSeeOrHear } from "./fighter-feature-utils.mjs";

async function rally({ document: feature, workflow }) {
  const caster = workflow.tokenDocument;
  if (!caster || workflow.aborted || workflow.item.identifier !== "second-wind") return;
  const { dialogUtils, queryUtils, workflowUtils } = cat.utils;
  const allies = caster.parent.tokens.filter(token => isAllyInRangeWhoCanSeeOrHear(caster, token));
  if (!allies.length) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  const selection = await dialogUtils.selectTargetDialog(feature.name, "选择最多三名恢复生命值的友方生物。",
    allies, { type: "multiple", maxAmount: 3, userId });
  if (!selection?.result?.length) return;
  const activity = feature.system.activities.find(entry => entry.type === "heal");
  await workflowUtils.completeActivityUse(activity, selection.result, { userId, spellSlot: false,
    options: { workflowOptions: { targetConfirmation: "none", ignoreUserTargets: true } } });
}

export const rallyingCry = {
  name: "重整姿态", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: rally, priority: 100 }]
};
