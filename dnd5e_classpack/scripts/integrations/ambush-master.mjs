async function ambushMasterHit({document: feature, workflow}) {
  const {effectUtils, documentUtils} = cat.utils;
  const combat = workflow.tokenDocument?.combatant?.combat;
  if (combat?.round !== 1 || !workflow.hitTargets.count || workflow.aborted
      || feature.flags.cat?.ambushCombat === combat.id) return;
  const [target] = workflow.hitTargets.documents;
  const template = feature.effects.find(effect => effect.flags.cat?.identifier === "ambush-master-hit");
  const data = documentUtils.getEffectData(feature, template.id);
  data.system.origin.actor = workflow.actor.uuid;
  const [effect] = await effectUtils.createEffects(target.actor, [data]) ?? [];
  if (effect) await documentUtils.setFlag(feature, "cat", "ambushCombat", combat.id);
}

export const ambushMaster = {
  name: "伏击大师", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorAttackRollComplete", macro: ambushMasterHit, priority: 200}]
};
