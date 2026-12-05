async function quicken({ document: feature }) {
  const { actor } = feature;
  const { actorUtils, dialogUtils, documentUtils, itemUtils, queryUtils, workflowUtils } = cat.utils;
  if (!feature.system.uses.value || actorUtils.hasUsedBonusAction(actor)) return true;
  const eligible = activity => activity.activation.type === "action" && (activity.activation.value ?? 1) === 1
    && activity.consumption.spellSlot && !activity.midiProperties?.automationOnly;
  const spells = actor.items.filter(item => item.type === "spell" && item.system.school === "enc" && item.system.level > 0
    && ["spell", "pact"].includes(item.system.method) && itemUtils.canCast(item)
    && item.system.activities.some(eligible));
  if (!spells.length) return true;
  const userId = queryUtils.firstOwner(actor, true);
  const spell = await dialogUtils.selectDocumentDialog(feature.name, "选择要以附赠动作施展的惑控法术。", spells, { userId, showSpellLevel: true });
  if (!spell) return true;
  const actions = spell.system.activities.filter(eligible);
  const id = actions.length === 1 ? actions[0].id : await dialogUtils.buttonDialog(feature.name, "选择施法行动。",
    actions.map(action => [action.name || spell.name, action.id]), { userId });
  const action = actions.find(entry => entry.id === id);
  if (!action || actorUtils.hasUsedBonusAction(actor) || !feature.system.uses.value) return true;

  const data = action.toObject();
  data.activation = { type: "bonus", value: 1, override: true };
  const cast = await workflowUtils.syntheticActivityDataRoll(data, spell, [], {
    userId, spellSlot: true, fast: false, options: { configureDialog: true }, dialog: { configure: true }
  });
  if (!cast || cast.aborted || !cast.chatCard?.system.deltas?.actor?.some(delta => /^system\.spells\.(spell[1-9]|pact)\.value$/.test(delta.keyPath))) return true;
  await documentUtils.update(feature, { "system.uses.spent": feature.system.uses.spent + 1 });
}

export const embodimentOfTheLaw = {
  name: "律法化身", rules: "2014", version: "1.0.0",
  roll: [{ pass: "itemPreItemRoll", macro: quicken, priority: 50 }]
};
