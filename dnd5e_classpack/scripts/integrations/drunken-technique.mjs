async function grantMovement({ document: feature, workflow }) {
  if (workflow.aborted) return;
  const { activity, actor, item, tokenDocument } = workflow;
  const identifiers = [activity.identifier, activity.midiProperties.identifier, item.identifier];
  if (!identifiers.includes("flurry-of-blows")) return;
  if (actor.effects.some(effect => effect.active && effect.flags.cat?.identifier === "drunken-technique")) return;

  const { documentUtils, effectUtils } = cat.utils;
  const effect = documentUtils.getEffectData(feature, feature.effects.contents[0].id);
  if (!tokenDocument?.combatant) effect.duration = { units: "seconds", value: 6, expiry: null };
  await effectUtils.createEffects(actor, [effect]);
}

export const drunkenTechnique = {
  name: "醉拳技巧",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorPreambleComplete", macro: grantMovement, priority: 50 }]
};
