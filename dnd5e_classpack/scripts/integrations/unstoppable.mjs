const source = "dnd5e_classpack";
const movementPath = "system.attributes.movement.";
const movementChanges = new Set(["add", "subtract", "multiply", "override", "upgrade", "downgrade"]);
const rageExceptions = new Set(["frightened", "paralyzed", "stunned"]);
const cannotMove = ["dead", "unconscious", "petrified"];
const movementFloors = new WeakMap();

function protectRage({ document: feature, data: { effectData } }) {
  const template = feature.effects.find(effect => effect.flags.cat?.identifier === "unstoppable");
  if (!template) return;
  effectData.system.changes.push(...foundry.utils.deepClone(template.toObject().system.changes));
  foundry.utils.setProperty(effectData, "flags.cat.config.unstoppable", true);
  return effectData;
}

function allowRage({ workflow, usage }) {
  const { actor, item, activity } = workflow;
  if (item.system.identifier !== "rage" || activity.activation.type !== "bonus"
    || !actor.items.some(feature => feature.flags.cat?.identifier === "unstoppable")
    || !Array.from(actor.statuses).some(status => rageExceptions.has(status))
    || actor.system.attributes.hp.value <= 0 || cannotMove.some(status => actor.statuses.has(status))
    || actor.appliedEffects.some(effect => effect.statuses.has("incapacitated")
      && !Array.from(effect.statuses).some(status => rageExceptions.has(status)))) return;

  workflow.workflowOptions.allowIncapacitated = true;
  if (usage.midiOptions?.workflowOptions) usage.midiOptions.workflowOptions.allowIncapacitated = true;
}

function prepareMovementFloor(wrapped, phase) {
  if (phase === "initial") {
    movementFloors.delete(this);
    if (!this.effects.some(effect => effect.active && effect.flags.cat?.config?.unstoppable)
      || !this.system.attributes?.movement?.speeds) return wrapped(phase);
    movementFloors.set(this, {});
    wrapped(phase);

    // D&D applies condition, armor and encumbrance reductions after this phase.
    const { speeds, bonus, multiplier } = this.system.attributes.movement;
    const rollData = this.getRollData({ deterministic: true });
    const increase = Math.max(0, dnd5e.utils.simplifyBonus(bonus, rollData));
    const factor = Math.max(1, multiplier);
    const floor = {};
    for (const [mode, config] of Object.entries(CONFIG.DND5E.movementTypes)) {
      if (config.hidden) continue;
      const speed = dnd5e.utils.simplifyBonus(speeds[mode], rollData);
      if (speed > 0) floor[mode] = (speed + increase) * factor;
    }
    movementFloors.get(this).floor = floor;
    return;
  }

  const context = movementFloors.get(this);
  if (phase !== "final" || !context) return wrapped(phase);
  if (cannotMove.some(status => this.statuses.has(status))) {
    movementFloors.delete(this);
    return wrapped(phase);
  }
  try {
    wrapped(phase);
    if (!context.applied) return;
    const movement = this.system.attributes.movement;
    const rollData = this.getRollData({ deterministic: true });
    movement.speed = movement.speeds.walk;
    movement.max = Math.max(0, ...Object.keys(CONFIG.DND5E.movementTypes)
      .filter(mode => !CONFIG.DND5E.movementTypes[mode].hidden)
      .map(mode => dnd5e.utils.simplifyBonus(movement.speeds[mode], rollData)));
    const base = this.system._source.attributes.movement.speeds.walk || movement.fromSpecies?.walk;
    movement.slowed = movement.speed <= dnd5e.utils.simplifyBonus(base, rollData) / 2;
  } finally {
    movementFloors.delete(this);
  }
}

function applyMovementChanges(wrapped, actor, change, options) {
  const context = movementFloors.get(actor);
  if (!context || !change.key.startsWith(movementPath) || !movementChanges.has(change.type)) {
    return wrapped(actor, change, options);
  }

  const mode = change.key.startsWith(movementPath + "speeds.") ? change.key.slice((movementPath + "speeds.").length) : null;
  const hasMode = mode && CONFIG.DND5E.movementTypes[mode] && !CONFIG.DND5E.movementTypes[mode].hidden;
  const floorChange = change.phase === "final" && hasMode && change.type === "upgrade"
    && change.effect?.flags.cat?.config?.unstoppable && String(change.value) === "0";
  const { getProperty, setProperty } = foundry.utils;
  const asNumber = value => dnd5e.utils.simplifyBonus(value, options?.replacementData);
  if (floorChange) {
    const floor = context.floor[mode];
    if (!floor) {
      wrapped(actor, change, { ...options, modifyTarget: false });
      return {};
    }
    const result = wrapped(actor, { ...change, value: String(floor) }, options);
    const speed = asNumber(result[change.key]);
    if (options?.modifyTarget !== false) setProperty(actor, change.key, speed);
    context.applied = true;
    return { ...result, [change.key]: speed };
  }

  if (!hasMode && !(change.phase === "initial" && ["bonus", "multiplier"].some(part => change.key === movementPath + part))) {
    return wrapped(actor, change, options);
  }

  const before = getProperty(actor, change.key);
  const preview = wrapped(actor, change, { ...options, modifyTarget: false });
  if (asNumber(preview[change.key]) < asNumber(before)) return {};
  if (change.phase === "initial" || options?.modifyTarget === false) return wrapped(actor, change, options);

  // A final-phase bonus also raises the unreduced floor. Preview it on that value using the native change mode.
  if (context.floor[mode] > 0) {
    const replacementData = options?.replacementData;
    const attributes = replacementData?.attributes;
    const unrestrictedRollData = attributes ? { ...replacementData, attributes: {
      ...attributes, movement: { ...attributes.movement, speeds: { ...attributes.movement.speeds, ...context.floor } }
    } } : replacementData;
    setProperty(actor, change.key, context.floor[mode]);
    try {
      const better = wrapped(actor, change, { ...options, replacementData: unrestrictedRollData, modifyTarget: false });
      const speed = dnd5e.utils.simplifyBonus(better[change.key], unrestrictedRollData);
      context.floor[mode] = Math.max(context.floor[mode], speed);
    } finally {
      setProperty(actor, change.key, before);
    }
  }
  const result = wrapped(actor, change, options);
  if (!Object.hasOwn(result, change.key) || result[change.key] === undefined) return result;
  const speed = asNumber(result[change.key]);
  setProperty(actor, change.key, speed);
  return { ...result, [change.key]: speed };
}

export function registerUnstoppable() {
  libWrapper.register(source, "CONFIG.Actor.documentClass.prototype.applyActiveEffects", prepareMovementFloor, "WRAPPER");
  libWrapper.register(source, "CONFIG.ActiveEffect.documentClass.applyChange", applyMovementChanges, "WRAPPER");
  Hooks.on("midi-qol.preTargetingV2", allowRage);
}

export const unstoppable = {
  name: "势不可挡",
  rules: "2014",
  version: "1.0.0",
  called: [{ pass: "actorPreCreateRageEffect", macro: protectRage, priority: 200 }]
};
