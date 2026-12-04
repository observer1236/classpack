import {equal, fieldState, referenceUpdates} from "./patches.mjs";

const root = "Compendium.dnd5e_classpack.";
const phb = root + "class-abilityphb.";
const expanded = root + "extra-ability.Item.";

export const stormHeraldFeatures = [
  "2jHNE8mVgTGTTu8I", "4g2jK3Ak3z4octU3", "Bp3UiPvoLmGPrmat", "GjBTRtXtOZKhqERh",
  "SovBHbjDXpg3OIlm", "c0hxT2D1oggK3NEe", "c9eXq8EMTbmAnVRP", "ggZdfzYEhQrCQdpz",
  "i5id1stUZVT8CAzS", "kxyPqf0NpHLOAFuQ", "mJPG2DTNn9y5pAFY", "pd1b07uXYZwYZxEt"
];
export const xanatharInvocations = [
  "0eakRXfMTchStjnH", "4jlIhGSh9MCUtruu", "KzT2V9KxRmwK2SLi", "NzJnsLZQ1oiPXNtC",
  "TeC0YHTFO8uOjORt", "VTnbBMUDqcJITK3v", "WvlSIQ31NlAdIYny", "aGyZwY91LgYAdOnM",
  "qMO5Fzck82E1uhjT", "r6Oj5o9D9c1prBSE", "rotldMyCxJBg6YUC", "s6TuhxqMCztCVtDU",
  "urASqqnLB2uWHEyI", "xk7Uo7AP1wzgznyg"
];
const moved = new Set([...stormHeraldFeatures, ...xanatharInvocations]);
const stormHerald = root + "subclass.Item.XjAPBLTyScoKwt05";
const stormGrant = "xd45scpbmzf8ab1a";
const stormSoul = expanded + "SovBHbjDXpg3OIlm";
const shieldingStorm = expanded + "c0hxT2D1oggK3NEe";
const oldPrefix = /Compendium\.dnd5e_classpack\.class-abilityphb\.(?:Item\.)?([A-Za-z0-9]{16})(?![\w-])/g;

export function migrateCompendiumReferences(value) {
  return value.replace(oldPrefix, (uuid, id) => moved.has(id) ? expanded + id : uuid);
}

export function repairStormHeraldGrant(advancement) {
  const grant = Object.values(advancement ?? {}).find(entry =>
    entry._id === stormGrant && entry.type === "ItemGrant" && entry.level === 10);
  if (!grant) return;
  const items = grant.configuration?.items;
  if (!items?.some(item => migrateCompendiumReferences(item.uuid ?? "") === stormSoul)) return;
  if (items.some(item => migrateCompendiumReferences(item.uuid ?? "") === shieldingStorm)) {
    grant.configuration.items = items.filter(item => migrateCompendiumReferences(item.uuid ?? "") !== stormSoul);
  } else {
    grant.configuration.items = items.map(item =>
      migrateCompendiumReferences(item.uuid ?? "") === stormSoul ? {...item, uuid: shieldingStorm} : item);
  }
}

function isStormHerald(document, data) {
  if (document.documentName !== "Item" || data.type !== "subclass") return false;
  const sources = [data._stats?.compendiumSource, data.flags?.dnd5e?.sourceId,
    data.flags?.core?.sourceId, data.flags?.["scene-packer"]?.sourceId].filter(Boolean);
  return sources.some(uuid => uuid === stormHerald || uuid === stormHerald.replace(".Item.", "."));
}

export function placementOperations(documents) {
  const operations = [], previouslyGranted = [];
  for (const document of documents) {
    const original = document.toObject(true);
    const data = {...original};
    for (const field of Object.values(document.constructor.metadata?.embedded ?? {})) delete data[field];
    const updates = referenceUpdates(data, migrateCompendiumReferences);
    const advancement = data.system?.advancement;
    if (advancement && isStormHerald(document, data)) {
      const corrected = structuredClone(advancement);
      repairStormHeraldGrant(corrected);
      const grant = Object.values(advancement).find(entry => entry._id === stormGrant);
      const wrongItems = Object.entries(grant?.value?.added ?? {})
        .filter(([, uuid]) => typeof uuid === "string" && migrateCompendiumReferences(uuid) === stormSoul)
        .map(([id]) => id);
      if (wrongItems.length && document.parent?.documentName === "Actor") {
        previouslyGranted.push({uuid: document.uuid, itemIds: wrongItems});
      }
      if (!equal(advancement, corrected)) {
        for (const path of Object.keys(updates)) {
          if (path === "system.advancement" || path.startsWith("system.advancement.")) delete updates[path];
        }
        Object.assign(updates, referenceUpdates({system: {advancement: corrected}}, migrateCompendiumReferences));
        const changedGrant = Object.values(corrected).find(entry => entry._id === stormGrant);
        if (Array.isArray(corrected)) updates["system.advancement"] ??= corrected;
        else updates[`system.advancement.${stormGrant}.configuration.items`] ??= changedGrant.configuration.items;
      }
    }
    const paths = Object.keys(updates);
    if (!paths.length) continue;
    const before = Object.fromEntries(paths.map(path => [path, fieldState(original, path)]));
    const expected = paths.map(path => ({path, state: {present: true, value: updates[path]}}));
    operations.push({document, updates, before, expected});
  }
  return {operations, previouslyGranted};
}
