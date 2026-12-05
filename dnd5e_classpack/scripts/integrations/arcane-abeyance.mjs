const identifier = "arcane-abeyance";

async function store({ document: feature }) {
  const { actor } = feature;
  const { actorUtils, dialogUtils, documentUtils, itemUtils, queryUtils } = cat.utils;
  if (!feature.system.uses.value) return true;
  const spells = actor.items.filter(item => item.type === "spell" && item.system.level >= 1 && item.system.level <= 4
    && ["spell", "pact"].includes(item.system.method) && itemUtils.canCast(item));
  if (!spells.length) return true;
  const userId = queryUtils.firstOwner(actor, true);
  const spell = await dialogUtils.selectDocumentDialog(feature.name, "选择要凝入小珠的法术。", spells, { userId, showSpellLevel: true });
  if (!spell) return true;
  const [slot] = await dialogUtils.selectSpellSlots(actor, feature.name, "选择要消耗的法术位。", {
    maxAmount: 1, maxAmountMode: "count", minLevel: spell.system.level, maxLevel: 4, userId
  }) || [];
  if (!slot || !feature.system.uses.value || !actor.system.spells[slot.key]?.value) return true;
  const level = slot.key === "pact" ? actor.system.spells.pact.level : Number(slot.key.slice(5));
  const activityId = foundry.utils.randomID();
  const expires = game.time.worldTime + 3600;
  const bead = {
    name: "奥法暂滞小珠：" + spell.name, type: "equipment", img: feature.img,
    flags: { cat: { identifier: identifier + "-bead", abeyanceExpires: expires, macros: {
      roll: [{ source: "dnd5e_classpack", identifier, rules: "2014" }],
      time: [{ source: "dnd5e_classpack", identifier, rules: "2014" }]
    } } },
    system: {
      type: { value: "trinket" }, armor: { value: 15 }, hp: { value: 1, max: 1 },
      description: { value: "<p>此小珠免疫毒素和心灵伤害。</p>" },
      activities: { [activityId]: {
        _id: activityId, type: "cast", name: spell.name, img: spell.img,
        activation: { type: "action", value: 1, override: true },
        consumption: { targets: [{ type: "activityUses", target: "", value: "1" }], spellSlot: false },
        uses: { max: "1", spent: 0, recovery: [] },
        useConditionText: "game.time.worldTime < " + expires,
        spell: { uuid: spell.uuid, level, spellbook: false, properties: ["vocal", "somatic", "material"],
          challenge: { attack: actor.system.attributes.spell.attack, save: actor.system.attributes.spell.dc, override: true } }
      } }
    }
  };
  const [created] = await documentUtils.createEmbeddedDocuments(actor, "Item", [bead]) ?? [];
  if (!created) return true;
  let spentSlot = false;
  try {
    spentSlot = Boolean(await actorUtils.spendSpellSlots(actor, slot.key));
    if (spentSlot && await documentUtils.update(feature, { "system.uses.spent": feature.system.uses.spent + 1 })) return;
  } catch (error) {
    if (spentSlot) await actorUtils.recoverSpellSlots(actor, slot.key);
    await documentUtils.deleteEmbeddedDocuments(actor, "Item", [created.id]);
    throw error;
  }
  if (spentSlot) await actorUtils.recoverSpellSlots(actor, slot.key);
  await documentUtils.deleteEmbeddedDocuments(actor, "Item", [created.id]);
  return true;
}

async function removeBead(bead) {
  await cat.utils.documentUtils.deleteEmbeddedDocuments(bead.actor, "Item", [bead.id]);
}

function blockExpired({ document: bead }) {
  if (bead.flags.cat.identifier !== identifier + "-bead") return;
  if (game.time.worldTime < bead.flags.cat.abeyanceExpires && bead.system.hp.value > 0) return;
  ui.notifications.warn("奥法暂滞的小珠已失效。");
  return true;
}

async function expire({ document: bead, worldTime }) {
  if (worldTime >= bead.flags.cat.abeyanceExpires || bead.system.hp.value <= 0) await removeBead(bead);
}

async function release({ document: bead, workflow }) {
  if (bead.flags.cat.identifier !== identifier + "-bead" || workflow.aborted) return;
  const [, id] = (workflow.item.flags.dnd5e?.cachedFor ?? "").split(".").slice(-4);
  if (id === bead.id) await removeBead(bead);
}

export const arcaneAbeyance = {
  name: "奥法暂滞", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "itemPreItemRoll", macro: event => event.document.flags.cat.identifier === identifier + "-bead" ? blockExpired(event) : store(event), priority: 80 },
    { pass: "actorRollFinished", macro: release, priority: 80 }
  ],
  time: [{ pass: "actorTimeUpdated", macro: expire, priority: 100 }]
};
