async function rerollFailedCheck({ document: feature, roll }) {
  if (!roll.isFailure || !roll.d20?.results.some(result => result.active)) return;

  const actor = feature.actor;
  const points = actor.identifiedItems.get("feat:font-of-magic")?.first();
  if (!points?.system.uses.value) return;

  const { dialogUtils, queryUtils, rollUtils, workflowUtils } = cat.utils;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "消耗 1 点术法点，重掷这次失败检定的 d20？", { userId })) return;

  const activity = feature.system.activities.find(activity => activity.type === "utility");
  const used = await workflowUtils.syntheticActivityRoll(activity, [], {
    userId,
    consumeResources: true,
    spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
  if (!used || used.aborted) return;

  const { minimum, maximum, reliableTalent, halflingLucky } = roll.options;
  const reroll = await new CONFIG.Dice.D20Roll("1d20", {}, {
    minimum, maximum, reliableTalent, halflingLucky
  }).evaluate();
  return rollUtils.replaceD20(roll, reroll.total);
}

const bonus = [{ pass: "actorBonus", macro: rerollFailedCheck, priority: 100 }];

export const magicalGuidance = {
  source: "dnd5e_classpack",
  identifier: "magical-guidance",
  name: "魔法指引",
  rules: "2014",
  version: "1.0.0",
  check: bonus,
  skill: bonus,
  tool: bonus
};
