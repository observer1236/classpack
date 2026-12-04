async function getSpellEffect(effect) {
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

  const level = Number(manual?.level ?? cast?.castLevel ?? effect.getFlag("dnd5e", "spellLevel")
    ?? spellItem?.system.level ?? concentrationItem?.data?.system?.level);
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

async function rollMidiCheck(workflow, check, caster, checkData) {
  // Midi clones the item internally, so its copy must contain the check's DC.
  const item = workflow.item.clone({}, { keepId: true });
  const activity = item.system.activities.get(check.id);
  activity.updateSource({ check: checkData });
  activity.prepareFinalData();
  return MidiQOL.completeActivityUse(activity, {
    consume: false,
    midiOptions: {
      targetUuids: [caster.uuid],
      ignoreUserTargets: true,
      fastForward: true,
      workflowOptions: { targetConfirmation: "none", noProvokeReaction: true }
    }
  }, { configure: false }, { create: true });
}

export async function resolveDispelMagic(workflow, { rollCheck = rollMidiCheck, onDispel } = {}) {
  if (workflow.aborted || workflow.activity.type !== "utility") return;
  const targets = workflow.targets.documents;
  if (targets.length !== 1 || !targets[0].actor) {
    ui.notifications.warn("解除魔法需要选择一个有角色数据的目标。");
    return;
  }

  const target = targets[0].actor;
  const castLevel = Number(workflow.castData?.castLevel ?? workflow.spellLevel ?? workflow.item.system.level);
  const caster = workflow.tokenDocument ?? workflow.token?.document;
  const check = workflow.item.system.activities.find(activity => activity.type === "check");

  const spells = new Map();
  for (const effect of target.effects) {
    if (effect.disabled || effect.transfer || effect.type === "concentrating"
        || effect.statuses.has(CONFIG.specialStatusEffects.CONCENTRATING)) continue;
    const spell = await getSpellEffect(effect);
    if (!spell) continue;
    if (!spells.has(spell.key)) spells.set(spell.key, { ...spell, ids: [] });
    const group = spells.get(spell.key);
    group.ids.push(effect.id);
    group.level = Math.max(group.level, spell.level);
  }

  const results = [];
  // Apply the automatic dispels even if a later ability check is canceled.
  for (const spell of [...spells.values()].sort((a, b) => a.level - b.level)) {
    const dc = 10 + spell.level;
    let total;
    let success = spell.level <= castLevel;
    if (!success) {
      if (!check || !caster) {
        ui.notifications.warn("解除魔法：缺少检定行动或施法者指示物。");
        break;
      }
      const checkData = {
        ability: workflow.activity.spellcastingAbility ?? workflow.actor.spellcastingAbility,
        dc: { calculation: "", formula: String(dc) }
      };
      const checkWorkflow = await rollCheck(workflow, check, caster, checkData);
      const roll = checkWorkflow?.saveRoll?.(caster) ?? checkWorkflow?.tokenSaves?.[caster.uuid];
      if (checkWorkflow?.aborted || !Number.isFinite(roll?.total)) {
        ui.notifications.warn("解除魔法检定未完成。");
        break;
      }
      total = roll.total;
      success = checkWorkflow.saves?.has(caster)
        || (!checkWorkflow.failedSaves?.has(caster) && (roll.isSuccess ?? total >= dc));
    }

    let result = success ? "解除成功" : "解除失败";
    if (success) {
      const ids = spell.ids.filter(id => target.effects.has(id));
      if (!ids.length) continue;
      const changes = await MidiQOL.removeEffects({ actorUuid: target.uuid, effects: ids });
      if (changes?.deleted?.length !== ids.length) {
        result = "未能移除全部效应，请手动核对";
      } else {
        await onDispel?.({ workflow, target, spell: { name: spell.name, level: spell.level, key: spell.key } });
      }
    }
    results.push({ ...spell, result, total, dc });
  }

  if (!results.length) return;
  const escape = foundry.utils.escapeHTML;
  const html = results.map(({ name, img, level, result, total, dc }) => {
    const icon = img ? `<img src="${escape(img)}" width="24" height="24" alt=""> ` : "";
    const checkResult = total === undefined ? "" : `（${total} / DC ${dc}）`;
    return `<div>${icon}${escape(name)}（${level}环）：${result}${checkResult}</div>`;
  }).join("");
  await MidiQOL.addCardNote(workflow, html, { anchor: "bottom", key: "dispel-magic.results" });
}

async function dispel({ workflow }) {
  const { automationUtils, workflowUtils } = cat.utils;
  await resolveDispelMagic(workflow, {
    rollCheck(cast, check, caster, checkData) {
      const activityData = foundry.utils.mergeObject(check.toObject(), { check: checkData }, { inplace: false });
      return workflowUtils.syntheticActivityDataRoll(activityData, cast.item, [caster], {
        userId: game.user.id,
        consumeResources: false,
        spellSlot: false,
        options: {
          ignoreUserTargets: true,
          workflowOptions: { targetConfirmation: "none", noProvokeReaction: true }
        }
      });
    },
    onDispel(data) {
      return automationUtils.calledEvent("spellEndedByCounterOrDispel", workflow.actor, { data });
    }
  });
}

export const dispelMagic = {
  name: "解除魔法",
  version: "1.0.0",
  rules: "2014",
  roll: [{ pass: "itemRollFinished", macro: dispel, priority: 50 }]
};
