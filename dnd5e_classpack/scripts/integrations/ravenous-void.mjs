async function placeRavenousVoid({ document: inner }) {
  const cast = cat.utils.regionUtils.getActivity(inner);
  const save = cast?.item?.system.activities.find(
    activity => activity.type === "save" && activity.name === "牵引豁免"
  );
  if (!inner || !save) return ui.notifications.warn("找不到内圈或「牵引豁免」活动。");

  const scene = inner.parent;
  if (scene.regions.some(r => r.flags.dnd5e_classpack?.ravenousVoidCore === inner.uuid)) return;
  const { x, y, radius } = cat.utils.regionUtils.getArea(inner);
  const source = `
    if (game.users.activeGM && game.users.activeGM.id !== game.user.id) return;
    const target = event.data.token;
    if (!target?.actor) return;
    const { ravenousVoidCore, ravenousVoidSave } = region.flags.dnd5e_classpack;
    const inner = await fromUuid(ravenousVoidCore);
    const save = await fromUuid(ravenousVoidSave);
    if (!inner || !save) return;

    const result = await cat.utils.workflowUtils.completeActivityUse(save, [target], {
      spellSlot: false, consumeResources: false,
      options: { ignoreUserTargets: true, proceedChecks: { checkComponents: false } }
    });
    if (!result?.failedSaves?.documents?.some(t => t.uuid === target.uuid)) return;
    if (!scene.regions.has(inner.id) || !target.testInsideRegion(region)) return;

    const { isOccupied, displaceToken } = cat.utils.tokenUtils;
    const center = cat.utils.regionUtils.getArea(inner);
    const start = target.getMovementOrigin();
    const dx = center.x - start.x;
    const dy = center.y - start.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.01) return;

    const step = scene.grid.type === CONST.GRID_TYPES.GRIDLESS ? 1 : scene.grid.size / 4;
    const samples = Math.ceil(distance / step);
    const checked = new Set();
    let destination;
    let nearest = distance;

    for (let index = samples; index > 0; index--) {
      const fraction = index / samples;
      const { x, y } = target.getSnappedPosition({
        x: target.x + dx * fraction,
        y: target.y + dy * fraction
      });
      const key = x + "," + y;
      if (checked.has(key)) continue;
      checked.add(key);

      const point = { x, y, elevation: target.elevation, level: target.level };
      const snapped = target.getMovementOrigin(point);
      const progress = ((snapped.x - start.x) * dx + (snapped.y - start.y) * dy) / distance;
      if (progress <= 0 || progress > distance + 0.01) continue;

      const remaining = Math.hypot(center.x - snapped.x, center.y - snapped.y);
      if (remaining >= nearest || isOccupied(target, point)) continue;
      if (target.object?.checkCollision(snapped, { origin: start, type: "move", mode: "any" })) continue;

      destination = point;
      nearest = remaining;
      if (nearest < 0.01) break;
    }

    if (destination) await displaceToken(target, { destination });
  `;

  await cat.utils.documentUtils.createEmbeddedDocuments(scene, "Region", [{
    name: "饕餮虚空：引力范围",
    shapes: [{ type: "circle", x, y, radius: radius * 6 }],
    levels: Array.from(inner.levels),
    elevation: inner.toObject().elevation,
    visibility: CONST.REGION_VISIBILITY.LAYER_UNLOCKED,
    behaviors: [
      { name: "困难地形", type: "dnd5e.difficultTerrain", system: { magical: true, types: [], ignoredDispositions: [] } },
      { name: "牵引", type: "executeScript", system: { events: ["tokenTurnStart"], source } }
    ],
    flags: {
      dnd5e: { dependentOn: inner.uuid },
      dnd5e_classpack: { ravenousVoidCore: inner.uuid, ravenousVoidSave: save.uuid }
    }
  }]);
}

async function clearInnerRestraints({ document: inner, tokens, pass }) {
  const activityUuids = new Set(inner.flags.cat?.activities?.map(entry => entry.uuid) ?? []);
  if (!activityUuids.size) return;

  const scene = inner.parent;
  const regions = scene.regions.filter(region => pass !== "deleted" || region.id !== inner.id);
  const actors = new Set(Array.from(tokens ?? scene.tokens, token => token.actor).filter(Boolean));
  const { effectUtils, documentUtils } = cat.utils;

  for (const actor of actors) {
    const actorTokens = scene.tokens.filter(token => token.actor?.uuid === actor.uuid);
    const expired = actor.effects.filter(effect => {
      if (!effect.statuses.has("restrained")) return false;
      const activityUuid = effectUtils.getOriginActivitySync(effect)?.uuid;
      if (!activityUuids.has(activityUuid)) return false;
      return !regions.some(region =>
        region.flags.cat?.activities?.some(entry => entry.uuid === activityUuid) &&
        actorTokens.some(token => token.testInsideRegion(region))
      );
    });
    if (expired.length) await documentUtils.deleteEmbeddedDocuments(actor, "ActiveEffect", expired.map(effect => effect.id));
  }
}

export const ravenousVoid = {
  source: "dnd5e_classpack",
  identifier: "ravenous-void-region",
  rules: "2014",
  region: [
    { pass: "created", macro: placeRavenousVoid, priority: 50 },
    { pass: "left", macro: clearInnerRestraints, priority: 50 },
    { pass: "exited", macro: clearInnerRestraints, priority: 50 },
    { pass: "deleted", macro: clearInnerRestraints, priority: 50 }
  ]
};
