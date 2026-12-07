const identifier = "spell-bombardment";
const pending = new WeakSet();

function eligibleDice(workflow) {
  const choices = [];
  for (const [rolls, setter] of [
    [workflow.damageRolls, "setDamageRolls"],
    [workflow.otherDamageRolls, "setOtherDamageRolls"]
  ]) {
    for (const roll of rolls ?? []) {
      const type = roll.options.type;
      if (!Object.hasOwn(CONFIG.DND5E.damageTypes, type)) continue;
      for (const die of roll.dice) {
        if (!die.faces || !die.results.some(result => result.active && result.result === die.faces)) continue;
        if (choices.some(choice => choice.faces === die.faces && choice.type === type && choice.rolls === rolls)) continue;
        choices.push({faces: die.faces, type, rolls, setter, properties: roll.options.properties});
      }
    }
  }
  return choices;
}

async function bombard({document: feature, workflow}) {
  const {combatUtils, dialogUtils, documentUtils, queryUtils, rollUtils, tokenUtils, workflowUtils} = cat.utils;
  if (workflow.aborted || workflow.item.type !== "spell" || pending.has(feature)
    || workflowUtils.getWorkflowProperty(workflow, identifier)) return;
  const token = workflow.tokenDocument;
  const combat = token && tokenUtils.getCombatData(token);
  const stamps = feature.flags.cat?.spellBombardment ?? [];
  if (combat?.inCombat && combatUtils.isStampedThisTurn(stamps, feature.actor.id, combat)) return;
  const choices = eligibleDice(workflow);
  if (!choices.length) return;

  pending.add(feature);
  try {
    const buttons = choices.map(({faces, type, setter}, index) => {
      const damage = game.i18n.localize(CONFIG.DND5E.damageTypes[type].label);
      const group = setter === "setOtherDamageRolls" ? " · 额外伤害" : "";
      return [`1d${faces} ${damage}${group}`, String(index)];
    });
    const userId = queryUtils.firstOwner(feature.actor, true);
    const selection = await dialogUtils.buttonDialog(feature.name, "选择一枚掷出最大值的伤害骰，再掷一次并加入伤害。",
      [...buttons, ["跳过", "skip"]], {userId});
    const choice = choices[selection];
    if (!choice || workflow.aborted) return;

    const {faces, type, rolls, setter, properties} = choice;
    const bonus = await rollUtils.damageRoll(`1d${faces}`, workflow.activity, {workflow, type, properties, isCritical: false});
    if (combat?.inCombat && !await documentUtils.setFlag(feature, "cat", "spellBombardment",
      combatUtils.addTurnStamp(stamps, feature.actor.id, combat))) return;
    await workflow[setter]([...rolls, bonus]);
    workflowUtils.setWorkflowProperty(workflow, identifier, true);
  } finally {
    pending.delete(feature);
  }
}

export const spellBombardment = {
  name: "法术轰击", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorDamageRoll", macro: bombard, priority: 250}]
};
