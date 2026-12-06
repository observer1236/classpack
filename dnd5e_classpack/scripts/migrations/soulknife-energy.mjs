import {canonical, source} from "./feature-variants.mjs";
import {fieldState} from "./patches.mjs";

const oldIdentifier = "psionic-power";
const newIdentifier = "psionic-energy";
const poolSource = "Compendium.dnd5e_classpack.extra-ability.Item.UHIZXCLTWbG6nDr4";
const oldTarget = `feat:${oldIdentifier}`;
const newTarget = `feat:${newIdentifier}`;

function consumptionUpdates(data, matches) {
  const updates = {};
  for (const [id, activity] of Object.entries(data.system?.activities ?? {})) {
    const targets = activity.consumption?.targets;
    if (!targets?.some(target => target.type === "itemUses" && matches(target.target))) continue;
    updates[`system.activities.${id}.consumption.targets`] = targets.map(target =>
      target.type === "itemUses" && matches(target.target) ? {...target, target: newTarget} : target);
  }
  return updates;
}

export function soulknifeEnergyOperations(docs) {
  const operations = [], reviews = [], actors = new Map();
  function add(document, data, updates) {
    if (!Object.keys(updates).length) return;
    const before = Object.fromEntries(Object.keys(updates).map(path => [path, fieldState(data, path)]));
    const expected = Object.entries(updates).map(([path, value]) => ({path, state: {present: true, value}}));
    operations.push({document, updates, before, expected});
  }
  for (const document of docs) {
    if (document.documentName !== "Item") continue;
    const data = document.toObject(true);
    if (document.parent?.documentName === "Actor") {
      const items = actors.get(document.parent) ?? [];
      items.push({document, data});
      actors.set(document.parent, items);
      continue;
    }
    const identifier = data.system?.identifier;
    const updates = consumptionUpdates(data, target => canonical(target) === poolSource || (target === oldTarget
      && identifier === "psychic-veil" && data.system.source?.rules === "2014"
      && source(data)?.startsWith("Compendium.dnd5e_classpack.extra-ability.Item.")));
    if (source(data) === poolSource && identifier === oldIdentifier) updates["system.identifier"] = newIdentifier;
    add(document, data, updates);
  }
  for (const [actor, items] of actors) {
    const pool = items.find(({data}) => source(data) === poolSource
      && [oldIdentifier, newIdentifier].includes(data.system?.identifier));
    if (!pool) continue;
    const competing = items.filter(entry => entry !== pool && entry.data.type === "feat");
    const duplicate = competing.some(({data}) => data.system?.identifier === newIdentifier);
    const ambiguous = competing.some(({data}) => data.system?.identifier === oldIdentifier)
      && items.some(({data}) => Object.keys(consumptionUpdates(data, target => target === oldTarget)).length);
    if (duplicate || ambiguous) {
      reviews.push({uuid: actor.uuid, reason: duplicate ? "duplicate-psionic-energy-pool" : "ambiguous-psionic-power-cost"});
      continue;
    }
    const {id, uuid} = pool.document;
    for (const {document, data} of items) {
      const updates = consumptionUpdates(data, target =>
        target === oldTarget || target === id || target === uuid || target === `.Item.${id}` || canonical(target) === poolSource);
      if (document === pool.document && data.system.identifier === oldIdentifier) updates["system.identifier"] = newIdentifier;
      add(document, data, updates);
    }
  }
  return {operations, reviews};
}
