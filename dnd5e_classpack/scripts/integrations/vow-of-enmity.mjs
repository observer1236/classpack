const identifier = "channel-divinity-vow-of-enmity";

export function hasVowFrom(target, caster) {
  if (target.system.attributes.hp.value <= 0 || target.statuses.has("unconscious")) return false;
  const {effectUtils} = cat.utils;
  return target.effects.some(effect => {
    if (!effect.active || effect.flags.cat?.identifier !== identifier) return false;
    const source = effectUtils.getOriginSync(effect);
    return (source?.actor?.uuid ?? effect.system.origin?.actor) === caster.uuid;
  });
}

async function expireVowOnCreation({effect}) {
  const target = effect.parent;
  if (target.documentName !== "Actor") return;
  if (target.system.attributes.hp.value <= 0 || target.statuses.has("unconscious")) {
    await cat.utils.documentUtils.deleteDocument(effect);
  }
}

export function registerVowHitPointExpiry() {
  Hooks.on("updateActor", (actor, changes) => {
    const hp = changes.system?.attributes?.hp?.value ?? changes["system.attributes.hp.value"];
    if (hp !== 0 || !cat.utils.queryUtils.isTheGM()) return;
    const ids = actor.effects.filter(effect => effect.flags.cat?.identifier === identifier).map(effect => effect.id);
    if (ids.length) return cat.utils.documentUtils.deleteEmbeddedDocuments(actor, "ActiveEffect", ids);
  });
}

export const vowOfEnmity = {
  name: "仇敌誓言", rules: "2014", version: "1.0.0",
  effect: [{pass: "created", macro: expireVowOnCreation, priority: 100}]
};
