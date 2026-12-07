const zombieUuid = "Compendium.dnd5e_classpack.monsterspack.Actor.NAISFPoNNgUCsEyW";

async function checkCorpse({document: feature, workflow}) {
  const {actorUtils, tokenUtils} = cat.utils;
  const [corpse] = workflow.targets.documents;
  if (!corpse?.actor || !workflow.tokenDocument
    || !(corpse.actor.statuses.has("dead") || corpse.combatant?.isDefeated || corpse.combatant?.defeated)
    || !["sm", "med"].includes(actorUtils.getSize(corpse.actor, true))
    || !["beast", "humanoid"].includes(actorUtils.typeOrRace(corpse.actor))
    || !tokenUtils.isWithinDistance(workflow.tokenDocument, corpse, 10)
    || corpse.flags.cat?.fungalInfestation) {
    ui.notifications.warn(`${feature.name}需要选择 10 尺内一具小型或中型野兽或类人生物的尸体。`);
    workflow.aborted = true;
    return true;
  }
}

async function animateCorpse({document: feature, workflow}) {
  const [corpse] = workflow.targets.documents;
  if (workflow.aborted || !corpse?.actor || corpse.flags.cat?.fungalInfestation) return;
  const {documentUtils, summonUtils} = cat.utils;
  const zombie = await fromUuid(zombieUuid);
  const summon = await summonUtils.createSummon(feature.actor, zombie, {
    // CAT adds one round to an explicit summon duration.
    sourceDocument: workflow.activity, duration: 3600 - 6, initiative: "follows", dismissAtZero: true,
    updates: {system: {attributes: {hp: {value: 1}}}}
  });
  if (!summon) return;
  const center = corpse.getCenterPoint();
  const halfGrid = corpse.parent.grid.size / 2;
  const token = await summonUtils.spawnSummon(summon, corpse.parent, {x: center.x - halfGrid, y: center.y - halfGrid}, {elevation: corpse.elevation});
  if (!token) return summonUtils.deleteSummon(summon);
  if (!await documentUtils.setFlag(corpse, "cat", "fungalInfestation", token.uuid)) {
    await summonUtils.deleteSummon(summon);
  }
}

export const fungalInfestation = {
  name: "真菌感染", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemPreambleComplete", macro: checkCorpse, priority: 100},
    {pass: "itemRollFinished", macro: animateCorpse, priority: 150}]
};
