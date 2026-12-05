export function stormAuraItem(actor) {
  return actor.items.find(item => item.system.source?.rules === "2014"
    && /^storm-aura-(desert|sea|tundra)$/.test(item.system.identifier));
}

export function stormEnvironment(actor) {
  return stormAuraItem(actor)?.system.identifier.slice("storm-aura-".length);
}

export function inStormAura(source, target) {
  return source === target || cat.utils.tokenUtils.isWithinDistance(source, target, 10, { wallsBlock: true, checkCover: true });
}