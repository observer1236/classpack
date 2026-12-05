async function getCavalcadeSpell(effect) {
  const manual = effect.getFlag("world", "dispelMagic");
  if (manual?.isSpell === false) return;

  const itemFlag = effect.getFlag("dnd5e", "item");
  if (itemFlag?.uuid && effect.origin === itemFlag.uuid
      && effect.name.endsWith(` ${game.i18n.localize("midi-qol.MeasuredTemplate")}`)
      && effect.getFlag("dae", "stackable") === "noneName"
      && effect.getFlag("dae", "expiryMode") === "delete") return;

  const cast = effect.getFlag("midi-qol", "castData");
  const origin = effect.system?.origin ?? {};
  let spellItem;
  let concentrationItem;
  for (const uuid of new Set([origin.activity, cast?.itemUuid, origin.item, origin.effect, effect.origin])) {
    if (!uuid) continue;
    const source = await fromUuid(uuid).catch(() => null);
    const item = source?.item ?? (source?.documentName === "Item" ? source : source?.parent);
    if (item?.type === "spell") {
      spellItem = item;
      break;
    }
    concentrationItem ??= source?.getFlag?.("dnd5e", "item");
  }

  if (manual?.isSpell !== true && !spellItem && concentrationItem?.type !== "spell"
      && !(cast?.itemUuid && Number.isInteger(cast.baseLevel))) return;

  const baseLevel = spellItem?.system.level ?? concentrationItem?.data?.system?.level ?? cast?.baseLevel;
  const originEffect = origin.effect ? await fromUuid(origin.effect).catch(() => null) : null;
  const castEffect = originEffect?.getFlag?.("midi-qol", "castData");
  const scaling = Number(effect.getFlag("dnd5e", "scaling") ?? originEffect?.getFlag?.("dnd5e", "scaling") ?? 0);
  const level = Number(manual?.level ?? cast?.castLevel ?? castEffect?.castLevel ?? effect.getFlag("dnd5e", "spellLevel")
    ?? originEffect?.getFlag?.("dnd5e", "spellLevel") ?? (Number(baseLevel) + scaling));
  if (!Number.isInteger(level) || level < 0 || level > 9) return;

  let key = origin.message ?? effect.getFlag("dnd5e", "dependentOn");
  if (!key && origin.effect) {
    const source = await fromUuid(origin.effect).catch(() => null);
    if (source?.documentName === "ActiveEffect" && source.parent?.documentName === "Actor") key = source.uuid;
  }
  return {
    key: key ?? effect.uuid,
    level,
    name: spellItem?.name ?? effect.name,
    img: effect.img ?? spellItem?.img
  };
}

function areaTargets(workflow) {
  const tokens = new MidiQOL.TokenDocumentSet(MidiQOL.computeTargetsFromTemplates(
    workflow.templateUuids, workflow.tokenDocument?.uuid, false, "any", "always"
  )).documents;
  return [...new Map(tokens.filter(token => token.actor).map(token => [token.actor.uuid, token])).values()];
}

async function offerHealing(workflow, targets, userId) {
  const maxes = {};
  const injured = targets.filter(token => {
    if (token.actor.type === "vehicle" || token.actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED)) return false;
    const { value, max } = token.actor.system.attributes?.hp ?? {};
    if (!(max > value)) return false;
    maxes[token.id] = Math.min(100, max - value);
    return true;
  });
  if (!injured.length) return [];

  const selection = await cat.utils.dialogUtils.selectTargetDialog(workflow.item.name, "为范围内的生物分配至多 100 点治疗。", injured, {
    type: "number", maxAmount: 100, maxes, skipDeadAndUnconscious: false, userId
  });
  let remaining = 100;
  const allocations = [];
  for (const { document: token, value } of selection?.result ?? []) {
    const amount = Math.min(Number(value), remaining, maxes[token.id]);
    if (!Number.isInteger(amount) || amount < 1) continue;
    allocations.push({ token, damageDetail: [{ type: "healing", value: amount, properties: new Set() }], totalDamage: -amount });
    remaining -= amount;
  }
  if (allocations.length) await MidiQOL.applyTokenDamageMany(allocations, workflow.item, { workflow });
  return allocations;
}

async function offerDispel(workflow, targets, userId) {
  const affected = new Map();
  for (const token of targets) {
    const spells = [];
    for (const effect of token.actor.effects) {
      if (effect.disabled || effect.transfer || effect.type === "concentrating" ||
          effect.statuses.has(CONFIG.specialStatusEffects.CONCENTRATING)) continue;
      const spell = await getCavalcadeSpell(effect);
      if (spell && spell.level <= 6) spells.push({ id: effect.id, ...spell });
    }
    if (spells.length) affected.set(token.uuid, { token, spells });
  }
  if (!affected.size) return [];

  const selection = await cat.utils.dialogUtils.selectTargetDialog(workflow.item.name, "选择要解除其身上 6 环及以下法术的目标。", [...affected.values()].map(entry => entry.token), {
    type: "multiple", skipDeadAndUnconscious: false, userId
  });
  const results = [];
  for (const token of selection?.result ?? []) {
    const spells = affected.get(token.uuid).spells.filter(spell => token.actor.effects.has(spell.id));
    if (!spells.length) continue;
    const changes = await MidiQOL.removeEffects({ actorUuid: token.actor.uuid, effects: spells.map(spell => spell.id) });
    const deleted = new Set(changes?.deleted ?? []);
    results.push({ token, spells: [...new Map(spells.filter(spell => deleted.has(spell.id)).map(spell => [spell.key, spell])).values()] });
  }
  return results;
}

async function cavalcade({ workflow }) {
  if (workflow.aborted) return;
  const targets = areaTargets(workflow);
  if (!targets.length) return;

  const userId = cat.utils.queryUtils.firstOwner(workflow.actor, true);
  const healing = await offerHealing(workflow, targets, userId);
  const dispelled = await offerDispel(workflow, targets, userId);
  const escape = foundry.utils.escapeHTML;
  const summary = [
    ...healing.map(({ token, totalDamage }) => "<div>" + escape(token.name) + "：分配 " + -totalDamage + " 点治疗</div>"),
    ...dispelled.flatMap(({ token, spells }) => spells.map(spell => "<div>" + escape(token.name) + "：结束 " + escape(spell.name) + "（" + spell.level + " 环）</div>"))
  ].join("");
  if (summary) await MidiQOL.addCardNote(workflow, summary, { anchor: "bottom", key: "clockwork-cavalcade.results" });
}

export const clockworkCavalcade = {
  name: "时械矩阵",
  version: "1.0.0",
  rules: "2014",
  roll: [{ pass: "itemRollFinished", macro: cavalcade, priority: 50 }]
};
