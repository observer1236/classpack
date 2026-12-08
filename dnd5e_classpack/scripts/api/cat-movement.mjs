import { resolveOriginPoint, resolveToken, resolveUserId } from "./utils.mjs";
import { tokenCenter, tokenDocument, tokenPosition } from "./geometry.mjs";
import { calculatePushUpdates } from "./push.mjs";

function changedPosition(token, before) {
  const after = tokenPosition(token);
  return after.x !== before.x || after.y !== before.y ||
    after.elevation !== before.elevation || after.level !== before.level;
}

export async function teleportWithCat(cat, tokens, reference, options) {
  const [token, ...followers] = tokens.map(tokenDocument);
  const centerpoint = options.centerpoint ? await resolveOriginPoint(options.centerpoint)
    : reference ? tokenCenter(reference) : undefined;
  const sightToken = options.sightToken ? tokenDocument(await resolveToken(options.sightToken)) : undefined;
  const userId = resolveUserId(options.userId ?? options.user);
  const range = cat.distanceUtils.toFeet(token.parent, options.range ?? 100);
  const requireSight = options.requireSight ?? false;
  const destination = await cat.tokenUtils.aimDestinationAs(userId, token, {
    range, centerpoint, requireSight, sightToken, ignoreWalls: !options.displace,
    crosshairsConfig: { icon: token.texture?.src, timeout: options.timeout, ...options.crosshairsConfig }
  });
  if (!destination || destination.cancelled) return { valid: false, cancelled: true };

  const before = tokens.map(tokenPosition);
  if (options.displace) {
    const sourceToken = options.sourceToken ? tokenDocument(await resolveToken(options.sourceToken)) : undefined;
    await cat.tokenUtils.displaceToken(token, { destination, sourceToken, range });
  } else {
    await cat.tokenUtils.teleportToken(token, { destination, followers, requireSight, sightToken, userId, range });
  }
  const movement = Object.fromEntries(tokens.map((target, i) =>
    [tokenDocument(target).id, changedPosition(target, before[i])]));
  if (!options.displace && (token.x !== destination.x || token.y !== destination.y)) movement[token.id] = false;
  return { ...destination, valid: true, cancelled: false, movement };
}

export async function pushWithCat(cat, tokens, source, point, distance, options) {
  if (!Number.isFinite(distance) || !distance) return {};
  const movement = {};
  for (const target of tokens) {
    const token = tokenDocument(target);
    const start = tokenCenter(token);
    const separation = Math.hypot(start.x - point.x, start.y - point.y);
    if (!separation) continue;
    const scene = token.parent;
    const squares = Math.abs(distance) / scene.grid.distance;
    // CAT's slide rounds to whole grid spaces. Use an explicit endpoint for a bounded move.
    const precise = options.exact || Math.abs(squares - Math.round(squares)) > 1e-6
      || (distance < 0 && squares >= separation / scene.grid.size);
    const feet = cat.distanceUtils.toFeet(scene, distance);
    const before = tokenPosition(token);
    if (precise) {
      const [destination] = calculatePushUpdates([target], point, distance, options);
      if (destination) await cat.tokenUtils.displaceToken(token, { sourceToken: source, destination, range: Math.abs(feet) });
    } else {
      const ray = new foundry.canvas.geometry.Ray(point, start);
      await cat.tokenUtils.slideToken(token, { sourceToken: source, ray, distance: feet });
    }
    movement[token.id] = changedPosition(token, before);
  }
  return movement;
}
