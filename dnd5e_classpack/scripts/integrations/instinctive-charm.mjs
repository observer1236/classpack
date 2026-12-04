const MODULE_ID = "dnd5e_classpack";
const IMMUNITY_FLAG = "instinctiveCharmImmunity";
const DISTANCE_OPTIONS = { wallsBlock: false, includeCover: false };

const CLEAR_IMMUNITY = `flags.${MODULE_ID}.-=${IMMUNITY_FLAG}`;

Hooks.on("dnd5e.preRestCompleted", (actor, result) => {
  if (!result.longRest || !actor.getFlag(MODULE_ID, IMMUNITY_FLAG)) return;
  const catRest = game.modules.get("cat")?.active && globalThis.cat?.lib.constants.macros.getFnMacros(
    MODULE_ID, "2014", "instinctive-charm", "rest", "actorLong"
  );
  if (catRest && actor.items.some(item => item.flags.cat?.macros?.rest?.some(binding =>
    binding.source === MODULE_ID && binding.identifier === "instinctive-charm" && binding.rules === "2014"
  ))) return;
  result.updateData[CLEAR_IMMUNITY] = null;
});

async function actorLong({ actor }) {
  if (!actor.getFlag(MODULE_ID, IMMUNITY_FLAG)) return;
  await cat.utils.documentUtils.update(actor, { [CLEAR_IMMUNITY]: null });
}

async function targetAttackRoll({ document: activity, sourceToken: defender, workflow }) {
  const { actorUtils, dialogUtils, documentUtils, queryUtils, workflowUtils } = cat.utils;
  const attacker = workflow.tokenDocument;
  const actor = defender?.actor;
  if (MidiQOL.configSettings().autoCheckSaves === "none") return;
  if (workflow.aborted || !attacker?.actor || !actor || attacker === defender || !workflow.targets.has(defender)) return;
  if (attacker.actor.system.traits?.ci?.value.has("charmed")) return;
  const immunityKey = `${IMMUNITY_FLAG}.${attacker.actor.uuid.replaceAll(".", "%2E")}`;
  if (actor.getFlag(MODULE_ID, immunityKey)) return;
  if (actor.effects.some(effect => effect.getFlag(MODULE_ID, IMMUNITY_FLAG) === attacker.actor.uuid)) return;

  if (actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const range = game.dnd5e.utils.convertLength(30, "ft", { to: defender.parent.grid.units, legacy: false }).value;
  if (!MidiQOL.checkDistance(defender, attacker, range, DISTANCE_OPTIONS)) return;
  if (!MidiQOL.canSee(defender, attacker, { forceVision: true })) return;

  const distanceDigits = game.settings.get("dnd5e", "metricLengthUnits") ? 1 : 0;
  let nearestDistance = Infinity;
  let nearest = [];

  for (const target of attacker.parent.tokens) {
    if (target === attacker || target === defender || !["character", "npc"].includes(target.actor?.type)) continue;
    if (MidiQOL.checkDefeated(target.actor)) continue;

    const range = MidiQOL.checkActivityRange(workflow.activity, attacker, [target], false);
    if (range.result === "fail") continue;

    const distance = MidiQOL.getDistance(attacker, target, DISTANCE_OPTIONS);
    if (!Number.isFinite(distance) || distance < 0 || distance > nearestDistance + 1e-6) continue;
    if (range.result === "dis" && Number(distance.toFixed(distanceDigits)) > (range.longRange || range.range)) continue;
    if (distance < nearestDistance - 1e-6) {
      nearestDistance = distance;
      nearest = [];
    }
    nearest.push(target);
  }
  if (!nearest.length) return;

  const userId = queryUtils.firstOwner(actor, true);
  const item = activity.item;
  const confirmed = await dialogUtils.confirm(item.name, "使用反应，尝试偏转这次攻击？", { userId });
  if (!confirmed || actorUtils.hasUsedReaction(actor)) return;

  const workflowOptions = { targetConfirmation: "none", ignoreUserTargets: true };
  const save = await workflowUtils.completeActivityUse(activity, [attacker], {
    userId,
    spellSlot: false,
    options: { workflowOptions }
  });

  if (!save || save.aborted) return;
  if (save.saves?.has(attacker)) {
    await documentUtils.setFlag(actor, MODULE_ID, immunityKey, true);
    return;
  }
  if (!save.failedSaves?.has(attacker)) return;

  let target = nearest[0];
  if (nearest.length > 1) {
    const selection = await dialogUtils.selectTargetDialog(
      item.name, "选择一个距离你最近的生物，作为这次攻击的新目标。", nearest,
      { userId: queryUtils.firstOwner(attacker.actor, true), skipDeadAndUnconscious: false }
    );
    target = selection?.result ?? target;
  }
  workflow.setTargets([...workflow.targets.documents.filter(current => current !== defender), target]);
  await workflow.activity.setupCanSeeSense({ workflow });
}

export const instinctiveCharm = {
  name: "直觉魅惑",
  version: "1.0.0",
  rules: "2014",
  roll: [{ pass: "targetAttackRoll", macro: targetAttackRoll, priority: 50 }],
  rest: [{ pass: "actorLong", macro: actorLong, priority: 50 }]
};
