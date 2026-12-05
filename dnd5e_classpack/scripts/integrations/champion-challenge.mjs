const identifier = "channel-divinity-champion-challenge";

function casterFor(effect, target) {
  const actor = effect.getSourceActor();
  return target.parent.tokens.find(token => token.actor === actor);
}

function incapacitated(actor) {
  return actor.statuses.has("dead") || MidiQOL.checkIncapacitated(actor, false);
}

function ended(caster, target) {
  return !caster || incapacitated(caster.actor) || !cat.utils.tokenUtils.isWithinDistance(caster, target, 30);
}

async function removeTargetMark({ document: effect, token }) {
  if (!token || !ended(casterFor(effect, token), token)) return;
  await cat.utils.documentUtils.deleteEmbeddedDocuments(effect.parent, "ActiveEffect", [effect.id]);
}

async function removeCasterMarks({ document: feature, token }) {
  const caster = token ?? cat.utils.actorUtils.getFirstToken(feature.actor);
  if (!caster) return;
  const removed = new Set();
  for (const target of caster.parent.tokens) {
    const expired = target.actor?.effects.filter(effect => !removed.has(effect.uuid)
      && effect.flags.cat?.identifier === identifier && effect.getSourceActor() === feature.actor
      && ended(casterFor(effect, target), target));
    if (!expired?.length) continue;
    for (const effect of expired) removed.add(effect.uuid);
    await cat.utils.documentUtils.deleteEmbeddedDocuments(target.actor, "ActiveEffect", expired.map(effect => effect.id));
  }
}

async function onCasterEffect(event) {
  if (incapacitated(event.document.actor)) await removeCasterMarks(event);
}

async function onMove(event) {
  if (event.document.documentName === "ActiveEffect") await removeTargetMark(event);
  else await removeCasterMarks(event);
}

export function registerChampionChallenge() {
  Hooks.on("preMoveToken", (target, move) => {
    for (const effect of target.actor?.effects ?? []) {
      if (!effect.active || effect.flags.cat?.identifier !== identifier) continue;
      const caster = casterFor(effect, target);
      if (ended(caster, target)) continue;
      const { grid } = target.parent;
      const limit = cat.utils.distanceUtils.toRangeUnits(target.parent, 30) + grid.distance / 100;
      const occupied = (token, spot) => grid.isGridless ? [{ ...token.getCenterPoint(spot), elevation: spot.elevation }]
        : token.getOccupiedGridSpaceOffsets(spot).map(offset => ({ ...grid.getCenterPoint(offset), elevation: spot.elevation }));
      const cells = occupied(caster, { x: caster.x, y: caster.y, elevation: caster.elevation });
      const distance = spot => Math.min(...cells.flatMap(cell => occupied(target, spot).map(other => grid.measurePath([cell, other]).distance)));
      const boundary = Math.max(limit, distance({ x: target.x, y: target.y, elevation: target.elevation }));
      if (move.waypoints.some(spot => !["catForce", "displace", "fall"].includes(spot.action)
          && !CONFIG.Token.movement.actions[spot.action]?.teleport && distance(spot) > boundary)) {
        ui.notifications.warn("捍卫挑战：不能主动离开挑战者 30 尺范围。");
        return false;
      }
    }
  });
}

export const championChallenge = {
  name: "引导神力：捍卫挑战", rules: "2014", version: "1.0.0",
  move: [
    { pass: "actorMoved", macro: onMove, priority: 80 },
    { pass: "actorTokenDeleted", macro: removeCasterMarks, priority: 80 }
  ],
  effect: [
    { pass: "actorCreated", macro: onCasterEffect, priority: 80 },
    { pass: "actorUpdated", macro: onCasterEffect, priority: 80 }
  ]
};
