import { isKenseiWeapon } from "./kensei.mjs";

const identifier = "sharpen-the-blade";

function currentEnchantment(weapon) {
  return weapon.effects.find(effect => effect.flags.cat?.identifier === identifier && !effect.duration.expired);
}

function alreadyHasBonus(weapon) {
  if (!weapon.system.properties.has("mgc")) return false;
  const base = weapon._source.system;
  const attacks = Object.values(base.activities);
  const attackBonus = Number(base.magicalBonus ?? base.attack?.bonus)
    || attacks.some(activity => activity.type === "attack" && Number(activity.attack?.bonus) > 0);
  const damageBonus = Number(base.magicalBonus ?? base.damage?.base?.bonus)
    || attacks.some(activity => activity.type === "attack" && activity.damage?.parts?.some(part => Number(part.bonus) > 0));
  return attackBonus && damageBonus || weapon.effects.some(effect => !effect.disabled && !effect.duration.expired
    && effect.flags.cat?.identifier !== identifier && effect.system.changes?.some(change => change.key === "system.magicalBonus"));
}

async function sharpen({ document: feature, workflow }) {
  const { dialogUtils, documentUtils, queryUtils } = cat.utils;
  const { actor } = feature;
  const ki = actor.identifiedItems.get("feat:ki")?.first();
  const available = Math.min(3, ki?.system.uses.value ?? 0);
  const weapons = actor.items.filter(item => isKenseiWeapon({ actor, item }) && !alreadyHasBonus(item));
  if (!available || !weapons.length) return true;

  const userId = queryUtils.firstOwner(actor, true);
  const weapon = await dialogUtils.selectDocumentDialog(feature.name, "选择一把接触到的剑圣武器。", weapons, { userId });
  if (!weapon) return true;
  const cost = Number(await dialogUtils.buttonDialog(feature.name, "消耗多少点气？",
    Array.from({ length: available }, (_, index) => [String(index + 1), index + 1]), { userId }));
  if (!(cost > 0) || ki.system.uses.value < cost) return true;

  const previous = actor.items.flatMap(item => {
    const effect = currentEnchantment(item);
    return effect ? [effect] : [];
  });
  const profile = feature.effects.find(effect => effect.type === "enchantment");
  const template = profile.toObject();
  template.transfer = true;
  template.flags.dnd5e = { enchantmentProfile: profile.id };
  delete template._id;
  template.name = feature.name + " +" + cost;
  template.origin = workflow.activity.uuid;
  template.system.origin = { activity: workflow.activity.uuid };
  for (const change of template.system.changes) change.value = String(cost);
  const [effect] = await documentUtils.createEmbeddedDocuments(weapon, "ActiveEffect", [template], { keepOrigin: true }) ?? [];
  if (!effect) return true;
  try {
    const spent = await documentUtils.update(ki, { "system.uses.spent": ki.system.uses.spent + cost });
    if (!spent) {
      await documentUtils.deleteEmbeddedDocuments(weapon, "ActiveEffect", [effect.id]);
      return true;
    }
  } catch (error) {
    await documentUtils.deleteEmbeddedDocuments(weapon, "ActiveEffect", [effect.id]);
    throw error;
  }
  for (const old of previous) await documentUtils.deleteEmbeddedDocuments(old.parent, "ActiveEffect", [old.id]);
}

export const sharpenTheBlade = {
  name: "锋锐剑影", rules: "2014", version: "1.0.0",
  roll: [{ pass: "itemPreItemRoll", macro: sharpen, priority: 50 }]
};
