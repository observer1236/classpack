const abilities = new Set(["int", "wis", "cha"]);

async function rebuke({ document: feature, workflow }) {
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const { actor } = feature;
  const { tokenDocument: attacker, saves } = workflow;
  const paladin = actorUtils.getFirstToken(actor);
  if (!paladin || !attacker || actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const saveAbilities = Array.from(workflow.activity.save?.ability ?? []);
  if (!saveAbilities.length || !saveAbilities.every(ability => abilities.has(ability))) return;
  const savers = saves.documents.filter(token => token.actor === actor
    || (tokenUtils.isWithinDistance(paladin, token, 30) && tokenUtils.canSee(paladin, token)));
  if (!savers.length) return;

  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "使用反应，对迫使" + foundry.utils.escapeHTML(savers[0].name)
      + "豁免的生物造成力场伤害？", { userId }) || actorUtils.hasUsedReaction(actor)) return;
  await workflowUtils.syntheticActivityRoll(feature.system.activities.get("dnd5eactivity000"), [attacker], {
    userId, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none", noProvokeReaction: true } }
  });
}

export const vigilantRebuke = {
  name: "警戒呵斥", rules: "2014", version: "1.0.0",
  roll: [{ pass: "sceneSavesComplete", macro: rebuke, priority: 100, thirdParty: true }]
};
