async function makeHit({ document: effect, hitData, workflow }) {
  const token = workflow.tokenDocument;
  if (workflow.aborted || hitData.isHit || hitData.isHitEC || !Number.isFinite(hitData.ac)
      || !token?.inCombat || token.combatant?.combat?.combatant?.id !== token.combatant.id) return;
  const { actorUtils, dialogUtils, effectUtils, queryUtils, workflowUtils } = cat.utils;
  if (!workflowUtils.isAttackType(workflow, "weaponAttack") || MidiQOL.checkIncapacitated(workflow.actor, false)) return;
  const origin = effectUtils.getOriginActivitySync(effect);
  const item = origin?.item ?? actorUtils.getItemByIdentifier(workflow.actor, "living-legend");
  const activityId = item?.system.activities.find(entry => entry.identifier === "living-legend-hit")?.id;
  if (!item?.system.activities.get(activityId)?.uses.value) return;

  const userId = queryUtils.firstOwner(workflow.actor, true);
  if (!await dialogUtils.confirm(effect.name, "把这次对 " + foundry.utils.escapeHTML(hitData.target.name) + " 的武器攻击改为命中？", { userId })) return;
  const activity = item.system.activities.get(activityId);
  if (!activity?.uses.value) return;
  const spent = await cat.utils.documentUtils.update(item, {
    ["system.activities." + activity.id + ".uses.spent"]: activity.uses.spent + 1
  });
  if (!spent) return;
  if (workflow.isFumble) workflow.tracker.fumble.setOverride(false, "living-legend", effect.name);
  workflowUtils.changeHit(workflow, hitData, true, { document: effect });
}

async function rerollSave({ document: effect, actor, roll }) {
  const { actorUtils, dialogUtils, queryUtils } = cat.utils;
  if (roll.isSuccess !== false || !Number.isFinite(roll.options.target) || roll.options.midiAutoResult || !roll.d20
      || actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(effect.name, "使用反应重骰这个失败的豁免，采用新结果？", { userId })
      || actorUtils.hasUsedReaction(actor)) return;
  const replacement = await roll.reroll();
  if (!replacement) return;
  await actorUtils.setReactionUsed(actor);
  return replacement;
}

export const livingLegend = {
  name: "现世传说",
  version: "1.0.0",
  rules: "2014",
  roll: [{ pass: "actorChangeHit", macro: makeHit, priority: 200 }],
  save: [{ pass: "actorBonus", macro: rerollSave, priority: 200 }]
};
