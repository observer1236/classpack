async function skirmisherTurn({document: feature, token: enemy}) {
  const {actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  if (game.modules.get("chris-premades")?.active
      && cat.lib.constants.macros.getFnMacros("chris-premades", "all", "useOnEvent", "combat", "nearbyTurnEnd")) return;
  const token = actorUtils.getTokens(feature.actor).find(token => token !== enemy && token.parent === enemy.parent
    && tokenUtils.isEnemy(token, enemy) && tokenUtils.isWithinDistance(token, enemy, 5));
  if (!token || actorUtils.hasUsedReaction(feature.actor)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "使用反应，移动至多一半速度？", {userId})) return;
  const action = feature.system.activities.find(activity => activity.activation.type === "reaction");
  await workflowUtils.completeActivityUse(action, [enemy], {userId, spellSlot: false});
}

async function skirmisherMove({document: feature, workflow}) {
  const {actorUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const token = workflow.tokenDocument;
  const range = actorUtils.getSpeed(feature.actor, "walk") / 2;
  if (workflow.aborted) return;
  if (!token || !range) return workflowUtils.restoreActionEconomy(workflow);
  const userId = queryUtils.firstOwner(feature.actor, true);
  const destination = await tokenUtils.aimDestinationAs(userId, token, {range, requireSight: false});
  if (!destination || destination.cancelled) return workflowUtils.restoreActionEconomy(workflow);
  const {x, y, elevation} = token;
  await tokenUtils.moveToken(token, [{x: destination.x, y: destination.y, elevation: destination.elevation,
    level: destination.level, action: "catForce"}], {constrainOptions: {ignoreTokens: false}});
  if (token.x === x && token.y === y && token.elevation === elevation) await workflowUtils.restoreActionEconomy(workflow);
}

export const skirmisher = {
  name: "散兵战术", rules: "2014", version: "1.0.0",
  combat: [{pass: "nearbyTurnEnd", macro: skirmisherTurn, priority: 100, distance: 5,
    dispositions: ["enemy"], disabled: ["incapacitated"]}],
  roll: [{pass: "itemRollFinished", macro: skirmisherMove, priority: 150}]
};
