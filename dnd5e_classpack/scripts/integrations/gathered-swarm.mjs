const swarmPending = new WeakSet();
const rollOptions = {workflowOptions: {targetConfirmation: "none", ignoreUserTargets: true}};

async function applySwarmStatus(actor, id, origin, duration) {
  const status = CONFIG.statusEffects.find(status => status.id === id);
  await cat.utils.effectUtils.createEffects(actor, [{
    name: game.i18n.localize(status.name), img: status.img, type: "base", transfer: false,
    statuses: [id], origin, duration
  }]);
}

async function moveWithSwarm(source, token, range, userId) {
  const {distanceUtils, tokenUtils} = cat.utils;
  const aimed = await tokenUtils.aimDestinationAs(userId, token, {range, requireSight: false});
  if (!aimed || aimed.cancelled) return false;
  const destination = {...aimed, elevation: token.elevation, level: token.level};
  const start = token.getCenterPoint();
  const distance = distanceUtils.measureDistance(token.parent, [start, token.getCenterPoint(destination)]);
  if (distance <= 0 || distance > range || (token === source && distance !== range)) return false;
  await tokenUtils.displaceToken(token, {sourceToken: source, destination, range});
  return distanceUtils.measureDistance(token.parent, [start, token.getCenterPoint()]) > 0;
}

async function gatheredSwarmHit({document: feature, workflow}) {
  const {actorUtils, combatUtils, dialogUtils, documentUtils, itemUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  const source = workflow.tokenDocument;
  const hits = workflow.hitTargets.union(workflow.hitTargetsEC).documents.filter(token => token.actor);
  if (workflow.aborted || !workflow.attackRoll || !source?.combatant || !combatUtils.isOwnTurn(source)
    || !hits.length || swarmPending.has(feature)) return;
  const combat = tokenUtils.getCombatData(source);
  const stamps = feature.flags.cat?.gatheredSwarm ?? [];
  if (combatUtils.isStampedThisTurn(stamps, source.id, combat)) return;
  swarmPending.add(feature);
  try {
    const userId = queryUtils.firstOwner(feature.actor, true);
    const choice = await dialogUtils.buttonDialog(feature.name, "让集群做什么？",
      [["造成穿刺伤害", "damage"], ["移动命中的目标", "push"], ["移动自己", "move"]], {userId});
    if (!choice || !combatUtils.isOwnTurn(source)) return;
    const mighty = actorUtils.getItemByIdentifier(feature.actor, "mighty-swarm");
    if (choice === "move") {
      if (!await moveWithSwarm(source, source, 5, userId)) return;
      if (mighty) await applySwarmStatus(source.actor, "coverHalf", workflow.activity.uuid, {value: null, expiry: "sourceStart"});
    } else {
      const target = hits.length === 1 ? hits[0]
        : (await dialogUtils.selectTargetDialog(feature.name, "选择一个命中的目标", hits, {userId, type: "one"}))?.result;
      if (!target) return;
      const action = itemUtils.getActivityByIdentifier(feature, choice === "damage" ? "swarm-damage" : "swarm-push");
      const result = await workflowUtils.completeActivityUse(action, [target], {userId, spellSlot: false, options: rollOptions});
      if (!result || result.aborted) return;
      if (choice === "push" && result.failedSaves?.has(target)) {
        await moveWithSwarm(source, target, 15, userId);
        if (mighty && await dialogUtils.confirm(feature.name, "也让目标倒地？", {userId})) {
          await applySwarmStatus(target.actor, "prone", action.uuid);
        }
      }
    }
    await documentUtils.setFlag(feature, "cat", "gatheredSwarm", combatUtils.addTurnStamp(stamps, source.id, combat));
  } finally {
    swarmPending.delete(feature);
  }
}

export const gatheredSwarm = {
  name: "蜂聚集群", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorAttackRollComplete", macro: gatheredSwarmHit, priority: 200, disabled: ["incapacitated"]}]
};
