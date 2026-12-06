async function ward({ document: feature, workflow, hitData }, self) {
  if (!hitData.isHit) return;
  const { actor, system } = feature;
  const { activityUtils, actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils, rollUtils } = cat.utils;
  const target = hitData.target;
  if ((actor.uuid === target.actor.uuid) !== self || actorUtils.hasUsedReaction(actor)
      || MidiQOL.checkIncapacitated(actor, false)) return;
  const wielder = self ? target : actorUtils.getTokens(actor).find(token => token.parent === target.parent
    && tokenUtils.isWithinDistance(token, target, 5) && tokenUtils.canSee(token, target));
  if (!wielder || !actor.items.some(item => item.system.equipped && (item.type === "weapon"
    ? CONFIG.DND5E.weaponTypeMap[item.system.type.value] === "melee"
    : item.type === "equipment" && item.system.type.value === "shield"))) return;
  const activity = system.activities.find(entry => entry.type === "utility");
  if (!activityUtils.checkCosts(activity)) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "用反应保护 " + foundry.utils.escapeHTML(target.name) + "？", { userId })) return;
  const used = await workflowUtils.completeActivityUse(activity, [target], { userId, spellSlot: false,
    options: { workflowOptions: { targetConfirmation: "none", ignoreUserTargets: true, noProvokeReaction: true } } });
  const bonus = rollUtils.getRollsTotal(used?.utilityRolls ?? []);
  if (!bonus || used.aborted) return;
  workflowUtils.bonusAC(workflow, hitData, bonus, { document: feature });
  if (!hitData.isHit) return;
  const targets = workflowUtils.getWorkflowProperty(workflow, "wardingManeuver.targets") ?? [];
  workflowUtils.setWorkflowProperty(workflow, "wardingManeuver.targets", [...new Set([...targets, target.uuid])]);
}

function resist({ workflow, targetToken, ditem }) {
  if (!ditem.isHit) return;
  const { workflowUtils } = cat.utils;
  if (!workflowUtils.getWorkflowProperty(workflow, "wardingManeuver.targets")?.includes(targetToken.uuid)) return;
  const types = new Set(ditem.calculatedDamages.filter(part => part.value > 0 && part.type in CONFIG.DND5E.damageTypes
    && !part.active?.type?.resistance && !part.active?.type?.absorption).map(part => part.type));
  if (types.size) workflowUtils.damageMultiplier(ditem, [...types].map(type => ({ type, multiplier: "resistance" })));
}

export const wardingManeuver = {
  name: "守护战技", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "targetBonusAC", macro: args => ward(args, true), priority: 200 },
    { pass: "sceneBonusAC", macro: args => ward(args, false), priority: 200, thirdParty: true },
    { pass: "sceneDamagePercentReductions", macro: resist, priority: 150 }
  ]
};
