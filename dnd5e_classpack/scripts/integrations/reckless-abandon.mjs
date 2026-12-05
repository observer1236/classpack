const tempHpSourcePath = "flags.cat.config.recklessAbandonRage";
const clearSource = "flags.cat.config.-=recklessAbandonRage";

async function grantRecklessTempHP({ document: feature, workflow }) {
  if (workflow.aborted || workflow.item.system.identifier !== "reckless-attack") return;
  const { actor } = feature;
  const rage = actor.effects.find(effect => effect.active && effect.flags.cat?.identifier === "rage"
    && effect.flags["chris-premades"]?.rage);
  if (!rage) return;
  const temp = Math.max(actor.system.abilities.con.mod, 1);
  if (temp <= actor.system.attributes.hp.temp) return;
  await cat.utils.documentUtils.update(actor, {
    "system.attributes.hp.temp": temp,
    [tempHpSourcePath]: rage.uuid
  });
}

async function clearRecklessTempHP({ document: feature, effect, updates }) {
  if (updates && effect.active) return;
  const { actor } = feature;
  if (actor.flags.cat?.config?.recklessAbandonRage !== effect.uuid) return;
  await cat.utils.documentUtils.update(actor, { "system.attributes.hp.temp": 0, [clearSource]: null });
}

export const recklessAbandon = {
  name: "凶蛮无羁",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: grantRecklessTempHP, priority: 200 }],
  effect: [
    { pass: "actorDeleted", macro: clearRecklessTempHP, priority: 200 },
    { pass: "actorUpdated", macro: clearRecklessTempHP, priority: 200 }
  ]
};

export function registerRecklessAbandonTempHPTracking() {
  Hooks.on("preUpdateActor", (actor, changes) => {
    const { getProperty, setProperty } = foundry.utils;
    if (!actor.flags.cat?.config?.recklessAbandonRage
      || changes[tempHpSourcePath] || getProperty(changes, tempHpSourcePath)) return;
    const path = "system.attributes.hp.temp";
    const temp = Object.hasOwn(changes, path) ? changes[path] : getProperty(changes, path);
    if (temp === null || temp === 0 || temp > actor.system.attributes.hp.temp) setProperty(changes, clearSource, null);
  });
}
