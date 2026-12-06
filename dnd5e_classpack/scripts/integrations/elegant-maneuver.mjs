async function consumeElegantManeuver({document: effect, config, skillId, roll}) {
  if (!roll?.d20 || !isElegantCheck(skillId, config.ability)) return;
  await cat.utils.documentUtils.deleteDocument(effect);
}

function isElegantCheck(skillId, ability) {
  return (skillId === "acr" && ability === "dex") || (skillId === "ath" && ability === "str");
}

function elegantManeuverAdvantage({config, skillId, options}) {
  if (isElegantCheck(skillId, config.ability)) options.advantage = true;
}

export const elegantManeuver = {
  name: "优雅战技", rules: "2014", version: "1.0.0",
  skill: [{pass: "actorSituational", macro: elegantManeuverAdvantage, priority: 50},
    {pass: "actorPost", macro: consumeElegantManeuver, priority: 200}]
};
