import {equal} from "./patches.mjs";
import {canonical, migratedId, source} from "./feature-variants.mjs";

const FEATURE = "Compendium.dnd5e_classpack.extra-ability.Item.";
const OWNER = "UdiF2PfBvmVstQ06";
const PATH = "teODKKtETrQCBQJT";
const GAIN_PATH = "t6syhxntg6gb7f7r";
const MELEE = "udGLth7QYlXXvjzg";
const RANGED = "rxzZASzhM1wpndsL";
const BRUSH = "LYogMzWvWLr8xhFh";
const SUBCLASS = "Compendium.dnd5e_classpack.subclass.Item." + OWNER;

export const kenseiGroups = [
  {pack: FEATURE, main: PATH, owner: OWNER, level: 3, variantBaseOnly: true,
    variants: {ooy23deo8jYYo5gT: "kensei-agile-parry", d2r8B0gwhpUCVdwu: "kenseis-shot"}},
  {pack: FEATURE, main: "zOSOTnM4IZ7DmLmY", owner: OWNER, level: 6, variantBaseOnly: true,
    variants: {pA7rHAOkkxRUOvon: "deft-strike"}}
];

async function getWeaponChoice(actor, feature, advancement, proficiency, root, load, assertWriter) {
  const weapon = proficiency.split(":").at(-1);
  const options = await Promise.all(advancement.configuration.pool.map(async ({uuid}) => ({
    uuid, data: await load(uuid)
  })));
  const option = options.find(({data}) => data.system.identifier === "kensei-weapon-" + weapon);
  if (!option) throw Error("剑圣宗近战选项不在合集池中：" + proficiency);

  const origin = feature.id + "." + advancement._id;
  const existing = actor.items.contents.find(item => source(item) === option.uuid
    && item.flags.dnd5e?.advancementOrigin === origin);
  if (existing) return {[existing.id]: option.uuid};

  const id = await migratedId(feature.id, option.uuid);
  if (actor.items.has(id)) throw Error("剑圣宗迁移的武器选项 ID 已被占用：" + actor.uuid);
  const data = structuredClone(option.data);
  const trait = Object.values(data.system.advancement).find(entry =>
    entry.type === "Trait" && entry.configuration.grants.includes(proficiency));
  if (!trait) throw Error("剑圣宗武器选项缺少对应熟练项：" + option.uuid);
  // The original Trait already applied this choice. Record it without applying it again.
  trait.value.chosen = [proficiency];
  Object.assign(data, {_id: id, folder: null});
  delete data._key;
  data._stats = {...data._stats, compendiumSource: option.uuid};
  data.flags = {...data.flags, dnd5e: {
    ...data.flags?.dnd5e, sourceId: option.uuid, advancementOrigin: origin, advancementRoot: root
  }};
  assertWriter();
  await actor.createEmbeddedDocuments("Item", [data], {keepId: true});
  if (!actor.items.has(id)) throw Error("剑圣宗迁移后未找到武器选项：" + actor.uuid);
  return {[id]: option.uuid};
}

export async function migrateKenseiAdvancements({actor, plans, load, assertWriter, report}) {
  const owners = actor.items.contents.filter(item => item.type === "subclass" && source(item) === SUBCLASS);
  if (!owners.length) return;
  const feature = plans.find(plan => plan.group.main === PATH)?.anchor;
  const skip = reason => report.skipped.push({actor: actor.uuid, item: feature?.uuid ?? PATH, reason});
  if (owners.length !== 1 || !feature) return skip("剑圣宗或剑圣之途缺失、有多份或无法合并");

  const [owner] = owners;
  const older = owner.toObject(true).system.advancement;
  const existing = feature.toObject(true).system.advancement ?? {};
  const {system: {advancement: desired}} = await load(FEATURE + PATH);
  const grant = older?.[GAIN_PATH];
  if (grant?.type !== "ItemGrant" || !grant.configuration.items.some(item => canonical(item.uuid) === FEATURE + PATH)) {
    return skip("剑圣之途的三级发放已自定义");
  }
  if (Object.values(desired).some(adv => existing[adv._id] && existing[adv._id].type !== adv.type)) {
    return skip("剑圣之途已有同 ID 的自定义升级");
  }
  const melee = [...(older[MELEE]?.value?.chosen ?? [])];
  const pool = older[MELEE]?.configuration?.choices?.[0]?.pool ?? [];
  if (melee.length > 1 || melee.some(key => !pool.includes(key) || !/^weapon:(sim|mar):[a-z]+$/.test(key))) {
    return skip("旧近战升级的选择记录无法确认");
  }

  const advancement = {...existing};
  for (const [id, data] of Object.entries(desired)) advancement[id] ??= structuredClone(data);
  if ((!advancement[BRUSH].value?.chosen?.length) && older[BRUSH]?.value?.chosen?.length) {
    advancement[BRUSH] = {...advancement[BRUSH], value: {chosen: [...older[BRUSH].value.chosen]}};
  }
  const grantOrigin = owner.id + "." + GAIN_PATH;
  const root = owner.flags.dnd5e?.advancementRoot ?? grantOrigin;
  if (melee.length && !Object.keys(advancement[MELEE].value?.added?.[3] ?? {}).length) {
    const choice = await getWeaponChoice(actor, feature, advancement[MELEE], melee[0], root, load, assertWriter);
    const value = advancement[MELEE].value ?? {};
    advancement[MELEE] = {...advancement[MELEE], value: {...value, added: {...value.added, 3: choice}}};
  }

  const featureUpdates = {};
  for (const [id, data] of Object.entries(advancement)) {
    if (!equal(data, existing[id])) featureUpdates["system.advancement." + id] = data;
  }
  if (feature.flags.dnd5e?.advancementOrigin !== grantOrigin) featureUpdates["flags.dnd5e.advancementOrigin"] = grantOrigin;
  if (feature.flags.dnd5e?.advancementRoot !== root) featureUpdates["flags.dnd5e.advancementRoot"] = root;
  if (Object.keys(featureUpdates).length) {
    assertWriter();
    await feature.update(featureUpdates);
  }

  const ownerUpdates = {};
  for (const id of [MELEE, RANGED, BRUSH]) {
    if (older[id]?.type === "Trait") ownerUpdates["system.advancement.-=" + id] = null;
  }
  if (canonical(grant.value?.added?.[feature.id]) !== FEATURE + PATH) {
    ownerUpdates["system.advancement." + GAIN_PATH + ".value.added." + feature.id] = FEATURE + PATH;
  }
  if (Object.keys(ownerUpdates).length) {
    assertWriter();
    await owner.update(ownerUpdates);
  }

  const monkLevel = actor.classes?.monk?.system.levels ?? owner.class?.system.levels ?? 3;
  const unfilled = Object.values(advancement).filter(a => a.type === "ItemChoice")
    .flatMap(a => Object.keys(a.configuration.choices).filter(level => Number(level) <= monkLevel
      && !Object.keys(a.value?.added?.[level] ?? {}).length).map(level => ({name: a.name, level: Number(level)})));
  if (unfilled.length) (report.pendingKenseiChoices ??= []).push({actor: actor.uuid, item: feature.uuid, choices: unfilled});
}
