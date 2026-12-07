import { chooseWeaponAttack, equippedWeaponAttacks } from "./fighter-feature-utils.mjs";
import { isPrey } from "./slayers-prey.mjs";

const useOptions = {workflowOptions: {targetConfirmation: "none", ignoreUserTargets: true}};
const reactionsPending = new WeakSet();

async function counterPreySave({document: feature, config, options}) {
  const actor = feature.actor;
  const prey = cat.utils.workflowUtils.getSaveSource(config)?.actor;
  if (!isPrey(actor, prey) || reactionsPending.has(feature)) return;
  const {actorUtils, dialogUtils, queryUtils, workflowUtils} = cat.utils;
  if (actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const workflowId = config.midiOptions?.workflowId;
  const sourceWorkflow = workflowId && MidiQOL.Workflow.getWorkflow(workflowId);
  const target = sourceWorkflow?.tokenDocument ?? actorUtils.getFirstToken(prey);
  const source = actorUtils.getTokens(actor).find(token => token.parent === target?.parent);
  if (!source || !target) return;
  const attacks = equippedWeaponAttacks(actor).filter(attack =>
    MidiQOL.checkActivityRange(attack, source, [target], false).result !== "fail");
  if (!attacks.length) return;
  const userId = queryUtils.firstOwner(actor, true);
  reactionsPending.add(feature);
  try {
    if (!await dialogUtils.confirm(feature.name, "用反应在这次豁免前反击猎物？", {userId})) return;
    const attack = await chooseWeaponAttack(feature, attacks, userId);
    if (!attack || actorUtils.hasUsedReaction(actor)) return;
    await actorUtils.setReactionUsed(actor);
    let result;
    try {
      result = await workflowUtils.completeActivityUse(attack, [target], {
        userId, spellSlot: false, config: {consume: {action: false}}, options: useOptions
      });
    } finally {
      if (!result?.attackRoll || result.aborted) await MidiQOL.removeReactionUsed(actor);
    }
    if (result?.attackRoll && !result.aborted && (result.hitTargets.has(target) || result.hitTargetsEC?.has(target))) {
      options.midiAutoResult = "success";
      options.auto = true;
    }
  } finally {
    reactionsPending.delete(feature);
  }
}

export const slayersCounter = {
  name: "杀手反制", rules: "2014", version: "1.0.0",
  save: [{pass: "actorSituational", macro: counterPreySave, priority: 150}]
};
