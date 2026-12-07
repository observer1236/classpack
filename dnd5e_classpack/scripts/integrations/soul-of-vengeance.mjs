import { chooseWeaponAttack, equippedWeaponAttacks } from "./fighter-feature-utils.mjs";
import { hasVowFrom } from "./vow-of-enmity.mjs";

const pending = new WeakSet();

async function avenge({document: feature, workflow}) {
  const {actorUtils, dialogUtils, queryUtils, workflowUtils} = cat.utils;
  const actor = feature.actor;
  const target = workflow.tokenDocument;
  if (workflow.aborted || !workflow.attackRoll || !target?.actor || !hasVowFrom(target.actor, actor)
    || pending.has(feature) || actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const source = actorUtils.getTokens(actor).find(token => token.parent === target.parent && token.level === target.level);
  if (!source) return;
  const attacks = equippedWeaponAttacks(actor, "meleeWeaponAttack").filter(attack =>
    MidiQOL.checkActivityRange(attack, source, [target], false).result !== "fail");
  if (!attacks.length) return;

  const userId = queryUtils.firstOwner(actor, true);
  pending.add(feature);
  try {
    if (attacks.length === 1) {
      const name = foundry.utils.escapeHTML(dialogUtils.getTokenName(target));
      if (!await dialogUtils.confirm(feature.name, `用反应攻击 ${name}？`, {userId})) return;
    }
    const attack = await chooseWeaponAttack(feature, attacks, userId);
    if (!attack || actorUtils.hasUsedReaction(actor) || !hasVowFrom(target.actor, actor)) return;
    await actorUtils.setReactionUsed(actor);
    let result;
    try {
      result = await workflowUtils.completeActivityUse(attack, [target], {
        userId, spellSlot: false,
        config: {consume: {action: false}},
        options: {workflowOptions: {targetConfirmation: "none", ignoreUserTargets: true}}
      });
    } finally {
      if (!result?.attackRoll) await MidiQOL.removeReactionUsed(actor);
    }
  } finally {
    pending.delete(feature);
  }
}

export const soulOfVengeance = {
  name: "复仇之魂", rules: "2014", version: "1.0.0",
  roll: [{pass: "sceneRollFinished", macro: avenge, thirdParty: true, canOverlap: true, priority: 200, disabled: ["incapacitated"]}]
};
