async function spectralDefenseDamage({document: feature, workflow, targetToken, ditem}) {
  const {actorUtils, dialogUtils, queryUtils, workflowUtils} = cat.utils;
  if (!workflow.activity.hasAttack || !ditem.isHit) return;
  const types = ditem.calculatedDamages.filter(entry => entry.value > 0 && CONFIG.DND5E.damageTypes[entry.type]);
  if (!types.length) return;
  const key = "spectralDefense." + targetToken.id;
  const protectedAgainst = workflowUtils.getWorkflowProperty(workflow, key);
  if (!protectedAgainst) {
    if (feature.actor.statuses.has("incapacitated") || actorUtils.hasUsedReaction(feature.actor)) return;
    const userId = queryUtils.firstOwner(feature.actor, true);
    if (!await dialogUtils.confirm(feature.name, "使用反应，获得对这次攻击伤害类型的抗性？", {userId})) return;
    await actorUtils.setReactionUsed(feature.actor);
    workflowUtils.setWorkflowProperty(workflow, key, true);
    const {effectUtils} = cat.utils;
    const damageTypes = new Set([...(workflow.damageRolls ?? []), ...(workflow.otherDamageRolls ?? []),
      ...(workflow.bonusDamageRolls ?? [])].map(roll => roll.options.type).filter(type => CONFIG.DND5E.damageTypes[type]));
    types.forEach(entry => damageTypes.add(entry.type));
    await effectUtils.createEffects(feature.actor, [{
      name: feature.name, img: feature.img, type: "base", transfer: false,
      duration: {value: 0, units: "turns", expiry: "turnEnd"},
      system: {origin: {item: feature.uuid}, changes: [...damageTypes].map(value => ({
        key: "system.traits.dr.value", type: "add", phase: "initial", value
      }))}
    }]);
  }
  workflowUtils.damageMultiplier(ditem, types.map(({type}) => ({type, multiplier: "resistance"})));
}

export const spectralDefense = {
  name: "灵体防御", rules: "2014", version: "1.0.0",
  roll: [{pass: "targetDamagePercentReductions", macro: spectralDefenseDamage, priority: 200, disabled: ["incapacitated"]}]
};
