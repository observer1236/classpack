async function learnSpell({ document: feature, workflow }) {
  if (workflow.aborted) return;
  const actor = workflow.actor;
  const level = workflow.targets.count;
  if (level < 1 || level > actor.system.attributes.prof || level > Math.ceil(actor.classes.bard.system.levels / 2)) return;
  const { dialogUtils, documentUtils, queryUtils } = cat.utils;
  const pack = game.packs.get("dnd5e_classpack.spell");
  const schools = ["div", "nec"];
  const known = new Set(actor.items.filter(item => item.type === "spell").map(item => item.identifier));
  const index = await pack.getIndex({ fields: ["system.source.rules", "system.level", "system.school", "system.identifier"] });
  const available = index.filter(spell => spell.system.level === level && spell.system.source?.rules === "2014"
    && schools.includes(spell.system.school) && !known.has(spell.system.identifier));
  if (!available.length) {
    ui.notifications.info("精魂集会：合集里没有符合条件的法术。");
    await workflow.refundConsumption();
    return;
  }
  const spell = await dialogUtils.selectDocumentDialog(feature.name, "选择一个暂时习得的法术。", available.map(entry => ({ ...entry, id: entry._id })), {
    userId: queryUtils.firstOwner(actor, true), showSpellLevel: true
  });
  if (!spell) {
    await workflow.refundConsumption();
    return;
  }

  const data = (await pack.getDocument(spell.id)).toObject();
  delete data._id;
  delete data.folder;
  data.system.sourceItem = "class:bard";
  data.system.prepared = 2;
  (data.flags.cat ??= {}).spiritSession = feature.uuid;
  await documentUtils.createEmbeddedDocuments(actor, "Item", [data]);
}

export function registerSpiritSessionExpiration() {
  Hooks.on("dnd5e.longRest", actor => {
    const spells = actor.items.filter(item => item.flags.cat?.spiritSession);
    if (spells.length && actor.isOwner) void actor.deleteEmbeddedDocuments("Item", spells.map(spell => spell.id));
  });
}

export const spiritSession = {
  name: "精魂集会", rules: "2014", version: "1.0.0",
  roll: [{ pass: "itemRollFinished", macro: learnSpell, priority: 50 }]
};
