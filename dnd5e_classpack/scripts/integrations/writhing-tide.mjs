async function endWrithingTide({document: feature, effect}) {
  if (!effect.active || !feature.actor.statuses.has("incapacitated")) return;
  const flight = cat.utils.documentUtils.getEffectByIdentifier(feature.actor, "writhing-tide-flight");
  if (flight) await cat.utils.documentUtils.deleteDocument(flight);
}

export const writhingTide = {
  name: "翻腾浪涌", rules: "2014", version: "1.0.0",
  effect: [
    {pass: "actorCreated", macro: endWrithingTide, priority: 100},
    {pass: "actorUpdated", macro: endWrithingTide, priority: 100}
  ]
};
