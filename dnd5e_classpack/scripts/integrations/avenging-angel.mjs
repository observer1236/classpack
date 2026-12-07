const identifier = "avenging-angel";
const saveAction = "threat-aura-save";

function threatAura() {
  return [{
    id: identifier, radius: 30, dispositions: ["enemy"], walls: true, enterOnCreate: false,
    triggers: [{event: "enter", activity: saveAction}, {event: "turnStart", activity: saveAction}]
  }];
}

function threatInBattle(feature, target) {
  if (!target?.actor) return;
  const combat = target.combatant?.combat ?? game.combat;
  if (!combat?.started || (combat.scene && combat.scene !== target.parent)) return;
  const {actorUtils, documentUtils} = cat.utils;
  if (actorUtils.checkTrait(target.actor, "ci", "frightened")) return;
  const effect = documentUtils.getEffectByIdentifier(feature.actor, identifier);
  if (!effect?.active) return;
  const stamp = effect.flags.cat?.threatened;
  const targets = stamp?.combatId === combat.id ? stamp.targets : [];
  const key = target.actor.uuid;
  if (!targets.includes(key)) return {combat, effect, targets, key};
}

function canRollThreat({document: feature, activity, config}) {
  if (activity.identifier !== saveAction) return;
  const [target] = cat.utils.workflowUtils.getPreTargetingTargets(config);
  if (!threatInBattle(feature, target)) return true;
  if (config.workflow) config.workflow.workflowOptions.allowIncapacitated = true;
}

async function rememberThreat({document: feature, workflow}) {
  if (workflow.aborted || workflow.activity.identifier !== saveAction) return;
  const [target] = workflow.targets.documents;
  if (!target || (!workflow.saves.has(target) && !workflow.failedSaves.has(target))) return;
  const stamp = threatInBattle(feature, target);
  if (!stamp) return;
  const {combat, effect, targets, key} = stamp;
  await cat.utils.documentUtils.setFlag(effect, "cat", "threatened", {combatId: combat.id, targets: [...targets, key]});
}

export const avengingAngel = {
  name: "复仇天使", rules: "2014", version: "1.0.0",
  aura: [{pass: "descriptor", macro: threatAura, priority: 100}],
  roll: [
    {pass: "itemPreTargeting", macro: canRollThreat, priority: 100},
    {pass: "itemSavesComplete", macro: rememberThreat, priority: 100}
  ]
};
