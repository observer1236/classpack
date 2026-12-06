export function equippedWeaponAttacks(actor, type = "weaponAttack") {
  const { actorUtils, workflowUtils } = cat.utils;
  return actorUtils.getEquippedWeapons(actor).flatMap(item => item.system.activities.filter(activity =>
    activity.type === "attack" && activity.canUse && !activity.midiProperties?.automationOnly
    && workflowUtils.isAttackType({ activity }, type)));
}

export async function chooseWeaponAttack(feature, attacks, userId) {
  if (attacks.length < 2) return attacks[0];
  const uuid = await cat.utils.dialogUtils.buttonDialog(feature.name, "使用哪项武器攻击？",
    attacks.map(activity => [activity.item.name + " · " + (activity.name || "攻击"), activity.uuid]), { userId });
  return attacks.find(activity => activity.uuid === uuid);
}

function canSeeOrHear(listener, speaker) {
  const { tokenUtils } = cat.utils;
  const statuses = CONFIG.specialStatusEffects;
  if (listener.actor.statuses.has(statuses.UNCONSCIOUS ?? "unconscious")
      || listener.actor.statuses.has(statuses.DEFEATED ?? "dead")) return false;
  if (tokenUtils.canSee(listener, speaker)) return true;
  if (listener.actor.statuses.has(statuses.DEAFENED ?? "deafened")
      || speaker.actor.statuses.has(statuses.INAUDIBLE ?? "inaudible")) return false;
  const from = speaker.getCenterPoint();
  const to = listener.getCenterPoint();
  return !CONFIG.Canvas.polygonBackends.sound.testCollision(from, to, {
    type: "sound", mode: "any", level: speaker.parent.levels.get(speaker.level)
  });
}

export function isAllyInRangeWhoCanSeeOrHear(source, target) {
  const { tokenUtils } = cat.utils;
  return target.actor && source.actor.uuid !== target.actor.uuid && source.disposition === target.disposition
    && tokenUtils.isWithinDistance(source, target, 60, { wallsBlock: false }) && canSeeOrHear(target, source);
}
