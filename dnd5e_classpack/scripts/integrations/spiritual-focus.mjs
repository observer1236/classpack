function focusBonus({ document: feature, workflow, DamageBonus }) {
  const { actor, item, activity, workflowOptions } = workflow;
  if (workflow.aborted || item.type !== "spell" || item.system.classIdentifier !== "bard"
      || (actor.classes.bard?.system.levels ?? 0) < 6) return;
  if (workflowOptions.isOverTime || activity.isOverTimeFlag) return;

  const { documentUtils, workflowUtils } = cat.utils;
  const spellGroup = workflowOptions["chris-premades"]?.multiSingleTarget?.rollID;
  const splitOrigin = workflowOptions.attackSplit ? workflow.chatCard?.system.origin : null;
  const castCard = spellGroup ? fromUuidSync(spellGroup.split("|").at(-1))
    : typeof splitOrigin === "string" ? game.messages.get(splitOrigin) : splitOrigin;
  if (castCard?.getFlag("cat", "spiritualFocusUsed")) return;
  if (!spellGroup && !splitOrigin && (activity.midiProperties.automationOnly || activity.flags.cat?.hidden)) return;

  const types = [...workflowUtils.getDamageTypes(workflow.damageRolls)]
    .filter(type => type === "healing" || Object.hasOwn(CONFIG.DND5E.damageTypes, type));
  const targets = activity.hasAttack ? workflow.hitTargets : workflow.targets;
  if (!types.length || !targets.count) return;

  const bonus = new DamageBonus(feature, { formula: "1d6", type: types, allowCritical: false });
  bonus.targetOptions = targets.documents;
  bonus.targets = targets.documents;
  if (castCard) bonus.withOnUse(() => documentUtils.setFlag(castCard, "cat", "spiritualFocusUsed", true));
  return bonus;
}

export const spiritualFocus = {
  name: "精魂法器",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorOptionalBonusDamage", macro: focusBonus, priority: 250 }]
};
