import { getSporeCloud } from "./spreading-spores.mjs";
import { getSymbioticEffect, symbioticHalo } from "./symbiotic-entity.mjs";

const useOptions = {workflowOptions: {targetConfirmation: "none", ignoreUserTargets: true}};
const pendingHalo = new WeakSet();

function haloDescriptor() {
  return [{id: "halo-of-spores", radius: 10, enterOnCreate: false, walls: true,
    sourceDisable: ["incapacitated"], triggers: [{event: "turnStart", activity: "halo-trigger"}]}];
}

async function offerHalo(feature, source, target, passedThrough = false) {
  const {actorUtils, dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils} = cat.utils;
  if (!source || !target?.actor || target.actor.statuses.has("dead") || getSporeCloud(feature.actor)
    || actorUtils.hasUsedReaction(feature.actor) || pendingHalo.has(feature)
    || MidiQOL.checkIncapacitated(feature.actor, false) || !tokenUtils.canSee(source, target)) return;
  pendingHalo.add(feature);
  try {
    const userId = queryUtils.firstOwner(feature.actor, true);
    if (await dialogUtils.confirm(feature.name, `用反应让 ${foundry.utils.escapeHTML(target.name)} 受到孢子环绕的影响？`, {userId})
      && !getSporeCloud(feature.actor) && !actorUtils.hasUsedReaction(feature.actor)) {
      const save = itemUtils.getActivityByIdentifier(feature, "halo-of-spores");
      const options = {userId, spellSlot: false, options: useOptions};
      if (passedThrough) {
        const data = save.toObject();
        data.range = {value: "", units: "any"};
        await workflowUtils.syntheticActivityDataRoll(data, feature, [target], options);
      } else await workflowUtils.completeActivityUse(save, [target], options);
    }
  } finally {
    pendingHalo.delete(feature);
  }
}

async function haloPrompt({document: feature, activity, config, token}) {
  if (activity.identifier !== "halo-trigger") return Boolean(getSporeCloud(feature.actor));
  const [target] = cat.utils.workflowUtils.getPreTargetingTargets(config);
  await offerHalo(feature, token ?? cat.utils.actorUtils.getFirstToken(feature.actor), target);
  return true;
}

async function haloOnEntry({document: feature, token: target, origin, teleport}) {
  const {actorUtils, distanceUtils, tokenUtils} = cat.utils;
  if (!origin || !target?.actor || target.actor === feature.actor || getSporeCloud(feature.actor)
    || actorUtils.hasUsedReaction(feature.actor)) return;
  const source = actorUtils.getTokens(feature.actor).find(token => token.parent === target.parent
    && token.level === target.level);
  if (!source) return;
  const center = source.getCenterPoint();
  const inRangeAt = point => distanceUtils.measureDistance(target.parent, [center, target.getCenterPoint(point)]) <= 10;
  if (inRangeAt(origin)) return;
  if (tokenUtils.isWithinDistance(source, target, 10)) return await offerHalo(feature, source, target);
  if (teleport) return;
  const history = target.movementHistory;
  const movementId = history.at(-1)?.movementId;
  const path = [origin, ...history.filter(point => movementId && point.movementId === movementId)];
  const nearPath = path.slice(1).some((point, index) => {
    const previous = path[index];
    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    const length = dx * dx + dy * dy;
    if (!length) return inRangeAt(point);
    const start = target.getCenterPoint(previous);
    const fraction = Math.clamp(((center.x - start.x) * dx + (center.y - start.y) * dy) / length, 0, 1);
    return inRangeAt({x: previous.x + dx * fraction, y: previous.y + dy * fraction});
  });
  if (nearPath) await offerHalo(feature, source, target, true);
}

function haloDamage({document: feature, workflow}) {
  if (workflow.activity.identifier === "halo-of-spores" && getSymbioticEffect(feature.actor)) symbioticHalo(workflow);
}

export const haloOfSpores = {
  name: "孢子环绕", rules: "2014", version: "1.0.0",
  aura: [{pass: "descriptor", macro: haloDescriptor, priority: 100}],
  move: [{pass: "sceneMoved", macro: haloOnEntry, thirdParty: true, priority: 100}],
  roll: [{pass: "itemPreTargeting", macro: haloPrompt, priority: 100},
    {pass: "itemPreambleComplete", macro: haloDamage, priority: 150}]
};
