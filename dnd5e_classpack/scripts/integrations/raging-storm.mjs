import { inStormAura, stormEnvironment } from "./storm-environment.mjs";

async function retaliate({ document: feature, workflow, token, sourceToken }, environment) {
  const { actor } = feature;
  if (stormEnvironment(actor) !== environment || workflow.aborted || !token
    || !actor.flags["chris-premades"]?.raging) return;
  const { actorUtils, dialogUtils, itemUtils, queryUtils, workflowUtils } = cat.utils;
  if (MidiQOL.checkIncapacitated(actor, false) || actorUtils.hasUsedReaction(actor)
    || !workflowUtils.isAttackType(workflow)) return;

  const hits = workflow.hitTargets.documents;
  const desert = environment === "desert";
  if (desert && (!hits.some(target => target.uuid === sourceToken?.uuid) || !inStormAura(sourceToken, token))) return;
  const candidates = desert ? [token] : hits.filter(target => target !== token && inStormAura(token, target));
  if (!candidates.length) return;
  const userId = queryUtils.firstOwner(actor, true);
  let target = candidates[0];
  if (candidates.length > 1) {
    const selection = await dialogUtils.selectTargetDialog(feature.name, "选择狂怒风暴的反应目标。", candidates, {
      userId, skipDeadAndUnconscious: false
    });
    target = selection?.result;
  } else if (!await dialogUtils.confirm(feature.name, `用反应对 ${target.name} 发动狂怒风暴？`, { userId })) return;
  if (!target || actorUtils.hasUsedReaction(actor)) return;

  const save = itemUtils.getActivityByIdentifier(feature, "raging-storm-" + environment);
  await workflowUtils.syntheticActivityRoll(save, [target], {
    userId, spellSlot: false, options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export async function freezeTundraTarget(actor, token) {
  const storm = actor.items.find(item => item.system.identifier === "raging-storm" && item.system.source.rules === "2014");
  if (!storm) return;
  const { dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const candidates = token.parent.tokens.filter(target => target.actor && target !== token
    && inStormAura(token, target) && tokenUtils.canSee(token, target));
  if (!candidates.length) return;
  const userId = queryUtils.firstOwner(actor, true);
  const selection = await dialogUtils.selectTargetDialog(storm.name, "选择一个可见的灵光内目标。", candidates, {
    userId, skipDeadAndUnconscious: false
  });
  if (!selection?.result) return;
  await workflowUtils.syntheticActivityRoll(itemUtils.getActivityByIdentifier(storm, "raging-storm-tundra"), [selection.result], {
    userId, spellSlot: false, options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const ragingStorm = {
  name: "狂怒风暴",
  rules: "2014",
  version: "1.0.0",
  roll: [
    { pass: "targetAttackRollComplete", macro: event => retaliate(event, "desert"), priority: 200 },
    { pass: "actorAttackRollComplete", macro: event => retaliate(event, "sea"), priority: 200 }
  ]
};
