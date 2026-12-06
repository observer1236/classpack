function owesDeathSave(actor) {
  const { hp, death } = actor.system.attributes;
  return hp.value === 0 && death && death.success < 3 && death.failure < 3
    && !actor.statuses.has("stable") && !actor.statuses.has("dead");
}

async function offerVengeance({ document: feature, actor, token, combat }) {
  if (!token || !feature.system.uses.value || !owesDeathSave(actor)) return;
  const { dialogUtils, documentUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "用灼光复仇代替本回合的死亡豁免？", { userId })) return;
  if (!owesDeathSave(actor) || !feature.system.uses.value || combat.combatant?.token?.id !== token.id) return;

  const amount = Math.floor((actor.system.attributes.hp.effectiveMax ?? actor.system.attributes.hp.max) / 2);
  if (amount < 1) return;
  const recover = feature.system.activities.get("dnd5eactivity300");
  if (!await recover.consume({ consume: { action: false, resources: true, spellSlot: false } }, {})) return;
  await documentUtils.update(actor, { "system.attributes.hp.value": amount });
  if (actor.statuses.has("prone") && await dialogUtils.confirm(feature.name, "立即起身？", { userId })) {
    const prone = actor.effects.filter(effect => effect.active && effect.statuses.size === 1 && effect.statuses.has("prone"));
    if (prone.length) await documentUtils.deleteEmbeddedDocuments(actor, "ActiveEffect", prone.map(effect => effect.id));
  }

  const enemies = tokenUtils.findNearby(token, 30, { disposition: "enemy", includeIncapacitated: true });
  if (!enemies.length) return;
  await workflowUtils.syntheticActivityRoll(feature.system.activities.get("dnd5eactivity000"), enemies, {
    userId, spellSlot: false, consumeResources: false,
    options: { workflowOptions: { targetConfirmation: "none" } }
  });
}

export const searingVengeance = {
  name: "灼光复仇", rules: "2014", version: "1.0.0",
  combat: [{ pass: "actorTurnStart", macro: offerVengeance, priority: 50 }]
};
