async function onRest({ document: feature, actor }) {
  const { actorUtils, dialogUtils, documentUtils, queryUtils, tokenUtils } = cat.utils;
  const levels = actor.classes.warlock.system.levels;
  const charisma = actor.system.abilities.cha.mod;
  await actor.applyTempHP(levels + charisma);

  const source = actorUtils.getFirstToken(actor);
  if (!source) return;
  const amount = Math.floor(levels / 2) + charisma;
  if (amount <= 0) return;
  const targets = source.parent.tokens.filter(token => token.actor?.system.attributes?.hp
    && token.actor.uuid !== actor.uuid && tokenUtils.canSee(source, token));
  if (!targets.length) return;

  const selection = await dialogUtils.selectTargetDialog(feature.name, "选择最多五个生物，给予它们 " + amount + " 点临时生命值。", targets, {
    type: "multiple", maxAmount: 5, skipDeadAndUnconscious: false, userId: queryUtils.firstOwner(actor, true)
  });
  const recipients = new Set(selection?.result.map(token => token.actor));
  await Promise.all([...recipients].filter(recipient => amount > recipient.system.attributes.hp.temp).map(recipient =>
    documentUtils.update(recipient, { "system.attributes.hp.temp": amount })
  ));
}

export const celestialResilience = {
  name: "天界韧性",
  rules: "2014",
  version: "1.0.0",
  rest: [{ pass: "actorShort", macro: onRest, priority: 50 }]
};
