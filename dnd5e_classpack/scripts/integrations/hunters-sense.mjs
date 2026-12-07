const divinationWards = new Set(["nondetection", "mind-blank", "private-sanctum", "mordenkainens-private-sanctum",
  "amulet-of-proof-against-detection-and-location"]);

function hasDivinationWard(actor) {
  const {actorUtils, documentUtils, effectUtils} = cat.utils;
  return actorUtils.getEffects(actor).some(effect => {
    const source = effectUtils.getOriginSync(effect);
    const item = effectUtils.getOriginActivitySync(effect)?.item ?? source?.item
      ?? (source?.parent?.documentName === "Item" ? source.parent : source);
    return divinationWards.has(documentUtils.getIdentifier(effect))
      || (item && divinationWards.has(documentUtils.getIdentifier(item)));
  }) || actor.items.some(item => item.system.equipped && (!item.system.attunement || item.system.attuned)
    && divinationWards.has(documentUtils.getIdentifier(item)));
}

async function reportTraits({document: feature, workflow}) {
  const [target] = workflow.targets.documents;
  if (workflow.aborted || !target?.actor) return;
  const {escapeHTML} = foundry.utils;
  const blocked = hasDivinationWard(target.actor);
  const line = (key, label) => {
    const {value, custom} = target.actor.system.traits[key];
    const names = blocked ? [] : [...Array.from(value, type => CONFIG.DND5E.damageTypes[type]?.label ?? type), custom].filter(Boolean);
    return `<p>${label}：${names.length ? escapeHTML(names.map(name => game.i18n.localize(name)).join("、")) : "无"}</p>`;
  };
  await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: feature.actor}),
    whisper: [...new Set([...ChatMessage.getWhisperRecipients("GM").map(user => user.id),
      cat.utils.queryUtils.firstOwner(feature.actor, true)])].filter(Boolean),
    content: `<h3>${escapeHTML(target.name)} · 猎手感知</h3>${line("di", "伤害免疫")}${line("dr", "伤害抗性")}${line("dv", "伤害易伤")}`
  });
}

export const huntersSense = {
  name: "猎手感知", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemRollFinished", macro: reportTraits, priority: 100}]
};
