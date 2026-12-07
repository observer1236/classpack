const pending = new WeakSet();
const buttons = [["加 1d4", "add"], ["减 1d4", "subtract"]];
const filterOutcomes = {
  type: "checkbox", category: "mechanics", default: true, label: "按阵营和成败提示",
  hint: "盟友失败时提示加值，敌人成功时提示减值。关闭后，每次符合条件的掷骰都可以选择加值或减值。"
};

async function bendRoll(feature, target, roll, getOutcome) {
  const {activityUtils, actorUtils, automationUtils, dialogUtils, itemUtils, queryUtils, rollUtils, tokenUtils, workflowUtils} = cat.utils;
  const actor = feature.actor;
  if (!target || target.actor === actor || !roll?.dice.some(die => die.faces === 20 && die.results.some(result => result.active))
    || roll.options.midiAutoResult || pending.has(feature) || actorUtils.hasUsedReaction(actor)
    || MidiQOL.checkIncapacitated(actor, false)) return;
  const caster = actorUtils.getTokens(actor).find(token => token.parent === target.parent && tokenUtils.canSee(token, target));
  if (!caster) return;
  const activity = itemUtils.getActivityByIdentifier(feature, "bend-luck");
  if (!activity || !activityUtils.checkCosts(activity)) return;
  const userId = queryUtils.firstOwner(actor, true);
  const name = foundry.utils.escapeHTML(dialogUtils.getTokenName(target));

  pending.add(feature);
  try {
    let choices = buttons;
    if (automationUtils.getConfigValue(feature, "filterOutcomes") ?? filterOutcomes.default) {
      if (!caster.disposition || !target.disposition) return;
      const success = getOutcome();
      const enemy = tokenUtils.isEnemy(caster, target);
      if (success !== enemy) return;
      choices = [buttons[enemy ? 1 : 0]];
    }
    const sign = await dialogUtils.buttonDialog(feature.name, `${name} 的掷骰总值为 ${roll.total}。消耗 2 点术法点？`,
      [...choices, ["跳过", "skip"]], {userId});
    if (!choices.some(([, value]) => value === sign) || actorUtils.hasUsedReaction(actor) || !activityUtils.checkCosts(activity)) return;
    const used = await workflowUtils.completeActivityUse(activity, [], {
      userId, consumeResources: true, spellSlot: false,
      options: {workflowOptions: {ignoreUserTargets: true, targetConfirmation: "none", noProvokeReaction: true}}
    });
    if (!used || used.aborted) return;
    if (!actorUtils.hasUsedReaction(actor)) await actorUtils.setReactionUsed(actor);
    return await rollUtils.addToRoll(roll, sign === "add" ? "1d4[扭曲幸运]" : "0 - 1d4[扭曲幸运]");
  } finally {
    pending.delete(feature);
  }
}

function attackSucceeded(workflow) {
  const targets = workflow.targets.documents.filter(target => Number.isFinite(target.actor?.system.attributes?.ac?.value));
  if (!targets.length) return;
  if (workflow.isFumble) return false;
  const {actor, activity, attackRoll, tokenDocument} = workflow;
  return targets.some(target => {
    const ac = target.actor.system.attributes.ac;
    const includedCover = ac.cover ?? 0;
    let cover = MidiQOL.getCoverBonus(tokenDocument, target, activity);
    if (activity.midiProperties?.ignoreFullCover) {
      if (workflow.item.type === "spell") cover = 0;
      else if (cover === Infinity) cover = 5;
    }
    if (cover === Infinity) return false;
    const flags = actor.flags;
    if (cover && (flags["midi-qol"]?.ignoreCover || flags["midi-qol"]?.sharpShooter
      || flags.dnd5e?.sharpShooter || flags.dnd5e?.spellSniper)) {
      const context = MidiQOL.createConditionData({workflow, actor, target});
      const ignoresCover = MidiQOL.evalAllConditions(actor, "flags.midi-qol.ignoreCover", context)
        || (activity.actionType === "rwak" && (MidiQOL.evalAllConditions(actor, "flags.midi-qol.sharpShooter", context)
          || MidiQOL.evalAllConditions(actor, "flags.dnd5e.sharpShooter", context)))
        || (activity.actionType === "rsak" && MidiQOL.evalAllConditions(actor, "flags.dnd5e.spellSniper", context));
      if (ignoresCover) cover = 0;
    }
    const defense = ac.value - includedCover + cover + (workflow.targetACModifiers?.get(target.actor.uuid) ?? 0);
    return workflow.isCritical || attackRoll.total >= defense;
  });
}

async function attack({document: feature, workflow}) {
  if (workflow.aborted) return;
  const roll = await bendRoll(feature, workflow.tokenDocument, workflow.attackRoll, () => attackSucceeded(workflow));
  if (roll) await workflow.setAttackRoll(roll);
}

function abilitySucceeded(roll, config, saveId) {
  const dc = roll.options.target ?? config.target;
  if (dc == null || dc === "" || !Number.isFinite(Number(dc))) return;
  if (saveId && MidiQOL.checkRule("criticalSaves")) {
    if (roll.isFumble) return false;
    if (roll.isCritical) return true;
  }
  return roll.total >= Number(dc);
}

async function ability({document: feature, token, roll, config, saveId}) {
  return await bendRoll(feature, token, roll, () => abilitySucceeded(roll, config, saveId));
}

const abilityPass = {pass: "sceneBonus", macro: ability, thirdParty: true, canOverlap: true, priority: 150};
export const bendLuck = {
  name: "扭曲幸运", rules: "2014", version: "1.0.0",
  config: {filterOutcomes},
  roll: [{pass: "sceneAttackRoll", macro: attack, thirdParty: true, canOverlap: true, priority: 800}],
  check: [abilityPass], skill: [abilityPass], save: [abilityPass], tool: [abilityPass]
};
