import { occupied } from "../api.mjs";

function isAdjacent(token, position, target) {
  if ((position.level ?? token.level) !== target.level || (position.elevation ?? token.elevation) !== target.elevation) return false;
  const { grid } = target.parent;
  if (grid.isGridless) {
    const size = token.getSize(position);
    const targetSize = target.getSize();
    const dx = Math.max(target.x - position.x - size.width, position.x - target.x - targetSize.width, 0);
    const dy = Math.max(target.y - position.y - size.height, position.y - target.y - targetSize.height, 0);
    const fiveFeet = cat.utils.distanceUtils.toPixels(target.parent, 5);
    return Math.hypot(dx, dy) <= fiveFeet;
  }

  const adjacent = new Set(target.getOccupiedGridSpaceOffsets().flatMap(offset =>
    grid.getAdjacentOffsets(offset).map(cell => `${cell.i},${cell.j}`)));
  return token.getOccupiedGridSpaceOffsets(position).some(cell => adjacent.has(`${cell.i},${cell.j}`));
}

async function followPush(feature, sourceToken, target) {
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const { actor } = feature;
  if (actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, `消耗反应，跳到 ${target.name} 相邻的空位？`, { userId })) return;
  const destination = await tokenUtils.aimDestinationAs(userId, sourceToken, {
    centerpoint: target.getCenterPoint(), requireSight: false
  });
  if (!destination) return;
  if (!isAdjacent(sourceToken, destination, target) || occupied(sourceToken, destination)
    || destination.x === sourceToken.x && destination.y === sourceToken.y && destination.level === sourceToken.level
      && destination.elevation === sourceToken.elevation) {
    ui.notifications.warn("旋风打击：请选择目标相邻的空位。");
    return;
  }

  if (actorUtils.hasUsedReaction(actor)) return;
  await tokenUtils.displaceToken(sourceToken, { destination });
  if (sourceToken.x !== destination.x || sourceToken.y !== destination.y
    || sourceToken.level !== (destination.level ?? sourceToken.level)
    || sourceToken.elevation !== (destination.elevation ?? sourceToken.elevation)) return;
  const save = feature.system.activities.find(activity => activity.type === "save");
  await workflowUtils.syntheticActivityRoll(save, [target], {
    userId, spellSlot: false, options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

async function offerAllyAttack(feature, sourceToken, target) {
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const allies = tokenUtils.findNearby(target, 5, { includeIncapacitated: false })
    .filter(ally => ally.actor !== sourceToken.actor && !tokenUtils.isEnemy(sourceToken, ally));
  const offered = new Set();
  for (const ally of allies) {
    const { actor } = ally;
    if (offered.has(actor.uuid) || actorUtils.hasUsedReaction(actor)
      || !tokenUtils.isWithinDistance(ally, target, 5, { wallsBlock: true })) continue;
    const attacks = actorUtils.getEquippedWeapons(actor).flatMap(weapon =>
      weapon.system.activities.filter(activity => activity.type === "attack" && activity.canUse
        && !activity.midiProperties?.automationOnly && workflowUtils.isAttackType({ activity }, "meleeWeaponAttack")
        && MidiQOL.checkActivityRange(activity, ally, [target], false).result !== "fail"));
    if (!attacks.length) continue;
    offered.add(actor.uuid);

    const userId = queryUtils.firstOwner(actor, true);
    const choice = attacks.length === 1
      ? await dialogUtils.confirm(feature.name, `用 ${attacks[0].item.name} 对 ${target.name} 发动反应攻击？`, { userId }) && attacks[0].uuid
      : await dialogUtils.buttonDialog(feature.name, `选择对 ${target.name} 发动反应攻击的武器行动。`,
        attacks.map(activity => [`${activity.item.name} · ${activity.name}`, activity.uuid]), { userId });
    const attack = attacks.find(activity => activity.uuid === choice);
    if (!attack || actorUtils.hasUsedReaction(actor)) continue;

    const data = attack.toObject();
    data.activation = { ...data.activation, type: "reaction", value: 1, override: true };
    data.target.affects = { ...data.target.affects, type: "creature", count: "1", choice: false };
    data.target.prompt = false;
    await workflowUtils.syntheticActivityDataRoll(data, attack.item, [target], {
      userId, spellSlot: false, fast: false,
      options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
    });
  }
}

async function afterPush({ document: feature, data: { sourceToken, target, distance } }) {
  if (distance >= 5) await followPush(feature, sourceToken, target);
  await offerAllyAttack(feature, sourceToken, target);
}

export const hurricaneStrike = {
  name: "旋风打击",
  rules: "2014",
  version: "1.0.0",
  called: [{ pass: "actorJuggernautPushComplete", macro: afterPush, priority: 200 }]
};
