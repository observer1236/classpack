import { actorsForFeatureMigration, canonical, migratedId, usesAsSource } from "./feature-variants.mjs";
import { equal } from "./patches.mjs";

const expanded = "Compendium.dnd5e_classpack.extra-ability.Item.";
const subclass = "Compendium.dnd5e_classpack.subclass.Item.XjAPBLTyScoKwt05";
const stormEnvironmentAdvancementId = "stormEnvironment";
const originalActivity = "dnd5eactivity000";

const tiers = [
  { id: "aIY9BRADsHisG9TJ", grant: "a45q9n3p2hjfvfvz", variants: {
    desert: { id: "mJPG2DTNn9y5pAFY", action: "stormDesert00001" },
    sea: { id: "Bp3UiPvoLmGPrmat", action: "stormSea00000001" },
    tundra: { id: "2jHNE8mVgTGTTu8I", action: "cpTundraAura0001" }
  } },
  { id: "RGyrqunuHjvYMaMW", grant: "hqjx4r95b4az2jqi", variants: {
    desert: { id: "4g2jK3Ak3z4octU3", action: "stormIgnite00001", effect: "xG8lKlaaK1pw0Dhb" },
    sea: { id: "kxyPqf0NpHLOAFuQ", effect: "1ZcPOTfit4ihJHcu" },
    tundra: { id: "SovBHbjDXpg3OIlm", effect: "58dA00lmEAGeLaQQ" }
  } },
  { id: "LUKdeJg2uAVPG7Jh", grant: "xd45scpbmzf8ab1a", variants: {
    desert: { id: "c9eXq8EMTbmAnVRP", effect: "ZGNUK5ByvrFUKiEZ" },
    sea: { id: "ggZdfzYEhQrCQdpz", effect: "QhdWWDiSIr9qZ5E7" },
    tundra: { id: "c0hxT2D1oggK3NEe", effect: "YJMY6xY4gADjRE5m" }
  } },
  { id: "LhefyQBwJJlkUD96", grant: "sf086i2niszava2o", variants: {
    desert: { id: "pd1b07uXYZwYZxEt", action: "ragingDesert0001" },
    sea: { id: "i5id1stUZVT8CAzS", action: "ragingSea0000001", effect: "J0TkCCvnHvgfBdP5" },
    tundra: { id: "GjBTRtXtOZKhqERh", action: "ragingTundra0001", effect: "FW1n6oHXJo0d730r" }
  } }
];

const variants = new Map(tiers.flatMap(tier => Object.entries(tier.variants)
  .map(([environment, variant]) => [variant.id, { ...variant, tier, environment }])));
const [aura] = tiers;

function sources(item) {
  return [item.flags.dnd5e?.sourceId, item._stats.compendiumSource, item.flags.core?.sourceId,
    item.flags["scene-packer"]?.sourceId].map(canonical);
}

function variantFor(uuid) {
  const match = /^Compendium\.dnd5e_classpack\.(?:extra-ability|class-abilityphb)\.Item\.([A-Za-z0-9]{16})$/.exec(canonical(uuid));
  return match && variants.get(match[1]);
}

function oldEnvironment(actor, legacy, advancement) {
  const configured = actor.flags.cat?.config?.stormHeraldEnvironment;
  if (Object.hasOwn(aura.variants, configured)) return [configured];

  const choice = advancement[stormEnvironmentAdvancementId];
  const current = Object.values(choice?.value?.added ?? {}).flatMap(Object.entries)
    .find(([id]) => actor.items.has(id));
  const selected = variantFor(current?.[1]);
  if (selected?.tier === aura) return [selected.environment];

  const grantedAura = new Set(Object.values(advancement[aura.grant]?.value?.added ?? {})
    .map(variantFor).filter(variant => variant?.tier === aura).map(variant => variant.environment));
  if (grantedAura.size === 1) return [...grantedAura];

  const ownedAura = new Set(legacy.filter(({ variant }) => variant.tier === aura).map(({ variant }) => variant.environment));
  if (ownedAura.size === 1) return [...ownedAura];
  if (grantedAura.size || ownedAura.size) return [...new Set([...grantedAura, ...ownedAura])];
  return [...new Set(legacy.map(({ variant }) => variant.environment))];
}

function hasCustomAutomation({ item, variant }) {
  const data = item.toObject(true);
  const allowedActivities = [originalActivity];
  const automation = data.flags.cat?.automation?.source;
  return (automation && automation !== "classpack-automation" && automation !== "dnd5e_classpack")
    || Object.keys(data.system.activities ?? {}).some(id => !allowedActivities.includes(id))
    || item.effects.some(effect => effect.id !== variant.effect);
}

function transcribeRolls(data, rows) {
  for (const { item, variant } of rows) {
    const source = item.toObject(true);
    const destination = data.system.activities?.[variant.action];
    const original = source.system.activities?.[originalActivity];
    if (original && destination?.type === original.type) {
      if (original.damage?.parts?.length) destination.damage.parts = original.damage.parts;
      if (original.save?.dc) destination.save.dc = original.save.dc;
    }
    const effect = data.effects.find(effect => effect._id === variant.effect);
    const previous = source.effects.find(effect => effect._id === variant.effect);
    if (effect && previous) effect.system.changes = previous.system.changes;
  }
}

async function fillMain(item, data, write) {
  const original = item.toObject(true);
  const updates = {};
  for (const [id, activity] of Object.entries(data.system.activities)) {
    const current = original.system.activities?.[id];
    const path = "system.activities." + id;
    if (!current) updates[path] = activity;
    else if (current.useConditionText?.includes("stormHeraldEnvironment")) {
      updates[path + ".useConditionText"] = activity.useConditionText;
    }
  }
  if (data.system.identifier === "storm-aura") {
    for (const [id, activity] of Object.entries(original.system.activities ?? {})) {
      if (["storm-aura-desert", "storm-aura-sea", "storm-aura-tundra", "storm-aura-temphp", "storm-environment"]
        .includes(activity.midiProperties?.identifier)) updates["system.activities.-=" + id] = null;
    }
    for (const [event, bindings] of Object.entries(original.flags.cat?.macros ?? {})) {
      const kept = bindings.filter(binding => binding.identifier !== "storm-aura" || binding.source !== "dnd5e_classpack");
      if (kept.length !== bindings.length) updates["flags.cat.macros." + event] = kept;
    }
    if (original.flags.cat?.automation?.source === "classpack-automation") updates["flags.cat.-=automation"] = null;
  }
  if (data.flags.cat?.automation && !original.flags.cat?.automation) {
    updates["flags.cat.automation"] = data.flags.cat.automation;
  }
  for (const [event, bindings] of Object.entries(data.flags.cat?.macros ?? {})) {
    const current = original.flags.cat?.macros?.[event] ?? [];
    const added = bindings.filter(binding => !current.some(entry =>
      entry.source === binding.source && entry.identifier === binding.identifier && entry.rules === binding.rules));
    if (added.length) updates["flags.cat.macros." + event] = [...current, ...added];
  }
  if (Object.keys(updates).length) {
    write();
    await item.update(updates);
  }

  const effects = data.effects.filter(effect => !item.effects.has(effect._id));
  if (effects.length) {
    write();
    await item.createEmbeddedDocuments("ActiveEffect", effects, { keepId: true });
  }
  for (const effect of data.effects) {
    const existing = item.effects.get(effect._id);
    if (!existing?.toObject(true).system.conditions?.includes("stormHeraldEnvironment")) continue;
    write();
    await existing.update({ "system.conditions": effect.system.conditions });
  }
}

async function keepAuraVariant(actor, existing, template, parent, write) {
  const data = await template();
  const uuid = expanded + data._id;
  const origin = parent && parent.id + "." + stormEnvironmentAdvancementId;
  if (!existing) {
    data._id = await migratedId(parent?.id ?? actor.uuid, uuid);
    data.flags.dnd5e ??= {};
    data.flags.dnd5e.sourceId = uuid;
    if (origin) data.flags.dnd5e.advancementOrigin = origin;
    write();
    const [created] = await actor.createEmbeddedDocuments("Item", [data], { keepId: true });
    if (!created) throw new Error("无法恢复风暴灵光 " + uuid);
    return created;
  }

  await fillMain(existing, data, write);
  const current = existing.toObject(true);
  const updates = {};
  if (canonical(current.flags.dnd5e?.sourceId) !== uuid) updates["flags.dnd5e.sourceId"] = uuid;
  if (origin && current.flags.dnd5e?.advancementOrigin !== origin) updates["flags.dnd5e.advancementOrigin"] = origin;
  for (const [id, config] of Object.entries(data.system.advancement)) {
    if (!current.system.advancement?.[id]) updates["system.advancement." + id] = config;
  }
  for (const [id, activity] of Object.entries(data.system.activities)) {
    const old = current.system.activities?.[id];
    if (!old) continue;
    const prefix = "system.activities." + id;
    const hidden = activity.flags.cat.hidden;
    if (old.flags?.cat?.hidden !== hidden) updates[prefix + ".flags.cat.hidden"] = hidden;
    if (old.midiProperties?.identifier !== activity.midiProperties.identifier) {
      updates[prefix + ".midiProperties.identifier"] = activity.midiProperties.identifier;
    }
    if (!old.useConditionText || old.useConditionText.includes("actor.flags.dnd5e_classpack?.raging")) {
      updates[prefix + ".useConditionText"] = activity.useConditionText;
    }
  }
  if (Object.keys(updates).length) {
    write();
    await existing.update(updates);
  }
  return existing;
}

async function updateGrants(parent, destinations, selected, getAdvancement, write) {
  if (!parent) return;
  const advancement = parent.toObject(true).system.advancement ?? {};
  const updates = {};
  const environmentAdvancement = advancement[stormEnvironmentAdvancementId];
  const environmentPath = "system.advancement." + stormEnvironmentAdvancementId;
  const value = environmentAdvancement?.type === "ItemChoice" ? environmentAdvancement.value ?? {} : {};
  const existingSelection = selected && Object.values(value.added ?? {}).some(added => Object.hasOwn(added, selected.id));
  if (environmentAdvancement?.type !== "ItemChoice") {
    const next = await getAdvancement();
    if (selected) next.value = { added: { 3: { [selected.id]: selected.flags.dnd5e.sourceId } }, replaced: {} };
    updates[environmentPath] = next;
  } else if (selected && !existingSelection) {
    updates[environmentPath + ".value.added.3." + selected.id] = selected.flags.dnd5e.sourceId;
  }
  for (const tier of tiers) {
    const grant = advancement[tier.grant];
    if (!grant?.configuration?.items) continue;
    const path = "system.advancement." + tier.grant;
    const uuid = expanded + tier.id;
    const entries = grant.configuration.items;
    const configured = entries.filter(entry => !variantFor(entry.uuid));
    if (!configured.some(entry => canonical(entry.uuid) === uuid)) configured.push({ uuid, optional: false, sort: 0 });
    if (!equal(entries, configured)) updates[path + ".configuration.items"] = configured;

    const added = grant.value?.added ?? {};
    for (const [id, oldUuid] of Object.entries(added)) {
      if (variantFor(oldUuid)) updates[path + ".value.added.-=" + id] = null;
    }
    const main = destinations.get(tier);
    if (main && canonical(added[main.id]) !== uuid) updates[path + ".value.added." + main.id] = uuid;
  }
  if (Object.keys(updates).length) {
    write();
    await parent.update(updates);
  }
}

async function updateFavorites(actor, legacy, destinations, summary, selected, write) {
  const favorites = actor.toObject(true).system.favorites ?? [];
  const remapped = favorites.map(favorite => {
    if (summary && selected && favorite.type === "activity") {
      const environment = variantFor(selected.flags.dnd5e.sourceId)?.environment;
      const variant = aura.variants[environment];
      for (const prefix of [".Item.", actor.uuid + ".Item."]) {
        if (favorite.id === prefix + summary.id + ".Activity." + variant?.action) {
          const id = environment === "tundra" ? "cpTundraAura0001" : originalActivity;
          return { ...favorite, id: prefix + selected.id + ".Activity." + id };
        }
      }
    }
    for (const { item, variant } of legacy) {
      for (const prefix of [".Item.", actor.uuid + ".Item."]) {
        const base = prefix + item.id;
        if (favorite.id !== base && !favorite.id.startsWith(base + ".Activity.")) continue;
        const id = prefix + destinations.get(variant.tier).id;
        if (favorite.type === "activity" && variant.action) return { ...favorite, id: id + ".Activity." + variant.action };
        return { ...favorite, id, type: "item" };
      }
    }
    return favorite;
  });
  if (equal(favorites, remapped)) return;
  const seen = new Set();
  const unique = remapped.filter(({ id, type }) => {
    const key = type + ":" + id.replace(actor.uuid + ".Item.", ".Item.");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  write();
  await actor.update({ "system.favorites": unique });
}

export async function migrateStormHeralds(write) {
  const templates = new Map();
  async function template(id) {
    if (!templates.has(id)) {
      const item = await fromUuid(expanded + id);
      if (!item) throw new Error("找不到新版风暴先驱特性 " + id);
      templates.set(id, item.toObject(true));
    }
    return structuredClone(templates.get(id));
  }

  let environmentAdvancement;
  async function getAdvancement() {
    if (!environmentAdvancement) {
      const item = await fromUuid(subclass);
      environmentAdvancement = item?.toObject(true)?.system.advancement?.[stormEnvironmentAdvancementId];
      if (!environmentAdvancement) throw new Error("找不到新版风暴环境进阶");
    }
    return structuredClone(environmentAdvancement);
  }

  const report = { merged: 0, deferred: [] };
  for (const actor of actorsForFeatureMigration()) {
    const items = actor.items.contents;
    const parent = items.find(item => sources(item).includes(subclass));
    const owned = new Map(tiers.map(tier => [tier, items.find(item => sources(item).includes(expanded + tier.id))]));
    const legacy = items.flatMap(item => {
      const variant = sources(item).map(variantFor).find(Boolean);
      return variant ? [{ item, variant }] : [];
    });
    if (!parent && !legacy.length && ![...owned.values()].some(Boolean)) continue;
    const advancement = parent?.toObject(true).system.advancement ?? {};
    const environments = oldEnvironment(actor, legacy, advancement);
    const upper = legacy.filter(row => row.variant.tier !== aura);
    const supported = upper.every(row => !hasCustomAutomation(row));
    const active = actor.flags["chris-premades"]?.raging
      || upper.some(({ item }) => usesAsSource(actor, item, effect => effect.active));
    const reason = !supported ? "旧变体包含自定义行动、效应或外部自动化"
      : environments.length > 1 ? "三级环境无法唯一确定"
        : active ? "狂暴或旧变体的效果仍在生效" : null;
    if (reason) {
      report.deferred.push({ uuid: actor.uuid, reason });
      continue;
    }

    const environment = environments[0];
    let selected;
    if (environment) {
      const existing = legacy.find(({ variant }) => variant.tier === aura && variant.environment === environment)?.item;
      selected = await keepAuraVariant(actor, existing, () => template(aura.variants[environment].id), parent, write);
    }
    const destinations = new Map();
    for (const tier of tiers) {
      let main = owned.get(tier);
      const rows = upper.filter(row => row.variant.tier === tier);
      if (!main && !rows.length) continue;
      const data = await template(tier.id);
      transcribeRolls(data, rows);
      if (!main) {
        const uuid = expanded + tier.id;
        data._id = await migratedId(parent?.id ?? rows[0].item.id, uuid);
        data.flags.dnd5e ??= {};
        data.flags.dnd5e.sourceId = uuid;
        if (advancement[tier.grant]) data.flags.dnd5e.advancementOrigin = parent.id + "." + tier.grant;
        write();
        [main] = await actor.createEmbeddedDocuments("Item", [data], { keepId: true });
        if (!main) throw new Error("无法合并风暴先驱特性 " + uuid);
      } else await fillMain(main, data, write);
      destinations.set(tier, main);
    }
    await updateGrants(parent, destinations, selected, getAdvancement, write);
    await updateFavorites(actor, upper, destinations, owned.get(aura), selected, write);
    if (Object.hasOwn(actor.flags.cat?.config ?? {}, "stormHeraldEnvironment")) {
      write();
      await actor.update({ "flags.cat.config.-=stormHeraldEnvironment": null });
    }
    if (upper.length) {
      write();
      await actor.deleteEmbeddedDocuments("Item", upper.map(({ item }) => item.id));
      report.merged += upper.length;
    }
  }

  for (const item of game.items.contents) {
    const refs = sources(item);
    if (refs.includes(subclass)) await updateGrants(item, new Map(), undefined, getAdvancement, write);
    const tier = tiers.find(tier => refs.includes(expanded + tier.id));
    if (tier) await fillMain(item, await template(tier.id), write);
    const variant = refs.map(variantFor).find(Boolean);
    if (variant?.tier === aura) await keepAuraVariant(null, item, () => template(variant.id), null, write);
  }
  return report;
}