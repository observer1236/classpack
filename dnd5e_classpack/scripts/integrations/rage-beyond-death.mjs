function canDefyDeath(actor) {
  return actor.effects.find(effect => effect.active && effect.flags.cat?.identifier === "rage"
    && effect.flags["chris-premades"]?.rage)
    && actor.items.some(item => item.system.identifier === "rage-beyond-death"
      && item.system.source?.rules === "2014");
}

async function rageEnded({ document: feature, effect, updates }) {
  if (effect.flags.cat?.identifier !== "rage" || !effect.flags["chris-premades"]?.rage
    || (updates && effect.active)) return;
  const { actor } = feature;
  if (actor.system.attributes.hp.value !== 0 || canDefyDeath(actor)) return;

  if (actor.system.attributes.death.failure >= 3) {
    await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  } else {
    await actor.updateDowned();
    if (!actor.statuses.has("unconscious")) await MidiQOL.processWoundedStatus(actor);
  }
}

export const rageBeyondDeath = {
  name: "怒不畏死",
  rules: "2014",
  version: "1.0.0",
  effect: [
    { pass: "actorDeleted", macro: rageEnded, priority: 200 },
    { pass: "actorUpdated", macro: rageEnded, priority: 200 }
  ]
};

export function registerRageBeyondDeathProtection() {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    const hp = changes.system?.attributes?.hp;
    const value = changes["system.attributes.hp.value"] ?? hp?.value;
    const tempPath = "system.attributes.hp.temp";
    const temp = Object.hasOwn(changes, tempPath) ? changes[tempPath] : hp?.temp;
    if ((value === undefined && temp === undefined) || (value ?? actor.system.attributes.hp.value) !== 0
      || MidiQOL.configSettings().addDead === "none" || !canDefyDeath(actor) || MidiQOL.getVitalityItem(actor)) return;
    // Midi 14.7 skips its automatic downed status while this HP-update option is set.
    options.midiVitalityUpdatePending = true;
  });

  Hooks.on("preCreateActiveEffect", effect => {
    const actor = effect.parent;
    if (actor?.documentName !== "Actor" || !effect.flags?.dnd5e?.autoDowned
      || actor.system.attributes.hp.value !== 0 || !canDefyDeath(actor)) return;
    const status = effect.system.type;
    if (status === "unconscious" || (status === "dead" && actor.system.attributes.death.failure >= 3)) return false;
  });

  Hooks.on("dnd5e.rollDeathSaveV2", (_rolls, details) => {
    if (details.outcome === "death" && canDefyDeath(details.subject)) details.outcome = null;
  });
}
